import type { Db } from '../db'
import type { ObjectStorage } from '../storage'
import type { DraftArticle } from './client'
import type { WechatDraftSettings } from './config'
import type { DraftErrorBody } from './errors'
import type { DraftImageKind, DraftImageResult, ImagePhase } from './images'
import { randomBytes } from 'node:crypto'
import {
  addDraft,
  requestStableToken,
  uploadContentImage,
  uploadCoverMaterial,
  uploadImageMaterial,
  WechatCallError,
} from './client'
import { finishPushLog, markAccountPushed, markPushReached, readImageCache, sha256, voidPushLog, writeImageCache } from './db'
import { localError, mapWechatError } from './errors'
import { listImageSrcs, measureContent, rewriteDraftHtml, stripImageTags } from './html'
import {
  createImageSource,
  describeDraftImage,
  IMAGE_MESSAGE,
  ImagePrepareError,
  isJobLevelWechat,
  prepareContentImages,
  prepareCoverBytes,
  wxRejectedMessage,
} from './images'
import { dropCachedToken, readCachedToken, tokenCacheKey, writeCachedToken } from './token-cache'

const JOB_TTL_MS = 60 * 60 * 1000
const CONTENT_MAX_BYTES = 1_000_000

export type DraftJobStatus = `queued` | `token` | `images` | `needs_attention` | `cover` | `draft` | `done` | `failed` | `canceled`
export type DraftStopReason = `cancel` | `deadline` | null

export interface DraftImageView {
  index: number
  kind: DraftImageKind
  label: string
  status: ImagePhase
  sizeIn?: number
  sizeOut?: number
  error?: { code: string, message: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }
}

export interface DraftJobView {
  status: DraftJobStatus
  progress: { done: number, total: number }
  startedAt: number
  deadlineAt: number
  images: DraftImageView[]
  result?: { mediaId: string, warnings?: string[] }
  error?: DraftErrorBody
}

export interface DraftJobInput {
  ownerId: string
  ownerSlug: string
  logId: string
  appid: string
  secret: string
  title: string
  author: string
  digest: string
  contentSourceUrl?: string
  html: string
  cover: { src: string } | { bytes: Buffer, mime: string }
  /** 公众号封面的两种裁剪：2.35:1 大图和 1:1 小图，值是 X1_Y1_X2_Y2 */
  coverCrop?: { c235?: string, c11?: string }
  needOpenComment: 0 | 1
  onlyFansCanComment: 0 | 1
  startedAt: number
  deadlineAt: number
}

interface JobImage {
  index: number
  src: string
  kind: DraftImageKind
  label: string
  status: ImagePhase
  sizeIn?: number
  sizeOut?: number
  url?: string
  warning?: string
  error?: { code: string, message: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }
}

interface InternalJob extends Omit<DraftJobInput, `secret`> {
  id: string
  secret?: string
  status: DraftJobStatus
  progress: { done: number, total: number }
  images: JobImage[]
  result?: { mediaId: string, warnings?: string[] }
  error?: DraftErrorBody
  createdAt: number
  imageCount: number
  slotReleased?: boolean
  reached: boolean
  stopReason: DraftStopReason
  abort?: AbortController
  gate: { stopped: boolean }
  coverReady?: { bytes: Buffer, mime: string }
  /** 推送过程中自动处理过的事，结束时和图片的提醒一起给用户看 */
  notes?: string[]
}

export interface DraftRuntime {
  db: Db
  storage: ObjectStorage
  settings: WechatDraftSettings
  now: () => Date
  logger: { info: (obj: unknown, msg?: string) => void, error: (obj: unknown, msg?: string) => void }
}

class StopDraft extends Error {
  constructor(readonly body: DraftErrorBody) {
    super(body.message)
    this.name = `StopDraft`
  }
}

const jobs = new Map<string, InternalJob>()
let active = 0

export function resetDraftRuntime() {
  for (const job of jobs.values())
    job.abort?.abort()
  jobs.clear()
  active = 0
}

export function claimDraftSlot(limit: number) {
  if (active >= limit)
    return false
  active += 1
  return true
}

export function releaseDraftSlot() {
  active = Math.max(0, active - 1)
}

export function inspectDraftJob(id: string) {
  const job = jobs.get(id)
  if (!job)
    return null
  return { hasSecret: typeof job.secret === `string` && job.secret.length > 0, status: job.status }
}

export function pruneDraftJobs(nowMs: number) {
  for (const [id, job] of jobs) {
    if (nowMs - job.createdAt <= JOB_TTL_MS)
      continue
    jobs.delete(id)
    job.secret = undefined
    job.stopReason = `cancel`
    job.gate.stopped = true
    if (job.abort) {
      job.abort.abort()
      releaseSlot(job)
    }
  }
}

function ownedDraftJob(id: string, ownerId: string, nowMs: number) {
  const job = jobs.get(id)
  pruneDraftJobs(nowMs)
  if (!job || job.ownerId !== ownerId)
    return `missing` as const
  return jobs.has(id) ? job : `expired` as const
}

export function openDraftFor(ownerId: string, nowMs: number) {
  pruneDraftJobs(nowMs)
  for (const job of jobs.values()) {
    if (job.ownerId !== ownerId)
      continue
    if (job.status === `done` || job.status === `failed` || job.status === `canceled`)
      continue
    return job.id
  }
  return null
}

function viewOf(job: InternalJob): DraftJobView {
  const images = job.images.map(image => ({
    index: image.index,
    kind: image.kind,
    label: image.label,
    status: image.status,
    ...(image.sizeIn == null ? {} : { sizeIn: image.sizeIn }),
    ...(image.sizeOut == null ? {} : { sizeOut: image.sizeOut }),
    ...(image.error
      ? {
          error: {
            code: image.error.code,
            message: image.error.message,
            ...(image.error.ossStatus == null ? {} : { ossStatus: image.error.ossStatus }),
            ...(image.error.ossCode ? { ossCode: image.error.ossCode } : {}),
            ...(image.error.wxErrcode == null ? {} : { wxErrcode: image.error.wxErrcode }),
          },
        }
      : {}),
  }))
  const finished = images.filter(image => image.status === `done` || image.status === `failed` || image.status === `skipped`).length
  return {
    status: job.status,
    progress: images.length ? { done: finished, total: images.length } : { ...job.progress },
    startedAt: job.startedAt,
    deadlineAt: job.deadlineAt,
    images,
    ...(job.result ? { result: job.result } : {}),
    ...(job.error ? { error: job.error } : {}),
  }
}

export function readDraftJob(id: string, ownerId: string, nowMs: number): DraftJobView | `missing` | `expired` {
  const job = ownedDraftJob(id, ownerId, nowMs)
  return typeof job === `string` ? job : viewOf(job)
}

export function createDraftJob(input: DraftJobInput) {
  pruneDraftJobs(input.startedAt)
  const job: InternalJob = {
    ...input,
    id: randomBytes(16).toString(`hex`),
    status: `queued`,
    progress: { done: 0, total: 0 },
    images: [],
    createdAt: input.startedAt,
    imageCount: 0,
    reached: false,
    stopReason: null,
    gate: { stopped: false },
  }
  jobs.set(job.id, job)
  return job
}

export function draftErrorFrom(error: unknown, settings: WechatDraftSettings): DraftErrorBody {
  if (error instanceof StopDraft)
    return error.body
  if (error instanceof ImagePrepareError)
    return localError(error.code, error.message, undefined, error.wxErrcode)
  if (error instanceof WechatCallError)
    return mapWechatError(error.wxErrcode, { egressIp: settings.egressIp })
  return localError(`INTERNAL`, `推送失败`)
}

function releaseSlot(job: InternalJob) {
  if (job.slotReleased)
    return
  job.slotReleased = true
  releaseDraftSlot()
}

async function touchWechat(job: InternalJob, runtime: DraftRuntime) {
  if (job.reached)
    return
  job.reached = true
  await markPushReached(runtime.db, job.logId)
}

async function getToken(job: InternalJob, runtime: DraftRuntime) {
  const secret = job.secret
  if (!secret)
    throw new WechatCallError(40001)
  const key = tokenCacheKey(runtime.settings.sessionSecret, job.appid, secret)
  const cached = readCachedToken(key, Date.now())
  if (cached)
    return cached
  await touchWechat(job, runtime)
  const fresh = await requestStableToken(runtime.settings.apiOrigin, job.appid, secret, job.abort?.signal)
  writeCachedToken(key, fresh.token, fresh.expiresIn, Date.now())
  return fresh.token
}

async function withToken<T>(job: InternalJob, runtime: DraftRuntime, fn: (token: string) => Promise<T>, refresh = true): Promise<T> {
  try {
    const token = await getToken(job, runtime)
    await touchWechat(job, runtime)
    return await fn(token)
  }
  catch (error) {
    const expired = error instanceof WechatCallError && (error.wxErrcode === 40001 || error.wxErrcode === 42001)
    if (refresh && expired && job.secret) {
      dropCachedToken(tokenCacheKey(runtime.settings.sessionSecret, job.appid, job.secret))
      return await withToken(job, runtime, fn, false)
    }
    throw error
  }
}

function logImage(job: InternalJob, runtime: DraftRuntime, image: JobImage) {
  if (!image.error)
    return
  runtime.logger.error({
    jobId: job.id,
    imageIndex: image.index,
    imageCode: image.error.code,
    ...(image.error.ossStatus == null ? {} : { ossStatus: image.error.ossStatus }),
    ...(image.error.ossCode ? { ossCode: image.error.ossCode } : {}),
    ...(image.error.wxErrcode == null ? {} : { wxErrcode: image.error.wxErrcode }),
  }, `draft image failed`)
}

function applyResult(job: InternalJob, runtime: DraftRuntime, result: DraftImageResult) {
  const image = job.images.find(item => item.index === result.index)
  if (!image || result.aborted)
    return
  image.status = result.status
  image.sizeIn = result.sizeIn
  image.sizeOut = result.sizeOut
  image.url = result.url
  image.warning = result.warning
  image.error = result.error
  if (result.status === `failed`)
    logImage(job, runtime, image)
}

function planImages(srcs: string[], imgOrigin: string) {
  return srcs.map((src, offset) => {
    const described = describeDraftImage(src, imgOrigin)
    const image: JobImage = {
      index: offset + 1,
      src,
      kind: described.kind,
      label: described.label,
      status: `waiting`,
    }
    return image
  })
}

function mapUploadError(error: unknown, imageIndex: number, signal?: AbortSignal) {
  if (signal?.aborted)
    throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
  if (error instanceof WechatCallError) {
    if (isJobLevelWechat(error.wxErrcode))
      throw error
    throw new ImagePrepareError(`WX_REJECTED`, wxRejectedMessage(error.wxErrcode), imageIndex, { wxErrcode: error.wxErrcode })
  }
  throw error
}

function uploadCallbacks(job: InternalJob, runtime: DraftRuntime) {
  return {
    upload: async (bytes: Buffer, filename: string, mime: string, imageIndex: number, signal: AbortSignal) => {
      if (job.stopReason === `cancel` || signal.aborted)
        throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
      try {
        return await withToken(job, runtime, token => uploadContentImage(runtime.settings.apiOrigin, token, bytes, filename, mime, signal))
      }
      catch (error) {
        mapUploadError(error, imageIndex, signal)
        throw error
      }
    },
    uploadMaterial: async (bytes: Buffer, filename: string, mime: string, imageIndex: number, signal: AbortSignal) => {
      if (job.stopReason === `cancel` || signal.aborted)
        throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
      try {
        return await withToken(job, runtime, token => uploadImageMaterial(runtime.settings.apiOrigin, token, bytes, filename, mime, signal))
      }
      catch (error) {
        mapUploadError(error, imageIndex, signal)
        throw error
      }
    },
  }
}

async function prepareSome(job: InternalJob, runtime: DraftRuntime, items: Array<{ src: string, index: number }>) {
  const source = createImageSource(runtime.storage, runtime.settings)
  const signal = job.abort?.signal ?? new AbortController().signal
  const prepared = await prepareContentImages({
    items,
    settings: runtime.settings,
    source,
    db: runtime.db,
    appid: job.appid,
    ownerSlug: job.ownerSlug,
    signal,
    gate: job.gate,
    ...uploadCallbacks(job, runtime),
    onUpdate: (index, patch) => {
      const image = job.images.find(item => item.index === index)
      if (!image || job.stopReason === `cancel`)
        return
      image.status = patch.status
      if (patch.sizeIn != null)
        image.sizeIn = patch.sizeIn
      if (patch.sizeOut != null)
        image.sizeOut = patch.sizeOut
      if (patch.error)
        image.error = patch.error
    },
  })
  for (const result of prepared)
    applyResult(job, runtime, result)
  return prepared
}

function articleHtml(job: InternalJob) {
  const replacements = new Map<string, string>()
  const skipped = new Set<string>()
  for (const image of job.images) {
    if (image.status === `done` && image.url)
      replacements.set(image.src, image.url)
    if (image.status === `skipped`)
      skipped.add(image.src)
  }
  const stripped = stripImageTags(job.html, skipped)
  return rewriteDraftHtml(stripped, replacements)
}

function warningsOf(job: InternalJob) {
  const warnings: string[] = [...(job.notes ?? [])]
  for (const image of job.images) {
    if (image.warning)
      warnings.push(image.warning)
    if (image.status === `skipped` && image.error)
      warnings.push(`第 ${image.index} 张图没有上传：${image.error.message}`)
  }
  return warnings
}

function wasCanceled(job: InternalJob) {
  return job.stopReason === `cancel`
}

async function finishArticle(job: InternalJob, runtime: DraftRuntime) {
  if (wasCanceled(job)) {
    job.status = `canceled`
    return
  }
  const content = articleHtml(job)
  const units = measureContent(content, runtime.settings.contentMeasure)
  if (units > runtime.settings.contentMaxChars || Buffer.byteLength(content) > CONTENT_MAX_BYTES)
    throw new StopDraft(mapWechatError(45002))
  job.status = `cover`
  const cover = job.coverReady ?? await ensureCover(job, runtime)
  if (wasCanceled(job)) {
    job.status = `canceled`
    return
  }
  const coverDigest = sha256(cover.bytes)
  const cachedCover = await readImageCache(runtime.db, job.appid, coverDigest)
  let thumbMediaId = cachedCover?.cover_media_id ?? ``
  if (!thumbMediaId) {
    const filename = cover.mime === `image/png` ? `cover.png` : `cover.jpg`
    const uploadCover = (token: string) => uploadCoverMaterial(runtime.settings.apiOrigin, token, cover.bytes, filename, cover.mime, job.abort?.signal)
    try {
      thumbMediaId = await withToken(job, runtime, uploadCover)
    }
    catch (error) {
      if (error instanceof WechatCallError && error.wxErrcode === 40007)
        thumbMediaId = await withToken(job, runtime, uploadCover)
      else
        throw error
    }
    await writeImageCache(runtime.db, { appid: job.appid, digest: coverDigest, coverMediaId: thumbMediaId })
  }
  job.status = `draft`
  const articleFor = (mediaId: string, withCrop: boolean): DraftArticle => ({
    article_type: `news`,
    title: job.title,
    author: job.author,
    digest: job.digest,
    content,
    thumb_media_id: mediaId,
    need_open_comment: job.needOpenComment,
    only_fans_can_comment: job.onlyFansCanComment,
    ...(withCrop && job.coverCrop?.c235 ? { pic_crop_235_1: job.coverCrop.c235 } : {}),
    ...(withCrop && job.coverCrop?.c11 ? { pic_crop_1_1: job.coverCrop.c11 } : {}),
    ...(job.contentSourceUrl ? { content_source_url: job.contentSourceUrl } : {}),
  })
  const submit = (mediaId: string, withCrop: boolean) =>
    withToken(job, runtime, token => addDraft(runtime.settings.apiOrigin, token, articleFor(mediaId, withCrop), job.abort?.signal))
  const hasCrop = Boolean(job.coverCrop?.c235 || job.coverCrop?.c11)
  let mediaId = ``
  try {
    mediaId = await submit(thumbMediaId, hasCrop)
  }
  catch (error) {
    // 40007：微信说封面素材无效。可能是裁剪参数被拒，也可能是缓存里的封面素材已经失效，
    // 先去掉裁剪再试，再不行就重新上传封面再试，都不行才把错误交给用户
    if (!(error instanceof WechatCallError) || error.wxErrcode !== 40007)
      throw error
    runtime.logger.info({ jobId: job.id, wxErrmsg: error.wxErrmsg, withCrop: hasCrop, cached: Boolean(cachedCover?.cover_media_id) }, `draft add rejected the cover, retrying`)
    let lastError: WechatCallError = error
    if (hasCrop) {
      try {
        mediaId = await submit(thumbMediaId, false)
        job.notes = [...(job.notes ?? []), `微信没有接受封面裁剪，已按默认居中裁剪推送，可到公众号后台再调整`]
      }
      catch (retryError) {
        if (!(retryError instanceof WechatCallError) || retryError.wxErrcode !== 40007)
          throw retryError
        lastError = retryError
      }
    }
    if (!mediaId) {
      const filename = cover.mime === `image/png` ? `cover.png` : `cover.jpg`
      const fresh = await withToken(job, runtime, token => uploadCoverMaterial(runtime.settings.apiOrigin, token, cover.bytes, filename, cover.mime, job.abort?.signal))
      await writeImageCache(runtime.db, { appid: job.appid, digest: coverDigest, coverMediaId: fresh })
      try {
        mediaId = await submit(fresh, false)
        if (hasCrop)
          job.notes = [...(job.notes ?? []), `微信没有接受封面裁剪，已按默认居中裁剪推送，可到公众号后台再调整`]
      }
      catch (finalError) {
        runtime.logger.info({ jobId: job.id, wxErrmsg: finalError instanceof WechatCallError ? finalError.wxErrmsg : ``, firstErrmsg: lastError.wxErrmsg }, `draft add rejected the fresh cover`)
        throw finalError
      }
    }
  }
  const warnings = warningsOf(job)
  job.imageCount = job.images.filter(image => image.status === `done` && image.kind !== `mmbiz`).length
  await finishPushLog(runtime.db, job.logId, job.imageCount, null)
  await markAccountPushed(runtime.db, job.ownerId, job.appid, runtime.now())
  job.result = warnings.length ? { mediaId, warnings } : { mediaId }
  job.error = undefined
  job.secret = undefined
  job.status = `done`
  runtime.logger.info({ jobId: job.id, images: job.imageCount }, `draft job done`)
}

function failedImages(job: InternalJob) {
  return job.images.filter(image => image.status === `failed`)
}

function enterAttention(job: InternalJob) {
  job.status = `needs_attention`
  job.secret = undefined
  job.error = undefined
}

function afterImages(job: InternalJob) {
  if (job.stopReason === `cancel`) {
    job.status = `canceled`
    return `stop` as const
  }
  if (job.stopReason === `deadline`) {
    for (const image of job.images) {
      if (image.status === `done` || image.status === `failed` || image.status === `skipped`)
        continue
      image.status = `failed`
      image.error = { code: `TIMEOUT`, message: IMAGE_MESSAGE.TIMEOUT }
    }
    if (job.images.some(image => image.status === `done`) && failedImages(job).length) {
      enterAttention(job)
    }
    else {
      job.status = `failed`
      job.error = localError(`TIMEOUT`, `推送超时，请重试`)
    }
    return `stop` as const
  }
  if (failedImages(job).length) {
    enterAttention(job)
    return `stop` as const
  }
  return `continue` as const
}

function prefixCoverError(error: unknown): never {
  if (error instanceof ImagePrepareError) {
    const message = error.message.startsWith(`封面：`) ? error.message : `封面：${error.message}`
    throw new ImagePrepareError(error.code, message, error.imageIndex, {
      ...(error.ossStatus == null ? {} : { ossStatus: error.ossStatus }),
      ...(error.ossCode ? { ossCode: error.ossCode } : {}),
      ...(error.wxErrcode == null ? {} : { wxErrcode: error.wxErrcode }),
    })
  }
  throw error
}

async function ensureCover(job: InternalJob, runtime: DraftRuntime) {
  if (job.coverReady)
    return job.coverReady
  const source = createImageSource(runtime.storage, runtime.settings)
  try {
    const cover = await prepareCoverBytes({
      ...(`bytes` in job.cover ? { upload: job.cover } : { src: job.cover.src }),
      settings: runtime.settings,
      ownerSlug: job.ownerSlug,
      source,
      signal: job.abort?.signal,
    })
    job.coverReady = { bytes: cover.bytes, mime: cover.mime }
    return job.coverReady
  }
  catch (error) {
    prefixCoverError(error)
  }
}

async function execute(job: InternalJob, runtime: DraftRuntime) {
  const stripped = rewriteDraftHtml(job.html, new Map())
  const srcs = listImageSrcs(stripped)
  job.images = planImages(srcs, runtime.settings.imgOrigin)
  job.progress = { done: 0, total: srcs.length }
  job.status = `images`
  job.status = `cover`
  await ensureCover(job, runtime)
  job.status = `images`
  await prepareSome(job, runtime, job.images.map(image => ({ src: image.src, index: image.index })))
  if (afterImages(job) === `stop`)
    return
  await finishArticle(job, runtime)
}

async function settle(job: InternalJob, runtime: DraftRuntime, work: () => Promise<void>) {
  const timer = setTimeout(() => {
    if (job.stopReason)
      return
    job.stopReason = `deadline`
    job.abort?.abort()
  }, Math.max(1, job.deadlineAt - Date.now()))
  try {
    await work()
  }
  catch (error) {
    if (job.stopReason === `cancel` || job.status === `canceled`) {
      job.status = `canceled`
      job.error = undefined
      return
    }
    const body = draftErrorFrom(error, runtime.settings)
    job.error = body
    job.secret = undefined
    job.status = `failed`
    if (job.reached)
      await finishPushLog(runtime.db, job.logId, job.imageCount, body.wxErrcode ?? null).catch(() => {})
    runtime.logger.error({ jobId: job.id, errorCode: body.code, wxErrcode: body.wxErrcode ?? null, wxErrmsg: error instanceof WechatCallError ? error.wxErrmsg : undefined }, `draft job failed`)
  }
  finally {
    clearTimeout(timer)
    job.secret = undefined
    if (!job.reached && job.status !== `needs_attention`)
      await voidPushLog(runtime.db, job.logId).catch(() => {})
    if (jobs.get(job.id) === job)
      releaseSlot(job)
  }
}

export async function runDraftJob(job: InternalJob, runtime: DraftRuntime) {
  job.abort = new AbortController()
  job.gate.stopped = false
  await settle(job, runtime, () => execute(job, runtime))
}

export function retryFailedJob(id: string, ownerId: string, secret: string, runtime: DraftRuntime) {
  const job = ownedDraftJob(id, ownerId, runtime.now().getTime())
  if (typeof job === `string`)
    return { code: job }
  if (job.status !== `failed`)
    return { code: `closed` as const }
  if (!claimDraftSlot(runtime.settings.concurrency))
    return { code: `busy` as const }
  job.secret = secret
  job.stopReason = null
  job.gate.stopped = false
  job.error = undefined
  job.abort = new AbortController()
  job.deadlineAt = Date.now() + runtime.settings.jobTimeoutMs
  job.slotReleased = false
  job.status = `queued`
  const done = settle(job, runtime, () => execute(job, runtime))
  return { code: `ok` as const, done }
}

export function retryFailedImages(id: string, ownerId: string, secret: string, runtime: DraftRuntime) {
  const job = ownedDraftJob(id, ownerId, runtime.now().getTime())
  if (typeof job === `string`)
    return { code: job }
  if (job.status !== `needs_attention`)
    return { code: `closed` as const }
  if (!claimDraftSlot(runtime.settings.concurrency))
    return { code: `busy` as const }
  job.secret = secret
  job.stopReason = null
  job.gate.stopped = false
  job.abort = new AbortController()
  job.deadlineAt = Date.now() + runtime.settings.jobTimeoutMs
  job.slotReleased = false
  const failed = failedImages(job)
  for (const image of failed) {
    image.status = `waiting`
    image.error = undefined
  }
  job.status = `images`
  const done = settle(job, runtime, async () => {
    await prepareSome(job, runtime, failed.map(image => ({ src: image.src, index: image.index })))
    if (afterImages(job) === `stop`)
      return
    await finishArticle(job, runtime)
  })
  return { code: `ok` as const, done }
}

export function skipFailedImages(id: string, ownerId: string, secret: string, runtime: DraftRuntime) {
  const job = ownedDraftJob(id, ownerId, runtime.now().getTime())
  if (typeof job === `string`)
    return { code: job }
  if (job.status !== `needs_attention`)
    return { code: `closed` as const }
  if (!claimDraftSlot(runtime.settings.concurrency))
    return { code: `busy` as const }
  job.secret = secret
  job.stopReason = null
  job.abort = new AbortController()
  job.deadlineAt = Date.now() + runtime.settings.jobTimeoutMs
  job.slotReleased = false
  for (const image of failedImages(job)) {
    image.status = `skipped`
    if (!image.error)
      image.error = { code: `FETCH_FAILED`, message: IMAGE_MESSAGE.FETCH_FAILED }
  }
  job.status = `cover`
  const done = settle(job, runtime, () => finishArticle(job, runtime))
  return { code: `ok` as const, done }
}

export function cancelDraftJob(id: string, ownerId: string, nowMs: number, db?: Db) {
  const job = ownedDraftJob(id, ownerId, nowMs)
  if (typeof job === `string`)
    return job
  if (job.status === `done` || job.status === `failed` || job.status === `canceled`)
    return viewOf(job)
  const logId = job.logId
  const reached = job.reached
  job.stopReason = `cancel`
  job.status = `canceled`
  job.secret = undefined
  job.error = undefined
  job.abort?.abort()
  releaseSlot(job)
  if (!reached && db)
    void voidPushLog(db, logId).catch(() => {})
  return viewOf(job)
}
