import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import { codePointLength } from '../src/wechat-draft/html'
import { sniffImage } from '../src/wechat-draft/ssrf'

export interface WechatMockCall {
  filename: string
  bytes: number
  type: string
  body: Buffer
}

export interface WechatMock {
  origin: string
  calls: {
    token: unknown[]
    uploadimg: WechatMockCall[]
    material: WechatMockCall[]
    draft: unknown[]
    count: unknown[]
  }
  counts: { token: number, uploadimg: number, material: number, draft: number, count: number }
  nextToken: Array<Record<string, unknown>>
  nextUpload: Array<Record<string, unknown>>
  nextMaterial: Array<Record<string, unknown>>
  nextDraft: Array<Record<string, unknown>>
  nextCount: Array<Record<string, unknown>>
  hold: () => void
  release: () => void
  delay: (path: string, ms: number) => void
  hang: (path: string) => void
  releasePath: (path: string) => void
  reset: () => void
  close: () => Promise<void>
}

function multipartFile(body: Buffer, contentType: string) {
  const matched = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType)
  if (!matched)
    return { filename: ``, bytes: body.length, type: ``, body }
  const boundary = `--${(matched[1] || matched[2] || ``).trim()}`
  const raw = body.toString(`latin1`)
  const parts = raw.split(boundary).slice(1)
  for (const part of parts) {
    const cleaned = part.replace(/^\r\n/, ``)
    const splitAt = cleaned.indexOf(`\r\n\r\n`)
    if (splitAt < 0)
      continue
    const header = cleaned.slice(0, splitAt)
    if (!/name="media"/.test(header))
      continue
    let data = cleaned.slice(splitAt + 4)
    if (data.endsWith(`\r\n`))
      data = data.slice(0, -2)
    const filename = /filename="([^"]*)"/.exec(header)?.[1] ?? ``
    const type = /Content-Type:\s*([^\r\n]+)/i.exec(header)?.[1]?.trim() ?? ``
    const file = Buffer.from(data, `latin1`)
    return { filename, bytes: file.length, type, body: file }
  }
  return { filename: ``, bytes: 0, type: ``, body: Buffer.alloc(0) }
}

function fileKind(bytes: Buffer) {
  if (bytes.length >= 2 && bytes.toString(`ascii`, 0, 2) === `BM`)
    return `bmp`
  return sniffImage(bytes)
}

function bucket(pathname: string) {
  if (pathname.endsWith(`/stable_token`))
    return `token` as const
  if (pathname.endsWith(`/uploadimg`))
    return `uploadimg` as const
  if (pathname.endsWith(`/add_material`))
    return `material` as const
  if (pathname.endsWith(`/draft/count`))
    return `count` as const
  if (pathname.endsWith(`/draft/add`))
    return `draft` as const
  return null
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const chunk of request)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

export async function startWechatMock(): Promise<WechatMock> {
  let server!: ReturnType<typeof createServer>
  let gate: Promise<void> = Promise.resolve()
  let openGate = () => {}
  const delays = new Map<string, number>()
  const hung = new Map<string, Array<() => void>>()
  const state: WechatMock = {
    origin: ``,
    calls: { token: [], uploadimg: [], material: [], draft: [], count: [] },
    counts: { token: 0, uploadimg: 0, material: 0, draft: 0, count: 0 },
    nextToken: [],
    nextUpload: [],
    nextMaterial: [],
    nextDraft: [],
    nextCount: [],
    hold() {
      gate = new Promise((resolve) => {
        openGate = resolve
      })
    },
    release() {
      openGate()
      gate = Promise.resolve()
    },
    delay(path, ms) {
      delays.set(path, ms)
    },
    hang(path) {
      if (!hung.has(path))
        hung.set(path, [])
    },
    releasePath(path) {
      const waiters = hung.get(path) ?? []
      hung.delete(path)
      for (const release of waiters)
        release()
    },
    reset() {
      state.calls.token.length = 0
      state.calls.uploadimg.length = 0
      state.calls.material.length = 0
      state.calls.draft.length = 0
      state.calls.count.length = 0
      state.counts.token = 0
      state.counts.uploadimg = 0
      state.counts.material = 0
      state.counts.draft = 0
      state.counts.count = 0
      state.nextToken.length = 0
      state.nextUpload.length = 0
      state.nextMaterial.length = 0
      state.nextDraft.length = 0
      state.nextCount.length = 0
      delays.clear()
      for (const path of [...hung.keys()])
        state.releasePath(path)
      state.release()
    },
    close() {
      state.release()
      for (const path of [...hung.keys()])
        state.releasePath(path)
      return new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve())
      })
    },
  }

  async function send(response: ServerResponse, body: Record<string, unknown>) {
    const json = JSON.stringify(body)
    response.writeHead(200, { 'content-type': `application/json` })
    response.end(json)
  }

  function rejectFile(kind: string | null, size: number, limit: number, allowed: string[]) {
    if (!kind || !allowed.includes(kind))
      return { errcode: 40005, errmsg: `invalid file type` }
    if (size >= limit)
      return { errcode: 40009, errmsg: `invalid image size` }
    return null
  }

  server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? `/`, `http://127.0.0.1`)
      const path = bucket(url.pathname)
      const body = await readBody(request)
      await gate
      if (path) {
        state.counts[path] += 1
        const delayMs = delays.get(path) ?? 0
        if (delayMs > 0)
          await new Promise(resolve => setTimeout(resolve, delayMs))
        if (hung.has(path)) {
          await new Promise<void>((resolve) => {
            hung.get(path)?.push(resolve)
          })
        }
      }
      if (path === `token`) {
        const parsed = JSON.parse(body.toString(`utf8`)) as Record<string, unknown>
        state.calls.token.push(parsed)
        if (parsed.force_refresh === true) {
          await send(response, { errcode: 40001, errmsg: `force_refresh refused` })
          return
        }
        const next = state.nextToken.shift() ?? { access_token: `wx_test_token_value`, expires_in: 7200 }
        await send(response, next)
        return
      }
      if (path === `uploadimg`) {
        const file = multipartFile(body, String(request.headers[`content-type`] ?? ``))
        state.calls.uploadimg.push(file)
        const next = state.nextUpload.shift()
        if (next) {
          await send(response, next)
          return
        }
        const invalid = rejectFile(fileKind(file.body), file.bytes, 1_000_000, [`jpeg`, `png`])
        await send(response, invalid ?? {
          url: `http://mmbiz.qpic.cn/mmbiz_jpg/test${state.calls.uploadimg.length}/0`,
          errcode: 0,
          errmsg: `ok`,
        })
        return
      }
      if (path === `material`) {
        const file = multipartFile(body, String(request.headers[`content-type`] ?? ``))
        state.calls.material.push(file)
        const next = state.nextMaterial.shift()
        if (next) {
          await send(response, next)
          return
        }
        if (url.searchParams.get(`type`) !== `image`) {
          await send(response, { errcode: 40005, errmsg: `invalid file type` })
          return
        }
        const invalid = rejectFile(fileKind(file.body), file.bytes, 10 * 1024 * 1024, [`jpeg`, `png`, `gif`, `bmp`])
        await send(response, invalid ?? {
          media_id: `cover-media-${state.calls.material.length}`,
          url: `http://mmbiz.qpic.cn/cover${state.calls.material.length}`,
        })
        return
      }
      if (path === `count`) {
        const parsed = body.length ? JSON.parse(body.toString(`utf8`)) as Record<string, unknown> : {}
        state.calls.count.push(parsed)
        const next = state.nextCount.shift() ?? { total_count: 0 }
        await send(response, next)
        return
      }
      if (path === `draft`) {
        const parsed = JSON.parse(body.toString(`utf8`)) as { articles?: Array<Record<string, unknown>> }
        state.calls.draft.push(parsed)
        const next = state.nextDraft.shift()
        if (next) {
          await send(response, next)
          return
        }
        const article = parsed.articles?.[0]
        const title = typeof article?.title === `string` ? article.title : ``
        const author = typeof article?.author === `string` ? article.author : ``
        const digest = typeof article?.digest === `string` ? article.digest : ``
        const content = typeof article?.content === `string` ? article.content : ``
        const thumb = typeof article?.thumb_media_id === `string` ? article.thumb_media_id : ``
        if (!title || codePointLength(title) > 32) {
          await send(response, { errcode: 45003, errmsg: `title too long` })
          return
        }
        if (codePointLength(author) > 16 || codePointLength(digest) > 120) {
          await send(response, { errcode: 45004, errmsg: `digest too long` })
          return
        }
        if (!content || (article?.article_type === `news` && !thumb)) {
          await send(response, { errcode: 40007, errmsg: `invalid media_id` })
          return
        }
        await send(response, { media_id: `draft-media-id` })
        return
      }
      await send(response, { errcode: -1, errmsg: `unknown` })
    }
    catch {
      if (!response.headersSent)
        response.writeHead(500)
      response.end()
    }
  })

  await new Promise<void>((resolve) => {
    server.listen(0, `127.0.0.1`, () => resolve())
  })
  const address = server.address() as AddressInfo
  state.origin = `http://127.0.0.1:${address.port}`
  return state
}
