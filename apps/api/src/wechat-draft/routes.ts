import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { SessionOwner } from '../accounts'
import type { Db } from '../db'
import type { ObjectStorage } from '../storage'
import { ApiError, isLocalHost } from '../accounts'
import { requestOrigin } from '../web'
import { takeCheckSlot } from './check-limit'
import { countDrafts, requestStableToken } from './client'
import { readWechatDraftSettings } from './config'
import {
  countAppPushes,
  countPushes,
  deleteAccount,
  hashAppId,
  insertPushLog,
  listAccounts,
  runRetention,
} from './db'
import { copyableEgressIp } from './errors'
import { codePointLength } from './html'
import {
  cancelDraftJob,
  claimDraftSlot,
  createDraftJob,
  draftErrorFrom,
  openDraftFor,
  pruneDraftJobs,
  readDraftJob,
  releaseDraftSlot,
  retryFailedImages,
  retryFailedJob,
  runDraftJob,
  skipFailedImages,
} from './jobs'
import { sniffImage } from './ssrf'

const BODY_LIMIT = 3 * 1024 * 1024
const objectSchema = { type: `object`, additionalProperties: false } as const

export interface DraftRouteDeps {
  db: Db
  storage: ObjectStorage
  now: () => Date
  apiOrigin?: string
  settings?: ReturnType<typeof readWechatDraftSettings>
  lookupPublicIp?: () => Promise<string>
  requireOwner: (request: FastifyRequest, reply: FastifyReply) => Promise<SessionOwner>
  logger: { info: (obj: unknown, msg?: string) => void, error: (obj: unknown, msg?: string) => void }
}

function originHost(apiOrigin: string) {
  try {
    return new URL(apiOrigin).hostname
  }
  catch {
    return ``
  }
}

function accountEgress(apiOrigin: string, egressIp: string) {
  if (isLocalHost(originHost(apiOrigin)))
    return { egressIp: ``, egressHint: `local` as const }
  const ip = copyableEgressIp(egressIp)
  if (!ip)
    return { egressIp: ``, egressHint: `unknown` as const }
  return { egressIp: ip, egressHint: `server` as const }
}

let rateChain: Promise<void> = Promise.resolve()

function withRateLock<T>(fn: () => Promise<T>) {
  const run = rateChain.then(fn, fn)
  rateChain = run.then(() => {}, () => {})
  return run
}

function asRecord(value: unknown) {
  if (!value || typeof value !== `object` || Array.isArray(value))
    return {}
  return value as Record<string, unknown>
}

function requiredText(value: unknown) {
  return typeof value === `string` ? value : ``
}

function optionalText(value: unknown) {
  if (value == null)
    return ``
  return typeof value === `string` ? value : null
}

function flag(value: unknown, fallback: 0 | 1) {
  if (value == null)
    return fallback
  if (value === 0 || value === 1)
    return value
  return null
}

function decodeCoverUpload(value: string) {
  const compact = value.replace(/\s+/g, ``)
  if (!compact || !/^[A-Z0-9+/=]+$/i.test(compact))
    throw new ApiError(400, `BAD_COVER`, `封面需要是 JPG 或 PNG，且不超过 1.5MB`)
  const bytes = Buffer.from(compact, `base64`)
  if (!bytes.length || bytes.length > Math.floor(1.5 * 1024 * 1024))
    throw new ApiError(400, `BAD_COVER`, `封面需要是 JPG 或 PNG，且不超过 1.5MB`)
  const kind = sniffImage(bytes)
  if (kind !== `jpeg` && kind !== `png`)
    throw new ApiError(400, `BAD_COVER`, `封面需要是 JPG 或 PNG，且不超过 1.5MB`)
  return { bytes, mime: kind === `png` ? `image/png` : `image/jpeg` }
}

const CROP_PART = String.raw`(0|1|0\.\d{1,6}|1\.0{1,6})`
const CROP_PATTERN = new RegExp(`^${CROP_PART}_${CROP_PART}_${CROP_PART}_${CROP_PART}$`)

/** 封面裁剪范围：X1_Y1_X2_Y2，0 到 1 之间，右下角要在左上角之后；格式不对就拒绝，不往微信发 */
export function cropValue(value: unknown) {
  if (value == null || value === ``)
    return ``
  if (typeof value !== `string`)
    return null
  const match = CROP_PATTERN.exec(value)
  if (!match)
    return null
  const [x1, y1, x2, y2] = match.slice(1).map(Number)
  return x2 > x1 && y2 > y1 ? value : null
}

function parseCoverCrop(value: unknown) {
  if (value == null)
    return undefined
  const record = asRecord(value)
  const c235 = cropValue(record.c235)
  const c11 = cropValue(record.c11)
  if (c235 == null || c11 == null)
    throw new ApiError(400, `BAD_COVER_CROP`, `封面裁剪范围不对`)
  if (!c235 && !c11)
    return undefined
  return { ...(c235 ? { c235 } : {}), ...(c11 ? { c11 } : {}) }
}

function parseJobBody(body: unknown) {
  const record = asRecord(body)
  const appid = requiredText(record.appid).trim()
  const secret = requiredText(record.secret)
  const title = requiredText(record.title).trim()
  const author = optionalText(record.author)
  const digest = optionalText(record.digest)
  const contentSourceUrl = optionalText(record.contentSourceUrl)
  const html = requiredText(record.html)
  if (!/^wx[0-9a-f]{16}$/i.test(appid))
    throw new ApiError(400, `BAD_APPID`, `AppID 格式不对`)
  if (secret.length < 16 || secret.length > 64)
    throw new ApiError(400, `BAD_SECRET`, `AppSecret 长度需要在 16 到 64 之间`)
  if (!title)
    throw new ApiError(400, `BAD_TITLE`, `请填写标题`)
  if (codePointLength(title) > 32)
    throw new ApiError(400, `TITLE_TOO_LONG`, `标题超过 32 个字`)
  if (author == null)
    throw new ApiError(400, `BAD_REQUEST`, `请求格式不正确`)
  if (codePointLength(author) > 16)
    throw new ApiError(400, `BAD_AUTHOR`, `作者超过 16 个字`)
  if (digest == null)
    throw new ApiError(400, `BAD_REQUEST`, `请求格式不正确`)
  if (codePointLength(digest) > 120)
    throw new ApiError(400, `DIGEST_TOO_LONG`, `摘要超过 120 个字`)
  if (contentSourceUrl == null)
    throw new ApiError(400, `BAD_REQUEST`, `请求格式不正确`)
  if (contentSourceUrl) {
    if (Buffer.byteLength(contentSourceUrl) > 1024)
      throw new ApiError(400, `BAD_SOURCE_URL`, `原文链接超过 1KB`)
    let parsed: URL
    try {
      parsed = new URL(contentSourceUrl)
    }
    catch {
      throw new ApiError(400, `BAD_SOURCE_URL`, `原文链接需要是 https 地址`)
    }
    if (parsed.protocol !== `https:`)
      throw new ApiError(400, `BAD_SOURCE_URL`, `原文链接需要是 https 地址`)
  }
  if (!html.trim())
    throw new ApiError(400, `BAD_HTML`, `请先写正文`)
  if (Buffer.byteLength(html) > 2_500_000)
    throw new ApiError(400, `BAD_HTML`, `正文太大`)
  const cover = asRecord(record.cover)
  const coverSrc = optionalText(cover.src)
  const coverUpload = optionalText(cover.upload)
  if (coverSrc == null || coverUpload == null)
    throw new ApiError(400, `BAD_COVER`, `请选择一张封面`)
  if (!!coverSrc === !!coverUpload)
    throw new ApiError(400, `BAD_COVER`, `请选择一张封面`)
  const coverCrop = parseCoverCrop(record.coverCrop)
  const needOpenComment = flag(record.needOpenComment, 0)
  const onlyFansCanComment = flag(record.onlyFansCanComment, 0)
  if (needOpenComment == null || onlyFansCanComment == null)
    throw new ApiError(400, `BAD_REQUEST`, `请求格式不正确`)
  return {
    appid: appid.toLowerCase(),
    secret,
    title,
    author,
    digest,
    ...(contentSourceUrl ? { contentSourceUrl } : {}),
    html,
    cover: coverUpload
      ? decodeCoverUpload(coverUpload)
      : { src: coverSrc },
    ...(coverCrop ? { coverCrop } : {}),
    needOpenComment,
    onlyFansCanComment,
  }
}

export async function registerWechatDraftRoutes(app: FastifyInstance, deps: DraftRouteDeps) {
  const settings = deps.settings ?? readWechatDraftSettings()
  const settingsFor = (request: FastifyRequest) => ({ ...settings, imgOrigin: settings.imgOrigin || requestOrigin(request) })
  if (!settings.enabled)
    return

  const timer = setInterval(() => {
    runRetention(deps.db, deps.now()).catch((error: unknown) => {
      const name = error instanceof Error ? error.name : `Error`
      deps.logger.error({ name }, `draft retention failed`)
    })
  }, 24 * 60 * 60 * 1000)
  timer.unref?.()
  const cleanup = setInterval(() => pruneDraftJobs(deps.now().getTime()), 60_000)
  cleanup.unref()
  app.addHook(`onClose`, async () => {
    clearInterval(timer)
    clearInterval(cleanup)
  })

  app.post(`/v1/wechat/draft-jobs`, {
    bodyLimit: BODY_LIMIT,
    schema: {
      body: {
        ...objectSchema,
        required: [`appid`, `secret`, `title`, `html`, `cover`],
        properties: {
          appid: { type: `string`, minLength: 18, maxLength: 18 },
          secret: { type: `string`, minLength: 16, maxLength: 64 },
          title: { type: `string`, minLength: 1, maxLength: 64 },
          author: { type: `string`, maxLength: 32 },
          digest: { type: `string`, maxLength: 240 },
          contentSourceUrl: { type: `string`, maxLength: 1024 },
          html: { type: `string`, minLength: 1, maxLength: 2_500_000 },
          cover: {
            ...objectSchema,
            properties: {
              src: { type: `string`, minLength: 1, maxLength: 2000 },
              upload: { type: `string`, minLength: 1, maxLength: 2_100_000 },
            },
          },
          coverCrop: {
            ...objectSchema,
            properties: {
              c235: { type: `string`, maxLength: 64 },
              c11: { type: `string`, maxLength: 64 },
            },
          },
          needOpenComment: { type: `integer`, enum: [0, 1] },
          onlyFansCanComment: { type: `integer`, enum: [0, 1] },
        },
      },
    },
    preValidation: async (request) => {
      const record = asRecord(request.body)
      const cover = asRecord(record.cover)
      if (typeof cover.upload === `string` && cover.upload.length > 2_100_000)
        throw new ApiError(400, `COVER_TOO_LARGE`, `封面太大，请换一张小一点的图`)
    },
  }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const parsed = parseJobBody(request.body)
    const nowMs = deps.now().getTime()
    if (openDraftFor(owner.id, nowMs))
      throw new ApiError(409, `JOB_OPEN`, `已有一个推送没有结束`)
    if (!claimDraftSlot(settings.concurrency))
      throw new ApiError(429, `BUSY`, `已有推送正在进行，请稍后再试`)
    try {
      const logId = await withRateLock(async () => {
        const now = deps.now()
        const hourAgo = new Date(now.getTime() - 60 * 60 * 1000)
        const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)
        const appidHash = hashAppId(parsed.appid)
        const ownerHour = await countPushes(deps.db, owner.id, hourAgo)
        if (ownerHour >= settings.perOwnerHour)
          throw new ApiError(429, `RATE_LIMIT`, `操作太频繁，请稍后再试`)
        const ownerDay = await countPushes(deps.db, owner.id, dayAgo)
        if (ownerDay >= settings.perOwnerDay)
          throw new ApiError(429, `RATE_LIMIT`, `今天的推送次数已用完`)
        const appidDay = await countAppPushes(deps.db, appidHash, dayAgo)
        if (appidDay >= settings.perAppidDay)
          throw new ApiError(429, `RATE_LIMIT`, `这个公众号今天的推送次数已用完`)
        return insertPushLog(deps.db, { ownerId: owner.id, appidHash, at: now })
      })
      const startedAt = deps.now().getTime()
      const job = createDraftJob({
        ownerId: owner.id,
        ownerSlug: owner.publicSlug,
        logId,
        appid: parsed.appid,
        secret: parsed.secret,
        title: parsed.title,
        author: parsed.author,
        digest: parsed.digest,
        ...(parsed.contentSourceUrl ? { contentSourceUrl: parsed.contentSourceUrl } : {}),
        html: parsed.html,
        cover: parsed.cover,
        ...(parsed.coverCrop ? { coverCrop: parsed.coverCrop } : {}),
        needOpenComment: parsed.needOpenComment,
        onlyFansCanComment: parsed.onlyFansCanComment,
        startedAt,
        deadlineAt: startedAt + settings.jobTimeoutMs,
      })
      const runtime = {
        db: deps.db,
        storage: deps.storage,
        settings: settingsFor(request),
        now: deps.now,
        logger: deps.logger,
      }
      void runDraftJob(job, runtime)
      return { jobId: job.id }
    }
    catch (error) {
      releaseDraftSlot()
      throw error
    }
  })

  app.get(`/v1/wechat/draft-jobs/:jobId`, {
    schema: {
      params: {
        ...objectSchema,
        required: [`jobId`],
        properties: { jobId: { type: `string`, pattern: `^[a-f0-9]{32}$` } },
      },
    },
  }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const jobId = (request.params as { jobId: string }).jobId
    const found = readDraftJob(jobId, owner.id, deps.now().getTime())
    if (found === `missing`)
      throw new ApiError(404, `NOT_FOUND`, `任务不存在`)
    if (found === `expired`)
      throw new ApiError(404, `JOB_LOST`, `任务丢失（服务重启过），可以重新推送`)
    return found
  })

  const jobParams = {
    params: {
      ...objectSchema,
      required: [`jobId`],
      properties: { jobId: { type: `string`, pattern: `^[a-f0-9]{32}$` } },
    },
  }
  const secretBody = {
    body: {
      ...objectSchema,
      required: [`secret`],
      properties: { secret: { type: `string`, minLength: 16, maxLength: 64 } },
    },
  }
  const runtime = (request: FastifyRequest) => ({
    db: deps.db,
    storage: deps.storage,
    settings: settingsFor(request),
    now: deps.now,
    logger: deps.logger,
  })

  function continueAttention(kind: `retry` | `skip`) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const owner = await deps.requireOwner(request, reply)
      const jobId = (request.params as { jobId: string }).jobId
      const secret = requiredText(asRecord(request.body).secret)
      const started = kind === `retry`
        ? retryFailedImages(jobId, owner.id, secret, runtime(request))
        : skipFailedImages(jobId, owner.id, secret, runtime(request))
      if (started.code === `missing`)
        throw new ApiError(404, `NOT_FOUND`, `任务不存在`)
      if (started.code === `expired`)
        throw new ApiError(404, `JOB_LOST`, `任务丢失（服务重启过），可以重新推送`)
      if (started.code === `closed`)
        throw new ApiError(409, `JOB_CLOSED`, `这个推送已经结束`)
      if (started.code === `busy`)
        throw new ApiError(429, `BUSY`, `已有推送正在进行，请稍后再试`)
      void started.done
      return { ok: true }
    }
  }

  app.post(`/v1/wechat/draft-jobs/:jobId/retry`, { schema: { ...jobParams, ...secretBody } }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const jobId = (request.params as { jobId: string }).jobId
    const secret = requiredText(asRecord(request.body).secret)
    const started = retryFailedJob(jobId, owner.id, secret, runtime(request))
    if (started.code === `missing`)
      throw new ApiError(404, `NOT_FOUND`, `任务不存在`)
    if (started.code === `expired`)
      throw new ApiError(404, `JOB_LOST`, `任务丢失（服务重启过），可以重新推送`)
    if (started.code === `closed`)
      throw new ApiError(409, `JOB_CLOSED`, `这个推送已经结束`)
    if (started.code === `busy`)
      throw new ApiError(429, `BUSY`, `已有推送正在进行，请稍后再试`)
    void started.done
    return { ok: true }
  })
  app.post(`/v1/wechat/draft-jobs/:jobId/retry-images`, { schema: { ...jobParams, ...secretBody } }, continueAttention(`retry`))
  app.post(`/v1/wechat/draft-jobs/:jobId/skip-failed`, { schema: { ...jobParams, ...secretBody } }, continueAttention(`skip`))
  app.delete(`/v1/wechat/draft-jobs/:jobId`, { schema: jobParams }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const jobId = (request.params as { jobId: string }).jobId
    const found = cancelDraftJob(jobId, owner.id, deps.now().getTime(), deps.db)
    if (found === `missing`)
      throw new ApiError(404, `NOT_FOUND`, `任务不存在`)
    if (found === `expired`)
      throw new ApiError(404, `JOB_LOST`, `任务丢失（服务重启过），可以重新推送`)
    return found
  })

  app.post(`/v1/wechat/check`, {
    schema: {
      body: {
        ...objectSchema,
        required: [`appid`, `secret`],
        properties: {
          appid: { type: `string`, minLength: 18, maxLength: 18 },
          secret: { type: `string`, minLength: 16, maxLength: 64 },
        },
      },
    },
  }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const record = asRecord(request.body)
    const appid = requiredText(record.appid).trim().toLowerCase()
    const secret = requiredText(record.secret)
    if (!/^wx[0-9a-f]{16}$/.test(appid))
      throw new ApiError(400, `BAD_APPID`, `AppID 格式不对`)
    if (secret.length < 16 || secret.length > 64)
      throw new ApiError(400, `BAD_SECRET`, `AppSecret 长度需要在 16 到 64 之间`)
    if (!takeCheckSlot(owner.id, deps.now().getTime()))
      throw new ApiError(429, `RATE_LIMIT`, `检查太频繁，请稍后再试`)
    try {
      const fresh = await requestStableToken(settings.apiOrigin, appid, secret)
      await countDrafts(settings.apiOrigin, fresh.token)
      return { ok: true, message: `这个公众号可以推送` }
    }
    catch (error) {
      const body = draftErrorFrom(error, settings)
      return {
        ok: false,
        code: body.code,
        message: body.message,
        ...(body.action ? { action: body.action } : {}),
        ...(body.ip ? { ip: body.ip } : {}),
        ...(body.wxErrcode == null ? {} : { wxErrcode: body.wxErrcode }),
      }
    }
  })

  app.get(`/v1/wechat/accounts`, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const accounts = await listAccounts(deps.db, owner.id)
    return {
      accounts,
      ...accountEgress(deps.apiOrigin || requestOrigin(request), settings.egressIp),
    }
  })

  app.delete(`/v1/wechat/accounts/:appid`, {
    schema: {
      params: {
        ...objectSchema,
        required: [`appid`],
        properties: { appid: { type: `string`, pattern: `^wx[0-9a-fA-F]{16}$` } },
      },
    },
  }, async (request, reply) => {
    const owner = await deps.requireOwner(request, reply)
    const appid = (request.params as { appid: string }).appid.toLowerCase()
    const removed = await deleteAccount(deps.db, owner.id, appid)
    if (!removed)
      throw new ApiError(404, `NOT_FOUND`, `没有这个公众号的推送记录`)
    return { ok: true }
  })
}
