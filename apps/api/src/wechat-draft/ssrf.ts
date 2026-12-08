import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'

export class SsrfError extends Error {
  constructor(readonly reason: string, readonly httpStatus?: number) {
    super(`外部图片被拒绝`)
    this.name = `SsrfError`
  }
}

const MAX_BYTES = 10 * 1024 * 1024
const MAX_REDIRECTS = 3
const PNG_SIGNATURE = Buffer.from(`89504e470d0a1a0a`, `hex`)

export interface GuardedResponse {
  status: number
  headers: Record<string, string>
  body: Buffer
}

export interface GuardedRequest {
  url: URL
  ip: string
  headers: Record<string, string>
  signal?: AbortSignal
}

export interface GuardedFetchDeps {
  lookup: (hostname: string) => Promise<string[]>
  request: (target: GuardedRequest) => Promise<GuardedResponse>
  timeoutMs: number
  rejection: (address: string) => string | null
  allowUnsafePort: boolean
  signal?: AbortSignal
}

export interface FetchedImage {
  bytes: Buffer
  mime: string
  kind: `jpeg` | `png` | `gif` | `webp`
}

function ipv4ToInt(ip: string) {
  const parts = ip.split(`.`)
  if (parts.length !== 4)
    return null
  let value = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part))
      return null
    const octet = Number(part)
    if (octet > 255)
      return null
    value = (value * 256) + octet
  }
  return value >>> 0
}

function inCidr(ip: number, base: string, bits: number) {
  const start = ipv4ToInt(base)
  if (start == null)
    return false
  const mask = bits === 0 ? 0 : (0xFFFFFFFF << (32 - bits)) >>> 0
  return (ip & mask) === (start & mask)
}

/**
 * 本机开发时，Clash、Surge 这类代理的「假 IP」模式会把所有域名解析到 198.18.0.0/15。
 * 默认仍然拦；只有非生产环境并且显式设了 WECHAT_DRAFT_ALLOW_FAKE_IP=true 才放行这一段，
 * 其他保留地址、内网、回环、元数据地址一概不受影响。
 */
function allowFakeIpForLocalDev() {
  return process.env.ALLOW_FAKE_IP_DNS === `true`
    || (process.env.NODE_ENV !== `production` && process.env.WECHAT_DRAFT_ALLOW_FAKE_IP === `true`)
}

export function ipv4Rejection(ip: string) {
  if (ip === `100.100.100.200`)
    return `metadata`
  const value = ipv4ToInt(ip)
  if (value == null)
    return `reserved`
  const checks: Array<[string, number, string]> = [
    [`0.0.0.0`, 8, `reserved`],
    [`10.0.0.0`, 8, `private`],
    [`100.64.0.0`, 10, `cgnat`],
    [`127.0.0.0`, 8, `loopback`],
    [`169.254.0.0`, 16, `link-local`],
    [`172.16.0.0`, 12, `private`],
    [`192.0.0.0`, 24, `reserved`],
    [`192.0.2.0`, 24, `reserved`],
    [`192.168.0.0`, 16, `private`],
    [`198.51.100.0`, 24, `reserved`],
    [`203.0.113.0`, 24, `reserved`],
    [`224.0.0.0`, 4, `multicast`],
    [`240.0.0.0`, 4, `reserved`],
  ]
  for (const [base, bits, reason] of checks) {
    if (inCidr(value, base, bits))
      return reason
  }
  if (inCidr(value, `198.18.0.0`, 15))
    return allowFakeIpForLocalDev() ? null : `reserved`
  return null
}

function ipv6Bytes(address: string) {
  let text = address.toLowerCase()
  if (text.startsWith(`[`) && text.endsWith(`]`))
    text = text.slice(1, -1)
  const dotted = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/)
  if (dotted) {
    const v4 = ipv4ToInt(dotted[2] ?? ``)
    if (v4 == null)
      return null
    text = `${dotted[1]}${(v4 >>> 16).toString(16)}:${(v4 & 0xFFFF).toString(16)}`
  }
  const halves = text.split(`::`)
  if (halves.length > 2)
    return null
  const left = halves[0] ? halves[0].split(`:`) : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(`:`) : []
  if (halves.length === 1 && left.length !== 8)
    return null
  const missing = 8 - left.length - right.length
  if (missing < 0)
    return null
  const groups = [...left, ...Array.from({ length: missing }, () => `0`), ...right]
  if (groups.length !== 8)
    return null
  const bytes = new Uint8Array(16)
  for (let index = 0; index < 8; index += 1) {
    const group = groups[index] ?? ``
    if (!/^[0-9a-f]{1,4}$/.test(group))
      return null
    const value = Number.parseInt(group, 16)
    bytes[index * 2] = value >> 8
    bytes[index * 2 + 1] = value & 255
  }
  return bytes
}

function bytesToIpv4(bytes: Uint8Array, offset: number) {
  return `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`
}

export function rejectionReason(address: string) {
  const ipVersion = isIP(address)
  if (ipVersion === 4)
    return ipv4Rejection(address)
  if (ipVersion !== 6 && !address.includes(`:`))
    return `reserved`
  const bytes = ipv6Bytes(address)
  if (!bytes)
    return `reserved`
  const mapped = bytes[10] === 0xFF && bytes[11] === 0xFF && bytes.slice(0, 10).every(item => item === 0)
  if (mapped)
    return ipv4Rejection(bytesToIpv4(bytes, 12)) ?? `mapped`
  const v4Compatible = bytes.slice(0, 12).every(item => item === 0)
  const loopback = bytes[15] === 1 && bytes.slice(0, 15).every(item => item === 0)
  if (loopback)
    return `loopback`
  if (v4Compatible && !bytes.every(item => item === 0))
    return ipv4Rejection(bytesToIpv4(bytes, 12)) ?? `mapped`
  if (bytes.every(item => item === 0))
    return `reserved`
  if ((bytes[0] & 0xFE) === 0xFC)
    return `ula`
  if (bytes[0] === 0xFE && (bytes[1] & 0xC0) === 0x80)
    return `link-local`
  // IPv6 ranges reserved for IPv4 translation, tunneling, or local networks.
  if (bytes[0] === 0 && bytes[1] === 0x64 && bytes[2] === 0xFF && bytes[3] === 0x9B) {
    if (bytes.slice(4, 12).every(byte => byte === 0) || (bytes[4] === 0 && bytes[5] === 1))
      return `reserved`
  }
  if (bytes[0] === 0x20 && (bytes[1] === 2 || (bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)))
    return `reserved`
  if (bytes[0] === 0xFE && (bytes[1] & 0xC0) === 0xC0)
    return `reserved`
  if (bytes[0] === 0xFF)
    return `multicast`
  return null
}

export function sniffImage(bytes: Buffer): FetchedImage[`kind`] | null {
  if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF)
    return `jpeg`
  if (bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE))
    return `png`
  if (bytes.length >= 6) {
    const head = bytes.toString(`ascii`, 0, 6)
    if (head === `GIF87a` || head === `GIF89a`)
      return `gif`
  }
  if (bytes.length >= 12 && bytes.toString(`ascii`, 0, 4) === `RIFF` && bytes.toString(`ascii`, 8, 12) === `WEBP`)
    return `webp`
  return null
}

function allowedPort(url: URL, allowUnsafePort: boolean) {
  if (url.protocol !== `http:` && url.protocol !== `https:`)
    return false
  if (allowUnsafePort)
    return true
  if (url.protocol === `http:`)
    return url.port === `` || url.port === `80`
  return url.port === `` || url.port === `443`
}

function requestHostname(url: URL) {
  return url.hostname.startsWith(`[`) ? url.hostname.slice(1, -1) : url.hostname
}

async function resolveHost(hostname: string, deps: GuardedFetchDeps) {
  const reject = deps.rejection
  if (isIP(hostname)) {
    const reason = reject(hostname)
    if (reason)
      throw new SsrfError(reason)
    return hostname
  }
  let addresses: string[]
  try {
    addresses = await deps.lookup(hostname)
  }
  catch {
    throw new SsrfError(`dns`)
  }
  if (!addresses.length)
    throw new SsrfError(`dns`)
  for (const address of addresses) {
    const reason = reject(address)
    if (reason)
      throw new SsrfError(reason)
  }
  return addresses[0] ?? ``
}

function headerMap(headers: http.IncomingHttpHeaders) {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === `string`)
      result[key.toLowerCase()] = value
    else if (Array.isArray(value))
      result[key.toLowerCase()] = value.join(`, `)
  }
  return result
}

function requestPinned(target: GuardedRequest): Promise<GuardedResponse> {
  const lib = target.url.protocol === `https:` ? https : http
  const hostname = requestHostname(target.url)
  const family = isIP(target.ip) === 6 ? 6 : 4
  return new Promise((resolve, reject) => {
    let settled = false
    const fail = (error: Error) => {
      if (settled)
        return
      settled = true
      reject(error)
    }
    const succeed = (value: GuardedResponse) => {
      if (settled)
        return
      settled = true
      resolve(value)
    }
    const req = lib.request({
      protocol: target.url.protocol,
      hostname,
      port: target.url.port || (target.url.protocol === `https:` ? 443 : 80),
      path: `${target.url.pathname}${target.url.search}`,
      method: `GET`,
      headers: target.headers,
      servername: isIP(hostname) ? undefined : hostname,
      family,
      autoSelectFamily: false,
      signal: target.signal,
      lookup: (_hostname, options, callback) => {
        const all = typeof options === `object` && !!options && `all` in options && (options as { all?: boolean }).all === true
        const done = callback as (error: NodeJS.ErrnoException | null, address: unknown, family?: number) => void
        if (all)
          done(null, [{ address: target.ip, family }])
        else
          done(null, target.ip, family)
      },
    } as http.RequestOptions, (response) => {
      const chunks: Buffer[] = []
      let size = 0
      response.on(`data`, (chunk: Buffer) => {
        if (settled)
          return
        size += chunk.length
        if (size > MAX_BYTES) {
          response.destroy()
          req.destroy()
          fail(new SsrfError(`size`))
          return
        }
        chunks.push(chunk)
      })
      response.on(`end`, () => {
        succeed({
          status: response.statusCode ?? 0,
          headers: headerMap(response.headers),
          body: Buffer.concat(chunks),
        })
      })
      response.on(`error`, () => fail(new SsrfError(`network`)))
    })
    const abort = () => {
      req.destroy()
      fail(new SsrfError(`timeout`))
    }
    req.on(`error`, () => fail(new SsrfError(target.signal?.aborted ? `timeout` : `network`)))
    if (target.signal) {
      if (target.signal.aborted)
        abort()
      else
        target.signal.addEventListener(`abort`, abort, { once: true })
    }
    if (!settled)
      req.end()
  })
}

async function defaultLookup(hostname: string) {
  const records = await lookup(hostname, { all: true })
  return records.map(record => record.address)
}

let testOverrides: Partial<GuardedFetchDeps> | null = null

export function setDraftFetchOverridesForTests(overrides: Partial<GuardedFetchDeps> | null) {
  testOverrides = overrides
}

function fetchDeps(overrides?: Partial<GuardedFetchDeps>): GuardedFetchDeps {
  const test = testOverrides
  return {
    lookup: overrides?.lookup ?? test?.lookup ?? defaultLookup,
    request: overrides?.request ?? test?.request ?? requestPinned,
    timeoutMs: overrides?.timeoutMs ?? test?.timeoutMs ?? 10_000,
    rejection: overrides?.rejection ?? test?.rejection ?? rejectionReason,
    allowUnsafePort: overrides?.allowUnsafePort ?? test?.allowUnsafePort ?? false,
    signal: overrides?.signal ?? test?.signal,
  }
}

export async function fetchPublicImage(rawUrl: string, overrides?: Partial<GuardedFetchDeps>): Promise<FetchedImage> {
  const deps = fetchDeps(overrides)
  const started = Date.now()
  let current = rawUrl
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const remaining = deps.timeoutMs - (Date.now() - started)
    if (remaining <= 0)
      throw new SsrfError(`timeout`)
    let url: URL
    try {
      url = new URL(current)
    }
    catch {
      throw new SsrfError(`protocol`)
    }
    if (url.username || url.password)
      throw new SsrfError(`auth`)
    if (!allowedPort(url, deps.allowUnsafePort))
      throw new SsrfError(`protocol`)
    const ip = await resolveHost(requestHostname(url), deps)
    const controller = new AbortController()
    const onParentAbort = () => controller.abort()
    if (deps.signal) {
      if (deps.signal.aborted)
        controller.abort()
      else
        deps.signal.addEventListener(`abort`, onParentAbort, { once: true })
    }
    let response: GuardedResponse
    try {
      response = await new Promise<GuardedResponse>((resolve, reject) => {
        let settled = false
        let timer: ReturnType<typeof setTimeout>
        const finish = (fn: () => void) => {
          if (settled)
            return
          settled = true
          clearTimeout(timer)
          fn()
        }
        timer = setTimeout(() => {
          controller.abort()
          finish(() => reject(new SsrfError(`timeout`)))
        }, remaining)
        deps.request({
          url,
          ip,
          headers: {
            'User-Agent': `MobiDraftFetcher/1`,
            'Accept': `image/*`,
          },
          signal: controller.signal,
        }).then(
          value => finish(() => resolve(value)),
          (error: unknown) => finish(() => reject(error instanceof SsrfError ? error : new SsrfError(controller.signal.aborted ? `timeout` : `network`))),
        )
      })
    }
    catch (error) {
      if (error instanceof SsrfError)
        throw error
      throw new SsrfError(`network`)
    }
    finally {
      deps.signal?.removeEventListener(`abort`, onParentAbort)
    }
    if (response.body.length > MAX_BYTES)
      throw new SsrfError(`size`)
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location
      if (!location || redirect === MAX_REDIRECTS)
        throw new SsrfError(`redirect`)
      try {
        current = new URL(location, url).toString()
      }
      catch {
        throw new SsrfError(`redirect`)
      }
      continue
    }
    if (response.status < 200 || response.status >= 300)
      throw new SsrfError(`status`, response.status)
    const mime = (response.headers[`content-type`] ?? ``).split(`;`)[0]?.trim().toLowerCase() ?? ``
    if (!mime.startsWith(`image/`))
      throw new SsrfError(`type`)
    const kind = sniffImage(response.body)
    if (!kind)
      throw new SsrfError(`magic`)
    return { bytes: response.body, mime, kind }
  }
  throw new SsrfError(`redirect`)
}
