import type { Db } from '../db'
import type { ObjectStorage } from '../storage'
import type { WechatDraftSettings } from './config'
import { randomBytes } from 'node:crypto'
import OSS from 'ali-oss'
import { isLocalDiskStorage, isMutableStorage } from '../storage'
import { WechatCallError } from './client'
import { readImageCache, sha256, writeImageCache } from './db'
import { imageRequestUrl } from './html'
import { localImageProcessor } from './local-image-process'
import { fetchPublicImage, sniffImage, SsrfError } from './ssrf'

const CONTENT_MAX = 1_000_000
const COVER_MAX = 10 * 1024 * 1024
const MATERIAL_MAX = 10 * 1024 * 1024

const JPG_STEPS = [
  `image/resize,l_2560/format,jpg/quality,q_85`,
  `image/resize,l_2560/format,jpg/quality,q_70`,
  `image/resize,l_1600/format,jpg/quality,q_70`,
]

export function spaceMissingMessage(input: { index?: number, label?: string } = {}) {
  const label = input.label?.trim()
  if (input.index && label)
    return `第 ${input.index} 张图（${label}）在图片空间里已不存在：删掉它或跳过`
  if (input.index)
    return `第 ${input.index} 张图在图片空间里已不存在：删掉它或跳过`
  if (label)
    return `${label} 在图片空间里已不存在：删掉它或跳过`
  return `图片空间里找不到这张图`
}

export const IMAGE_MESSAGE = {
  SPACE_NOT_FOUND: `图片空间里找不到这张图`,
  OSS_DENIED: `服务器没有读取或处理这张图的权限`,
  OSS_PROCESS: `图片压缩失败`,
  OSS_TIMEOUT: `读取图片超时`,
  FETCH_BLOCKED: `这张外部图片的地址不允许下载`,
  FETCH_FAILED: `外部图片下载失败（对方拒绝、不存在或超时）`,
  FETCH_NOT_IMAGE: `这个地址不是图片`,
  TOO_LARGE: `压缩后仍超过 1MB`,
  BAD_FORMAT: `微信不接受这个格式`,
  TIMEOUT: `这张图处理超时`,
} as const

export function wxRejectedMessage(wxErrcode: number) {
  return `微信拒绝了这张图（错误码 ${wxErrcode}）`
}

const JOB_LEVEL_WECHAT = new Set([
  -1,
  40001,
  40013,
  40125,
  40164,
  40243,
  42001,
  45009,
  45011,
  48001,
  61004,
  89501,
  89502,
  89503,
  89504,
  89505,
  89506,
  89507,
])

export function isJobLevelWechat(wxErrcode: number) {
  return JOB_LEVEL_WECHAT.has(wxErrcode)
}

export class ImagePrepareError extends Error {
  readonly ossStatus?: number
  readonly ossCode?: string
  readonly wxErrcode?: number

  constructor(
    readonly code: string,
    message: string,
    readonly imageIndex?: number,
    detail?: { ossStatus?: number, ossCode?: string, wxErrcode?: number },
  ) {
    super(message)
    this.name = `ImagePrepareError`
    this.ossStatus = detail?.ossStatus
    this.ossCode = detail?.ossCode
    this.wxErrcode = detail?.wxErrcode
  }
}

export function mapOssError(error: unknown) {
  const status = ossStatus(error)
  const code = ossCode(error)
  const detail = {
    ...(status == null ? {} : { ossStatus: status }),
    ...(code ? { ossCode: code } : {}),
  }
  if (status === 404 || code === `NoSuchKey` || code === `NoSuchBucket`)
    return new ImagePrepareError(`SPACE_NOT_FOUND`, IMAGE_MESSAGE.SPACE_NOT_FOUND, undefined, detail)
  if (status === 403 || code === `AccessDenied`)
    return new ImagePrepareError(`OSS_DENIED`, IMAGE_MESSAGE.OSS_DENIED, undefined, detail)
  if (isOssTimeout(error, code))
    return new ImagePrepareError(`OSS_TIMEOUT`, IMAGE_MESSAGE.OSS_TIMEOUT, undefined, detail)
  return new ImagePrepareError(`OSS_PROCESS`, IMAGE_MESSAGE.OSS_PROCESS, undefined, detail)
}

export function imageErrorFromSsrf(error: SsrfError, imageIndex?: number) {
  if (error.reason === `type` || error.reason === `magic`)
    return new ImagePrepareError(`FETCH_NOT_IMAGE`, IMAGE_MESSAGE.FETCH_NOT_IMAGE, imageIndex)
  if (error.reason === `timeout` || error.reason === `network` || error.reason === `status` || error.reason === `dns` || error.reason === `size`)
    return new ImagePrepareError(`FETCH_FAILED`, IMAGE_MESSAGE.FETCH_FAILED, imageIndex)
  return new ImagePrepareError(`FETCH_BLOCKED`, IMAGE_MESSAGE.FETCH_BLOCKED, imageIndex)
}

function ossStatus(error: unknown) {
  if (!error || typeof error !== `object`)
    return undefined
  const record = error as { status?: unknown, statusCode?: unknown, res?: { status?: unknown } }
  const status = record.status ?? record.statusCode ?? record.res?.status
  return typeof status === `number` ? status : undefined
}

function ossCode(error: unknown) {
  if (!error || typeof error !== `object`)
    return ``
  const code = (error as { code?: unknown }).code
  return typeof code === `string` ? code : ``
}

function isOssTimeout(error: unknown, code: string) {
  const name = error instanceof Error ? error.name : ``
  return code === `TimeoutError` || code === `RequestTimeout` || code === `ECONNABORTED` || name === `TimeoutError` || /timeout/i.test(code) || /timeout/i.test(name)
}

export type DraftImageKind = `space` | `mmbiz` | `external`
export type ImagePhase = `waiting` | `reading` | `compressing` | `uploading` | `done` | `failed` | `skipped`

export interface DraftImageResult {
  index: number
  src: string
  kind: DraftImageKind
  label: string
  status: `done` | `failed`
  aborted?: boolean
  sizeIn?: number
  sizeOut?: number
  url?: string
  warning?: string
  error?: { code: string, message: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }
}

interface ObjectBytes {
  bytes: Buffer
  mime: string
}

interface ImageSource {
  readOriginal: (key: string, timeoutMs: number) => Promise<ObjectBytes | null>
  readProcessed: (key: string, process: string, timeoutMs: number) => Promise<Buffer>
  putTemp: (key: string, bytes: Buffer, mime: string) => Promise<void>
  deleteTemp: (key: string) => Promise<void>
}

interface OssGetResult {
  content?: Buffer | Uint8Array | string
}

interface OssDraftClient {
  get: (name: string, options?: { process?: string, timeout?: number }) => Promise<OssGetResult>
  put: (name: string, file: Buffer, options?: { timeout?: number }) => Promise<unknown>
  delete: (name: string) => Promise<unknown>
}

type MemoryProcessor = (body: Buffer, process: string) => Buffer

let memoryProcessor: MemoryProcessor | null = null

export function useTestImageProcessor(processor: MemoryProcessor | null) {
  memoryProcessor = processor
}

function asBuffer(content: OssGetResult[`content`]) {
  if (!content)
    return Buffer.alloc(0)
  if (Buffer.isBuffer(content))
    return content
  if (content instanceof Uint8Array)
    return Buffer.from(content)
  return Buffer.from(content)
}

export async function readStoredOriginal(load: () => Promise<OssGetResult>): Promise<ObjectBytes | null> {
  try {
    const result = await load()
    const bytes = asBuffer(result.content)
    if (!bytes.length)
      return null
    const kind = sniffImage(bytes)
    const mime = kind === `png` ? `image/png` : kind === `gif` ? `image/gif` : kind === `webp` ? `image/webp` : `image/jpeg`
    return { bytes, mime }
  }
  catch (error) {
    throw mapOssError(error)
  }
}

function localSource(storage: ObjectStorage): ImageSource {
  async function readOriginal(key: string) {
    try {
      const found = await storage.head(key)
      if (!found)
        throw Object.assign(new Error(`missing`), { status: 404, code: `NoSuchKey` })
      const bytes = found.body ?? await storage.getRange(key, 0, found.size - 1)
      if (!bytes)
        throw Object.assign(new Error(`missing`), { status: 404, code: `NoSuchKey` })
      return { bytes, mime: found.mime }
    }
    catch (error) {
      throw mapOssError(error)
    }
  }

  return {
    readOriginal,
    async readProcessed(key, process) {
      const { bytes } = await readOriginal(key)
      const result = memoryProcessor ? memoryProcessor(bytes, process) : await localImageProcessor(bytes, process)
      if (!result)
        throw new ImagePrepareError(`OSS_PROCESS`, IMAGE_MESSAGE.OSS_PROCESS)
      return result
    },
    async putTemp(key, bytes, mime) {
      try {
        if (isLocalDiskStorage(storage))
          await storage.put(key, bytes, mime)
        else if (isMutableStorage(storage))
          storage.put(key, { size: bytes.length, mime, body: bytes })
      }
      catch (error) {
        throw mapOssError(error)
      }
    },
    async deleteTemp(key) {
      try {
        await storage.delete(key)
      }
      catch (error) {
        throw mapOssError(error)
      }
    },
  }
}

function aliyunSource(client: OssDraftClient): ImageSource {
  return {
    readOriginal(key, timeoutMs) {
      return readStoredOriginal(() => client.get(key, { timeout: timeoutMs }))
    },
    async readProcessed(key, process, timeoutMs) {
      try {
        const result = await client.get(key, { process, timeout: timeoutMs })
        const bytes = asBuffer(result.content)
        if (!bytes.length)
          throw new ImagePrepareError(`OSS_PROCESS`, IMAGE_MESSAGE.OSS_PROCESS)
        return bytes
      }
      catch (error) {
        if (error instanceof ImagePrepareError)
          throw error
        throw mapOssError(error)
      }
    },
    async putTemp(key, bytes, _mime) {
      try {
        await client.put(key, bytes, { timeout: 60_000 })
      }
      catch (error) {
        throw mapOssError(error)
      }
    },
    async deleteTemp(key) {
      try {
        await client.delete(key)
      }
      catch (error) {
        throw mapOssError(error)
      }
    },
  }
}

export function createImageSource(storage: ObjectStorage, settings: WechatDraftSettings) {
  if (isLocalDiskStorage(storage) || isMutableStorage(storage))
    return localSource(storage)
  const client = new OSS({
    region: settings.oss.region.startsWith(`oss-`) ? settings.oss.region : `oss-${settings.oss.region}`,
    accessKeyId: settings.oss.accessKeyId,
    accessKeySecret: settings.oss.accessKeySecret,
    bucket: settings.oss.bucket,
    authorizationV4: true,
  }) as unknown as OssDraftClient
  return aliyunSource(client)
}

function blockedSrc(src: string) {
  const value = src.trim()
  if (!value)
    return true
  if (/^data:/i.test(value) || /^blob:/i.test(value))
    return true
  return !/^[a-z][a-z0-9+.-]*:/i.test(value)
}

function parseHttp(src: string) {
  try {
    const url = new URL(src)
    if (url.protocol !== `http:` && url.protocol !== `https:`)
      return null
    return url
  }
  catch {
    return null
  }
}

function isMmbiz(url: URL) {
  return url.hostname === `mmbiz.qpic.cn` || url.hostname === `mmbiz.qlogo.cn`
}

function isOwnImage(url: URL, imgOrigin: string) {
  if (!imgOrigin)
    return false
  try {
    return url.origin === new URL(imgOrigin).origin
  }
  catch {
    return false
  }
}

function decodeSegment(value: string) {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

export function imageLabel(url: URL, kind: DraftImageKind) {
  const last = decodeSegment(url.pathname.split(`/`).filter(Boolean).pop() || url.hostname)
  if (kind === `space`)
    return last
  return `${url.hostname}/${last}`
}

export function describeDraftImage(src: string, imgOrigin: string) {
  const url = parseHttp(imageRequestUrl(src))
  if (!url)
    return { kind: `external` as const, label: `图片` }
  const kind = imageKindOf(url, imgOrigin)
  return { kind, label: imageLabel(url, kind) }
}

export function imageKindOf(url: URL, imgOrigin: string): DraftImageKind {
  if (isOwnImage(url, imgOrigin))
    return `space`
  if (isMmbiz(url))
    return `mmbiz`
  return `external`
}

function objectKey(url: URL, ownerSlug: string) {
  let key = ``
  try {
    key = decodeURIComponent(url.pathname.replace(/^\//, ``))
  }
  catch {
    throw new ImagePrepareError(`FETCH_BLOCKED`, IMAGE_MESSAGE.FETCH_BLOCKED)
  }
  const prefix = `u/${ownerSlug}/`
  if (!ownerSlug || !key.startsWith(prefix) || key.length === prefix.length || key.includes(`..`))
    throw new ImagePrepareError(`FETCH_BLOCKED`, IMAGE_MESSAGE.FETCH_BLOCKED)
  return key
}

export function imageLongEdge(bytes: Buffer) {
  const png = pngSize(bytes)
  if (png)
    return Math.max(png.width, png.height)
  const jpeg = jpegSize(bytes)
  if (jpeg)
    return Math.max(jpeg.width, jpeg.height)
  return null
}

function pngSize(bytes: Buffer) {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes.toString(`ascii`, 1, 4) !== `PNG`)
    return null
  if (bytes.toString(`ascii`, 12, 16) !== `IHDR`)
    return null
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function jpegSize(bytes: Buffer) {
  if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8)
    return null
  let offset = 2
  const sof = new Set([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF])
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xFF)
      return null
    const marker = bytes[offset + 1] ?? 0
    if (marker === 0xD8 || marker === 0xD9) {
      offset += 2
      continue
    }
    if (offset + 4 > bytes.length)
      return null
    const size = bytes.readUInt16BE(offset + 2)
    if (size < 2)
      return null
    if (sof.has(marker))
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    offset += 2 + size
  }
  return null
}

function filenameFor(mime: string) {
  if (mime === `image/png`)
    return `image.png`
  if (mime === `image/gif`)
    return `image.gif`
  return `image.jpg`
}

function failureOf(error: unknown, imageIndex: number, partial: Pick<DraftImageResult, `src` | `kind` | `label`>): DraftImageResult {
  if (error instanceof ImagePrepareError) {
    return {
      ...partial,
      index: imageIndex,
      status: `failed`,
      error: {
        code: error.code,
        message: error.message,
        ...(error.ossStatus == null ? {} : { ossStatus: error.ossStatus }),
        ...(error.ossCode ? { ossCode: error.ossCode } : {}),
        ...(error.wxErrcode == null ? {} : { wxErrcode: error.wxErrcode }),
      },
    }
  }
  if (error instanceof SsrfError)
    return failureOf(imageErrorFromSsrf(error, imageIndex), imageIndex, partial)
  return {
    ...partial,
    index: imageIndex,
    status: `failed`,
    error: { code: `OSS_PROCESS`, message: IMAGE_MESSAGE.OSS_PROCESS },
  }
}

function abortedResult(imageIndex: number, partial: Pick<DraftImageResult, `src` | `kind` | `label`>): DraftImageResult {
  return {
    ...partial,
    index: imageIndex,
    status: `failed`,
    aborted: true,
    error: { code: `TIMEOUT`, message: IMAGE_MESSAGE.TIMEOUT },
  }
}

async function withSignal<T>(signal: AbortSignal, work: Promise<T>) {
  if (signal.aborted)
    throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT)
  return await new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT))
    signal.addEventListener(`abort`, onAbort, { once: true })
    work.then(
      (value) => {
        signal.removeEventListener(`abort`, onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener(`abort`, onAbort)
        reject(error)
      },
    )
  })
}

function linkSignal(parent: AbortSignal, timeoutMs: number) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onParent = () => controller.abort()
  if (parent.aborted)
    controller.abort()
  else
    parent.addEventListener(`abort`, onParent, { once: true })
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer)
      parent.removeEventListener(`abort`, onParent)
    },
    imageTimedOut() {
      return controller.signal.aborted && !parent.aborted
    },
  }
}

interface PrepareInput {
  settings: WechatDraftSettings
  ownerSlug: string
  source: ImageSource
  db: Db
  appid: string
  signal: AbortSignal
  gate: { stopped: boolean }
  upload: (bytes: Buffer, filename: string, mime: string, imageIndex: number, signal: AbortSignal) => Promise<string>
  uploadMaterial: (bytes: Buffer, filename: string, mime: string, imageIndex: number, signal: AbortSignal) => Promise<string>
  onUpdate?: (index: number, patch: { status: ImagePhase, sizeIn?: number, sizeOut?: number, error?: DraftImageResult[`error`] }) => void
}

export async function prepareContentImages(input: PrepareInput & { items: Array<{ src: string, index: number }> }) {
  const { items, settings } = input
  if (items.length > settings.maxImages)
    throw new ImagePrepareError(`TOO_MANY_IMAGES`, `一次最多推送 ${settings.maxImages} 张图`)
  const blocked = items.filter(item => blockedSrc(item.src))
  if (blocked.length)
    throw new ImagePrepareError(`LOCAL_IMAGE`, `有 ${blocked.length} 张图还没上传到图片空间，先等上传完成`)

  const results: DraftImageResult[] = []
  results.length = items.length
  let cursor = 0
  let stopError: unknown = null
  const runners = Math.min(settings.imageConcurrency, Math.max(items.length, 1))

  async function run() {
    while (cursor < items.length && !input.signal.aborted && !input.gate.stopped && !stopError) {
      const offset = cursor
      cursor += 1
      const item = items[offset]
      if (!item)
        return
      try {
        results[offset] = await prepareOne(item.src, item.index, input)
      }
      catch (error) {
        if (error instanceof WechatCallError && isJobLevelWechat(error.wxErrcode)) {
          input.gate.stopped = true
          stopError = error
          return
        }
        const url = parseHttp(imageRequestUrl(item.src))
        const kind = url ? imageKindOf(url, input.settings.imgOrigin) : `external`
        const label = url ? imageLabel(url, kind) : `图片`
        results[offset] = failureOf(error, item.index, { src: item.src, kind, label })
      }
    }
  }

  if (items.length)
    await Promise.all(Array.from({ length: runners }, () => run()))
  if (stopError)
    throw stopError
  for (let index = 0; index < items.length; index += 1) {
    if (results[index])
      continue
    const item = items[index]
    const src = item?.src ?? ``
    const imageIndex = item?.index ?? index + 1
    const url = parseHttp(imageRequestUrl(src))
    const kind = url ? imageKindOf(url, settings.imgOrigin) : `external`
    const label = url ? imageLabel(url, kind) : `图片`
    results[index] = abortedResult(imageIndex, { src, kind, label })
  }
  return results
}

async function prepareOne(src: string, imageIndex: number, input: PrepareInput): Promise<DraftImageResult> {
  const fetchUrl = imageRequestUrl(src)
  const url = parseHttp(fetchUrl)
  const kind = url ? imageKindOf(url, input.settings.imgOrigin) : `external`
  const label = url ? imageLabel(url, kind) : `图片`
  const partial = { src, kind, label }
  input.onUpdate?.(imageIndex, { status: `reading` })
  if (input.signal.aborted || input.gate.stopped)
    return abortedResult(imageIndex, partial)
  const linked = linkSignal(input.signal, input.settings.imageTimeoutMs)
  try {
    if (!url)
      throw new ImagePrepareError(`LOCAL_IMAGE`, `有 1 张图还没上传到图片空间，先等上传完成`, imageIndex)
    if (kind === `mmbiz`) {
      input.onUpdate?.(imageIndex, { status: `done` })
      return { index: imageIndex, ...partial, status: `done`, url: url.toString() }
    }
    if (kind === `external` && !input.settings.thirdPartyImages)
      throw new ImagePrepareError(`FETCH_BLOCKED`, IMAGE_MESSAGE.FETCH_BLOCKED, imageIndex)
    const prepared = kind === `space`
      ? await prepareOwn(url, imageIndex, linked.signal, input)
      : await prepareFetched(url.toString(), imageIndex, linked.signal, input)
    if (linked.imageTimedOut() || input.signal.aborted)
      return abortedResult(imageIndex, partial)
    input.onUpdate?.(imageIndex, { status: `done`, sizeIn: prepared.sizeIn, sizeOut: prepared.sizeOut })
    return {
      index: imageIndex,
      ...partial,
      status: `done`,
      url: prepared.url,
      sizeIn: prepared.sizeIn,
      sizeOut: prepared.sizeOut,
      ...(prepared.warning ? { warning: prepared.warning } : {}),
    }
  }
  catch (error) {
    if (error instanceof WechatCallError && isJobLevelWechat(error.wxErrcode))
      throw error
    if (input.signal.aborted && !linked.imageTimedOut())
      return abortedResult(imageIndex, partial)
    const timedOut = linked.imageTimedOut() || (error instanceof ImagePrepareError && error.code === `TIMEOUT`)
    const mapped = timedOut
      ? new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
      : error
    const failed = failureOf(mapped, imageIndex, partial)
    input.onUpdate?.(imageIndex, { status: `failed`, error: failed.error })
    return failed
  }
  finally {
    linked.dispose()
  }
}

function spaceMissingError(imageIndex: number | undefined, label: string | undefined, error?: ImagePrepareError) {
  return new ImagePrepareError(`SPACE_NOT_FOUND`, spaceMissingMessage({
    ...(imageIndex == null ? {} : { index: imageIndex }),
    ...(label ? { label } : {}),
  }), imageIndex, {
    ...(error?.ossStatus == null ? {} : { ossStatus: error.ossStatus }),
    ...(error?.ossCode ? { ossCode: error.ossCode } : {}),
  })
}

async function prepareOwn(url: URL, imageIndex: number, signal: AbortSignal, input: PrepareInput) {
  const key = objectKey(url, input.ownerSlug)
  const label = imageLabel(url, `space`)
  let original: ObjectBytes | null
  try {
    original = await withSignal(signal, input.source.readOriginal(key, input.settings.imageTimeoutMs))
  }
  catch (error) {
    if (error instanceof ImagePrepareError && error.code === `SPACE_NOT_FOUND`)
      throw spaceMissingError(imageIndex, label, error)
    throw error
  }
  if (!original)
    throw spaceMissingError(imageIndex, label)
  try {
    return await publishOwned(key, original.bytes, imageIndex, signal, input)
  }
  catch (error) {
    if (error instanceof ImagePrepareError && error.code === `SPACE_NOT_FOUND`)
      throw spaceMissingError(imageIndex, label, error)
    throw error
  }
}

async function publishOwned(key: string, original: Buffer, imageIndex: number, signal: AbortSignal, input: PrepareInput) {
  const gif = key.toLowerCase().endsWith(`.gif`) || sniffImage(original) === `gif`
  if (gif && input.settings.gifMode === `material`) {
    if (original.length > MATERIAL_MAX)
      throw new ImagePrepareError(`BAD_FORMAT`, IMAGE_MESSAGE.BAD_FORMAT, imageIndex)
    input.onUpdate?.(imageIndex, { status: `uploading`, sizeIn: original.length })
    if (signal.aborted || input.gate.stopped)
      throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
    const remote = await input.uploadMaterial(original, `image.gif`, `image/gif`, imageIndex, signal)
    return { url: remote, sizeIn: original.length, sizeOut: original.length }
  }
  const edge = imageLongEdge(original)
  const tooWide = edge != null && edge > input.settings.maxEdge
  const kind = sniffImage(original)
  if (!gif && !tooWide && original.length <= CONTENT_MAX && (kind === `png` || kind === `jpeg`)) {
    const mime = kind === `png` ? `image/png` : `image/jpeg`
    const remote = await publishBytes(input, original, mime, imageIndex, signal)
    return { url: remote, sizeIn: original.length, sizeOut: original.length }
  }
  input.onUpdate?.(imageIndex, { status: `compressing`, sizeIn: original.length })
  const fitted = await fitStored(input.source, key, CONTENT_MAX, gif || tooWide, signal, input.settings.imageTimeoutMs)
  const remote = await publishBytes(input, fitted.bytes, fitted.mime, imageIndex, signal)
  return {
    url: remote,
    sizeIn: original.length,
    sizeOut: fitted.bytes.length,
    ...(gif ? { warning: `第 ${imageIndex} 张动图会变成静图` } : {}),
  }
}

async function prepareFetched(rawUrl: string, imageIndex: number, signal: AbortSignal, input: PrepareInput) {
  let fetched: Awaited<ReturnType<typeof fetchPublicImage>>
  try {
    fetched = await fetchPublicImage(rawUrl, { signal, timeoutMs: input.settings.imageTimeoutMs })
  }
  catch (error) {
    if (signal.aborted)
      throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
    if (error instanceof SsrfError)
      throw imageErrorFromSsrf(error, imageIndex)
    throw error
  }
  const gif = fetched.kind === `gif`
  if (gif && input.settings.gifMode === `material`) {
    if (fetched.bytes.length > MATERIAL_MAX)
      throw new ImagePrepareError(`BAD_FORMAT`, IMAGE_MESSAGE.BAD_FORMAT, imageIndex)
    input.onUpdate?.(imageIndex, { status: `uploading`, sizeIn: fetched.bytes.length })
    if (signal.aborted || input.gate.stopped)
      throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
    const remote = await input.uploadMaterial(fetched.bytes, `image.gif`, `image/gif`, imageIndex, signal)
    return { url: remote, sizeIn: fetched.bytes.length, sizeOut: fetched.bytes.length }
  }
  const edge = imageLongEdge(fetched.bytes)
  const tooWide = edge != null && edge > input.settings.maxEdge
  const direct = !gif && !tooWide && (fetched.kind === `jpeg` || fetched.kind === `png`) && fetched.bytes.length <= CONTENT_MAX
  if (direct) {
    const mime = fetched.kind === `png` ? `image/png` : `image/jpeg`
    const remote = await publishBytes(input, fetched.bytes, mime, imageIndex, signal)
    return { url: remote, sizeIn: fetched.bytes.length, sizeOut: fetched.bytes.length }
  }
  const ext = fetched.kind === `png` ? `png` : fetched.kind === `gif` ? `gif` : fetched.kind === `webp` ? `webp` : `jpg`
  const tempKey = `tmp/wxdraft/${randomBytes(16).toString(`hex`)}.${ext}`
  input.onUpdate?.(imageIndex, { status: `compressing`, sizeIn: fetched.bytes.length })
  try {
    await withSignal(signal, input.source.putTemp(tempKey, fetched.bytes, fetched.mime))
    const fitted = await fitStored(input.source, tempKey, CONTENT_MAX, true, signal, input.settings.imageTimeoutMs)
    const remote = await publishBytes(input, fitted.bytes, fitted.mime, imageIndex, signal)
    return {
      url: remote,
      sizeIn: fetched.bytes.length,
      sizeOut: fitted.bytes.length,
      ...(gif ? { warning: `第 ${imageIndex} 张动图会变成静图` } : {}),
    }
  }
  finally {
    await input.source.deleteTemp(tempKey).catch(() => {})
  }
}

async function fitStored(source: ImageSource, key: string, maxBytes: number, forceProcess: boolean, signal: AbortSignal, timeoutMs: number) {
  if (!forceProcess) {
    const original = await withSignal(signal, source.readOriginal(key, timeoutMs))
    const kind = original ? sniffImage(original.bytes) : null
    if (original && original.bytes.length <= maxBytes && (kind === `png` || kind === `jpeg`))
      return { bytes: original.bytes, mime: kind === `png` ? `image/png` : `image/jpeg` }
  }
  for (const process of JPG_STEPS) {
    const bytes = await withSignal(signal, source.readProcessed(key, process, timeoutMs))
    if (bytes.length > 0 && bytes.length <= maxBytes)
      return { bytes, mime: `image/jpeg` }
  }
  throw new ImagePrepareError(`TOO_LARGE`, IMAGE_MESSAGE.TOO_LARGE)
}

async function publishBytes(input: PrepareInput, bytes: Buffer, mime: string, imageIndex: number, signal: AbortSignal) {
  input.onUpdate?.(imageIndex, { status: `uploading`, sizeOut: bytes.length })
  if (signal.aborted || input.gate.stopped)
    throw new ImagePrepareError(`TIMEOUT`, IMAGE_MESSAGE.TIMEOUT, imageIndex)
  const digest = sha256(bytes)
  const cached = await readImageCache(input.db, input.appid, digest)
  if (cached?.url)
    return cached.url
  const url = await input.upload(bytes, filenameFor(mime), mime, imageIndex, signal)
  if (input.db)
    await writeImageCache(input.db, { appid: input.appid, digest, url })
  return url
}

export async function prepareCoverBytes(input: {
  src?: string
  upload?: { bytes: Buffer, mime: string }
  settings: WechatDraftSettings
  ownerSlug: string
  source: ImageSource
  signal?: AbortSignal
}) {
  const signal = input.signal ?? new AbortController().signal
  if (input.upload) {
    const uploadMax = Math.floor(1.5 * 1024 * 1024)
    if (input.upload.bytes.length > uploadMax)
      throw new ImagePrepareError(`BAD_COVER`, `封面需要是 JPG 或 PNG，且不超过 1.5MB`)
    const kind = sniffImage(input.upload.bytes)
    if (kind !== `jpeg` && kind !== `png`)
      throw new ImagePrepareError(`BAD_COVER`, `封面需要是 JPG 或 PNG，且不超过 1.5MB`)
    return input.upload
  }
  const src = imageRequestUrl(input.src ?? ``)
  const url = parseHttp(src)
  if (!url)
    throw new ImagePrepareError(`BAD_COVER`, `请选择一张封面`)
  if (!isOwnImage(url, input.settings.imgOrigin)) {
    if (!isMmbiz(url) && !input.settings.thirdPartyImages)
      throw new ImagePrepareError(`FETCH_BLOCKED`, IMAGE_MESSAGE.FETCH_BLOCKED)
    let fetched: Awaited<ReturnType<typeof fetchPublicImage>>
    try {
      fetched = await fetchPublicImage(src, { signal, timeoutMs: input.settings.imageTimeoutMs })
    }
    catch (error) {
      if (error instanceof ImagePrepareError)
        throw error
      if (error instanceof SsrfError)
        throw imageErrorFromSsrf(error)
      throw new ImagePrepareError(`FETCH_FAILED`, IMAGE_MESSAGE.FETCH_FAILED)
    }
    if ((fetched.kind === `jpeg` || fetched.kind === `png`) && fetched.bytes.length <= COVER_MAX)
      return { bytes: fetched.bytes, mime: fetched.kind === `png` ? `image/png` : `image/jpeg` }
    return await compressExternal(input.source, fetched.bytes, fetched.mime, fetched.kind === `gif`, signal, input.settings.imageTimeoutMs)
  }
  const key = objectKey(url, input.ownerSlug)
  const label = imageLabel(url, `space`)
  let original: ObjectBytes | null
  try {
    original = await withSignal(signal, input.source.readOriginal(key, input.settings.imageTimeoutMs))
  }
  catch (error) {
    if (error instanceof ImagePrepareError && error.code === `SPACE_NOT_FOUND`)
      throw spaceMissingError(undefined, label, error)
    throw error
  }
  if (!original)
    throw spaceMissingError(undefined, label)
  const gif = key.toLowerCase().endsWith(`.gif`)
  const fitted = await fitStored(input.source, key, COVER_MAX, gif, signal, input.settings.imageTimeoutMs)
  return { bytes: fitted.bytes, mime: fitted.mime }
}

async function compressExternal(source: ImageSource, bytes: Buffer, mime: string, gif: boolean, signal: AbortSignal, timeoutMs: number) {
  const tempKey = `tmp/wxdraft/${randomBytes(16).toString(`hex`)}.jpg`
  try {
    await withSignal(signal, source.putTemp(tempKey, bytes, mime))
    const fitted = await fitStored(source, tempKey, COVER_MAX, true, signal, timeoutMs)
    return {
      bytes: fitted.bytes,
      mime: fitted.mime,
      ...(gif ? {} : {}),
    }
  }
  finally {
    await source.deleteTemp(tempKey).catch(() => {})
  }
}
