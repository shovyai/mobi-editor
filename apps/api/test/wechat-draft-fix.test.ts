import type { FastifyInstance } from 'fastify'
import type { Socket } from 'node:net'
import type { MutableObjectStorage } from '../src/storage'
import { randomBytes } from 'node:crypto'
import http, { createServer } from 'node:http'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { resetCheckSlotsForTests, setCheckLimitForTests } from '../src/wechat-draft/check-limit'
import { imageKindOf, imageLongEdge, readStoredOriginal, useTestImageProcessor } from '../src/wechat-draft/images'
import { inspectDraftJob, resetDraftRuntime } from '../src/wechat-draft/jobs'
import { fetchPublicImage, rejectionReason, setDraftFetchOverridesForTests } from '../src/wechat-draft/ssrf'
import { clearTokenCache } from '../src/wechat-draft/token-cache'
import { browserHeaders, sessionCookie } from './env'
import { makeGif, makePng, tallPngHeader } from './fixtures/wechat-draft/generate'
import { createTestApp } from './helpers'
import { installFixtureProcessor, recordedProcesses } from './wechat-draft-processor'
import { startWechatMock } from './wechat-mock'

const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xD9])
const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])
const SECRET = `test_secret_not_real`
const APPID = [`wx`, `01234567`, `89abcdef`].join(``)
const hits: string[] = []
let hangPaths = new Set<string>()

const imageServer = createServer((request, response) => {
  const url = request.url ?? `/`
  hits.push(url)
  const path = url.split(`?`)[0] ?? url
  if (hangPaths.has(path) || path === `/slow`)
    return
  if (path === `/missing`) {
    response.writeHead(404, { 'content-type': `text/plain` })
    response.end(`no`)
    return
  }
  if (path === `/cover.webp` || path === `/body.webp`) {
    const webp = Buffer.concat([
      Buffer.from(`RIFF`),
      Buffer.from([24, 0, 0, 0]),
      Buffer.from(`WEBP`),
      Buffer.alloc(12),
    ])
    response.writeHead(200, { 'content-type': `image/webp`, 'content-length': String(webp.length) })
    response.end(webp)
    return
  }
  if (path === `/big`) {
    const big = Buffer.alloc(11 * 1024 * 1024)
    big.set(png.subarray(0, 8))
    response.writeHead(200, { 'content-type': `image/png` })
    response.end(big)
    return
  }
  response.writeHead(200, { 'content-type': `image/png`, 'content-length': String(png.length) })
  response.end(png)
})

await new Promise<void>(resolve => imageServer.listen(0, `127.0.0.1`, () => resolve()))
const imagePort = (imageServer.address() as { port: number }).port

const envKeys = [
  `WECHAT_DRAFT_ENABLED`,
  `WECHAT_API_ORIGIN`,
  `WECHAT_DRAFT_EGRESS_IP`,
  `WECHAT_DRAFT_PER_OWNER_HOUR`,
  `WECHAT_DRAFT_PER_OWNER_DAY`,
  `WECHAT_DRAFT_PER_APPID_DAY`,
  `WECHAT_DRAFT_CONCURRENCY`,
  `WECHAT_DRAFT_THIRD_PARTY_IMAGES`,
  `WECHAT_DRAFT_JOB_TIMEOUT_MS`,
  `WECHAT_DRAFT_IMAGE_TIMEOUT_MS`,
  `WECHAT_DRAFT_IMAGE_CONCURRENCY`,
  `WECHAT_DRAFT_MAX_EDGE`,
  `WECHAT_DRAFT_GIF_MODE`,
  `WECHAT_DRAFT_HTML_FIXES`,
  `SESSION_SECRET`,
  `IMG_ORIGIN`,
  `OSS_MOCK`,
]
const savedEnv = new Map(envKeys.map(key => [key, process.env[key]]))

function applyEnv(origin: string, overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    WECHAT_DRAFT_ENABLED: `true`,
    WECHAT_API_ORIGIN: origin,
    WECHAT_DRAFT_EGRESS_IP: `203.0.113.10`,
    SESSION_SECRET: `test-session-secret-not-for-production`,
    IMG_ORIGIN: `http://127.0.0.1:8787`,
    OSS_MOCK: `true`,
    WECHAT_DRAFT_THIRD_PARTY_IMAGES: `true`,
    WECHAT_DRAFT_PER_OWNER_HOUR: `100`,
    WECHAT_DRAFT_PER_OWNER_DAY: `100`,
    WECHAT_DRAFT_PER_APPID_DAY: `100`,
    ...overrides,
  }
  for (const key of envKeys) {
    if (values[key] == null)
      delete process.env[key]
    else
      process.env[key] = values[key]
  }
}

function allowLoopback(host = `images.example.test`) {
  setDraftFetchOverridesForTests({
    lookup: async (name) => {
      if (name === host || name === `img.editor.example.com` || name === `images.example.test`)
        return [`127.0.0.1`]
      return [`203.0.113.10`]
    },
    rejection: ip => ip === `127.0.0.1` ? null : rejectionReason(ip),
    allowUnsafePort: true,
  })
}

const mock = await startWechatMock()
applyEnv(mock.origin)
const roomy = { IP_OWNERS_PER_HOUR: `100`, IP_OWNERS_PER_DAY: `100` }
const context = await createTestApp(roomy)

let ownerSlug = ``

function own(name: string) {
  return `http://127.0.0.1:8787/u/${ownerSlug}/2026/09/${name}`
}

function markedPng(mark: number) {
  const body = Buffer.from(png)
  body[body.length - 1] = mark
  return body
}

function putPng(storage: MutableObjectStorage, name: string, body = png) {
  storage.put(`u/${ownerSlug}/2026/09/${name}`, { size: body.length, mime: `image/png`, body })
}

async function ownerCookie(app: FastifyInstance) {
  const response = await app.inject({ method: `POST`, url: `/v1/owner`, headers: browserHeaders })
  ownerSlug = response.json().owner.publicSlug
  return sessionCookie(response.headers)
}

function jobBody(overrides: Record<string, unknown> = {}) {
  return {
    appid: APPID,
    secret: SECRET,
    title: `墨笔草稿`,
    author: `墨笔`,
    digest: `摘要`,
    html: `<p>你好</p>`,
    cover: { upload: jpeg.toString(`base64`) },
    needOpenComment: 0,
    onlyFansCanComment: 0,
    ...overrides,
  }
}

async function postJob(app: FastifyInstance, cookie: string, body: Record<string, unknown> = jobBody()) {
  return app.inject({
    method: `POST`,
    url: `/v1/wechat/draft-jobs`,
    headers: { ...browserHeaders, cookie },
    payload: body,
  })
}

async function waitJob(app: FastifyInstance, cookie: string, jobId: string) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const response = await app.inject({
      method: `GET`,
      url: `/v1/wechat/draft-jobs/${jobId}`,
      headers: { ...browserHeaders, cookie },
    })
    const body = response.json()
    if (body.status === `done` || body.status === `failed` || body.status === `needs_attention` || body.status === `canceled` || response.statusCode >= 400)
      return body
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  throw new Error(`任务没有结束`)
}

async function withApp(overrides: Record<string, string>, run: (app: FastifyInstance, storage: MutableObjectStorage) => Promise<void>) {
  applyEnv(mock.origin, overrides)
  const created = await createTestApp(roomy)
  try {
    await run(created.app, created.storage)
  }
  finally {
    await created.app.close()
    await created.client.close()
    applyEnv(mock.origin)
  }
}

describe(`草稿推送修复`, () => {
  beforeEach(() => {
    mock.reset()
    resetDraftRuntime()
    resetCheckSlotsForTests()
    clearTokenCache()
    installFixtureProcessor()
    setDraftFetchOverridesForTests(null)
    hits.length = 0
    hangPaths = new Set()
  })

  afterAll(async () => {
    useTestImageProcessor(null)
    setDraftFetchOverridesForTests(null)
    await context.app.close()
    await context.client.close()
    await mock.close()
    await new Promise<void>((resolve, reject) => {
      imageServer.close(error => error ? reject(error) : resolve())
    })
    for (const [key, value] of savedEnv) {
      if (value == null)
        delete process.env[key]
      else
        process.env[key] = value
    }
  })

  it(`旧的单地址 DNS 回调会得到无效 IP，固定地址的下载可以成功`, async () => {
    const oldLookup = await new Promise<string>((resolve) => {
      const req = http.request({
        hostname: `images.example.test`,
        port: imagePort,
        path: `/ok.png`,
        method: `GET`,
        lookup: (_hostname, _options, callback) => {
          callback(null, `127.0.0.1`, 4)
        },
      }, (response) => {
        response.resume()
        resolve(`status ${response.statusCode}`)
      })
      req.on(`error`, error => resolve(`${error.name} ${(error as NodeJS.ErrnoException).code ?? ``} ${error.message}`))
      req.end()
    })
    expect(oldLookup).toContain(`ERR_INVALID_IP_ADDRESS`)

    allowLoopback()
    try {
      const image = await fetchPublicImage(`http://images.example.test:${imagePort}/ok.png`)
      expect(image.kind).toBe(`png`)
      expect(image.bytes.subarray(0, 4)).toEqual(png.subarray(0, 4))
      expect(hits.some(url => url.startsWith(`/ok.png`))).toBe(true)
    }
    finally {
      setDraftFetchOverridesForTests(null)
    }
  })

  it(`超时会关掉套接字，超过 10MB 会停下来`, async () => {
    const sockets: Socket[] = []
    const track = (socket: Socket) => {
      sockets.push(socket)
    }
    imageServer.on(`connection`, track)
    http.globalAgent.destroy()
    allowLoopback()
    try {
      await expect(fetchPublicImage(`http://images.example.test:${imagePort}/slow`, { timeoutMs: 200 })).rejects.toMatchObject({ reason: `timeout` })
      await new Promise(resolve => setTimeout(resolve, 100))
      expect(sockets.length).toBeGreaterThan(0)
      expect(sockets.some(socket => socket.destroyed || socket.closed)).toBe(true)
      await expect(fetchPublicImage(`http://images.example.test:${imagePort}/big`, { timeoutMs: 10_000 })).rejects.toMatchObject({ reason: `size` })
    }
    finally {
      imageServer.off(`connection`, track)
      for (const socket of sockets)
        socket.destroy()
      setDraftFetchOverridesForTests(null)
    }
  })

  it(`没有测试豁免时仍拒绝回环地址`, async () => {
    setDraftFetchOverridesForTests(null)
    await expect(fetchPublicImage(`http://127.0.0.1/secret.png`)).rejects.toMatchObject({ reason: `loopback` })
  })

  it(`外部图片和外部封面都能从本机图床下载并写入草稿`, async () => {
    allowLoopback()
    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie, jobBody({
      html: `<p>正文</p><img src="http://images.example.test:${imagePort}/body.png" alt="">`,
      cover: { src: `http://images.example.test:${imagePort}/cover.png` },
    }))
    expect(created.statusCode).toBe(200)
    const jobId = created.json().jobId as string
    const job = await waitJob(context.app, cookie, jobId)
    expect(job.status).toBe(`done`)
    expect(job.startedAt).toBeTypeOf(`number`)
    expect(job.deadlineAt).toBeGreaterThan(job.startedAt)
    expect(mock.calls.uploadimg.length).toBeGreaterThan(0)
    expect(mock.calls.material.length).toBeGreaterThan(0)
    const article = (mock.calls.draft[0] as { articles?: Array<{ thumb_media_id?: string, content?: string }> }).articles?.[0]
    expect(article?.thumb_media_id).toBeTruthy()
    expect(article?.content).toContain(`mmbiz.qpic.cn`)
    expect(JSON.stringify(job)).not.toContain(SECRET)
    expect(inspectDraftJob(jobId)?.hasSecret).toBe(false)
  })

  it(`图片地址里的 &amp; 会先解码再下载`, async () => {
    allowLoopback()
    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="http://images.example.test:${imagePort}/q.png?a=1&amp;b=2">`,
    }))
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`done`)
    expect(hits.some(url => url.includes(`a=1&b=2`))).toBe(true)
    expect(hits.some(url => url.includes(`amp`))).toBe(false)
  })

  it(`一张图失败时其余图继续，重试只补失败的，跳过会删掉标签`, async () => {
    const cookie = await ownerCookie(context.app)
    putPng(context.storage, `a.png`, markedPng(1))
    putPng(context.storage, `c.png`, markedPng(3))
    putPng(context.storage, `d.png`, markedPng(4))
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`a.png`)}"><img src="${own(`missing.png`)}"><img src="${own(`c.png`)}"><img src="${own(`d.png`)}">`,
    }))
    const jobId = created.json().jobId as string
    const paused = await waitJob(context.app, cookie, jobId)
    expect(paused.status).toBe(`needs_attention`)
    expect(paused.error).toBeUndefined()
    expect(JSON.stringify(paused)).not.toContain(`微信接口暂时不可用`)
    expect(JSON.stringify(paused)).not.toContain(SECRET)
    expect(inspectDraftJob(jobId)?.hasSecret).toBe(false)
    expect(mock.counts.uploadimg).toBe(3)
    const failed = (paused.images as Array<{ index: number, status: string, error?: { message?: string } }>).find(image => image.status === `failed`)
    expect(failed?.index).toBe(2)
    expect(failed?.error?.message).toContain(`第 2 张图（missing.png）在图片空间里已不存在`)

    putPng(context.storage, `missing.png`, markedPng(2))
    const retried = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/draft-jobs/${jobId}/retry-images`,
      headers: { ...browserHeaders, cookie },
      payload: { secret: SECRET },
    })
    expect(retried.statusCode).toBe(200)
    const done = await waitJob(context.app, cookie, jobId)
    expect(done.status).toBe(`done`)
    expect(mock.counts.uploadimg).toBe(4)

    resetDraftRuntime()
    mock.reset()
    clearTokenCache()
    const skippedJob = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`a.png`)}"><img src="${own(`gone.png`)}">`,
    }))
    const skippedId = skippedJob.json().jobId as string
    const again = await waitJob(context.app, cookie, skippedId)
    expect(again.status).toBe(`needs_attention`)
    const uploadsBeforeSkip = mock.counts.uploadimg
    const skipped = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/draft-jobs/${skippedId}/skip-failed`,
      headers: { ...browserHeaders, cookie },
      payload: { secret: SECRET },
    })
    expect(skipped.statusCode).toBe(200)
    const finished = await waitJob(context.app, cookie, skippedId)
    expect(finished.status).toBe(`done`)
    expect(mock.counts.uploadimg).toBe(uploadsBeforeSkip)
    const content = (mock.calls.draft.at(-1) as { articles?: Array<{ content?: string }> }).articles?.[0]?.content ?? ``
    expect(content).not.toContain(`gone.png`)
    expect(finished.result?.warnings?.some((warning: string) => warning.includes(`第 2 张图没有上传`))).toBe(true)
    expect(JSON.stringify(finished)).not.toContain(SECRET)
  })

  it(`取消后不再上传，同一个用户不能同时开第二个任务`, async () => {
    await withApp({ WECHAT_DRAFT_IMAGE_CONCURRENCY: `1` }, async (app, storage) => {
      const cookie = await ownerCookie(app)
      putPng(storage, `a.png`)
      putPng(storage, `b.png`)
      putPng(storage, `c.png`)
      mock.hang(`uploadimg`)
      const created = await postJob(app, cookie, jobBody({
        html: `<img src="${own(`a.png`)}"><img src="${own(`b.png`)}"><img src="${own(`c.png`)}">`,
      }))
      const jobId = created.json().jobId as string
      const started = Date.now()
      while (mock.counts.uploadimg < 1 && Date.now() - started < 3000)
        await new Promise(resolve => setTimeout(resolve, 20))
      expect(mock.counts.uploadimg).toBe(1)
      const blocked = await postJob(app, cookie, jobBody())
      expect(blocked.statusCode).toBe(409)
      expect(blocked.json().error.message).toContain(`没有结束`)
      const canceled = await app.inject({
        method: `DELETE`,
        url: `/v1/wechat/draft-jobs/${jobId}`,
        headers: { ...browserHeaders, cookie },
      })
      expect(canceled.statusCode).toBe(200)
      expect(canceled.json().status).toBe(`canceled`)
      expect(JSON.stringify(canceled.json())).not.toContain(SECRET)
      expect(inspectDraftJob(jobId)?.hasSecret).toBe(false)
      mock.releasePath(`uploadimg`)
      await new Promise(resolve => setTimeout(resolve, 80))
      expect(mock.counts.uploadimg).toBe(1)
    })
  })

  it(`单张图片超时不会拖住整次任务`, async () => {
    await withApp({ WECHAT_DRAFT_IMAGE_TIMEOUT_MS: `300` }, async (app, storage) => {
      allowLoopback()
      hangPaths.add(`/slow`)
      const cookie = await ownerCookie(app)
      putPng(storage, `ok.png`)
      const started = Date.now()
      const created = await postJob(app, cookie, jobBody({
        html: `<img src="${own(`ok.png`)}"><img src="http://images.example.test:${imagePort}/slow">`,
      }))
      const job = await waitJob(app, cookie, created.json().jobId as string)
      expect(Date.now() - started).toBeLessThan(5_000)
      expect(job.status).toBe(`needs_attention`)
      const failed = (job.images as Array<{ status: string, error?: { code?: string, message?: string } }>).find(image => image.status === `failed`)
      expect(failed?.error?.code).toBe(`TIMEOUT`)
      expect(failed?.error?.message).toBe(`这张图处理超时`)
      expect(mock.counts.uploadimg).toBe(1)
    })
  })

  it(`oSS 拒绝读取时不会当成找不到，也不会说成微信故障`, async () => {
    await expect(readStoredOriginal(async () => {
      throw Object.assign(new Error(`denied`), { status: 403, code: `AccessDenied` })
    })).rejects.toMatchObject({ code: `OSS_DENIED`, message: `服务器没有读取或处理这张图的权限` })
    await expect(readStoredOriginal(async () => {
      throw Object.assign(new Error(`missing`), { status: 404, code: `NoSuchKey` })
    })).rejects.toMatchObject({ code: `SPACE_NOT_FOUND`, ossStatus: 404, ossCode: `NoSuchKey` })
  })

  it(`图片空间里没有的短路径报 SPACE_NOT_FOUND，跳过后用本地封面写入草稿`, async () => {
    await withApp({ IMG_ORIGIN: `http://images.example.test:${imagePort}` }, async (app) => {
      allowLoopback()
      const cookie = await ownerCookie(app)
      const before = hits.length
      const draftsBefore = mock.counts.draft
      const src = `http://images.example.test:${imagePort}/u/${ownerSlug}/bCDmalwFjJaeEuO3affJjw.png`
      const created = await postJob(app, cookie, jobBody({
        html: `<p>正文</p><img src="${src}">`,
      }))
      const jobId = created.json().jobId as string
      const paused = await waitJob(app, cookie, jobId)
      expect(paused.status).toBe(`needs_attention`)
      const failed = (paused.images as Array<{ error?: { code?: string, message?: string } }>)[0]
      expect(failed?.error?.code).toBe(`SPACE_NOT_FOUND`)
      expect(failed?.error?.message).toContain(`第 1 张图`)
      expect(failed?.error?.message).toContain(`bCDmalwFjJaeEuO3affJjw.png`)
      expect(failed?.error?.message).toContain(`删掉它或跳过`)
      expect(hits.length).toBe(before)
      const skipped = await app.inject({
        method: `POST`,
        url: `/v1/wechat/draft-jobs/${jobId}/skip-failed`,
        headers: { ...browserHeaders, cookie },
        payload: { secret: SECRET },
      })
      expect(skipped.statusCode).toBe(200)
      const done = await waitJob(app, cookie, jobId)
      expect({ status: done.status, error: done.error, draft: mock.counts.draft }).toEqual({
        status: `done`,
        error: undefined,
        draft: draftsBefore + 1,
      })
      const article = (mock.calls.draft.at(-1) as { articles?: Array<{ thumb_media_id?: string, content?: string }> }).articles?.[0]
      expect(article?.thumb_media_id).toBeTruthy()
      expect(article?.content ?? ``).not.toContain(`bCDmalwFjJaeEuO3affJjw`)
    })
  })

  it(`图片空间里没有的本站图片不再下载公开地址`, async () => {
    await withApp({ IMG_ORIGIN: `http://img.editor.example.com:${imagePort}` }, async (app) => {
      allowLoopback(`img.editor.example.com`)
      const cookie = await ownerCookie(app)
      const before = hits.length
      const created = await postJob(app, cookie, jobBody({
        html: `<img src="http://img.editor.example.com:${imagePort}/u/${ownerSlug}/photo.png">`,
      }))
      const job = await waitJob(app, cookie, created.json().jobId as string)
      expect(job.status).toBe(`needs_attention`)
      const failed = (job.images as Array<{ error?: { code?: string, message?: string, ossCode?: string } }>)[0]
      expect(failed?.error?.code).toBe(`SPACE_NOT_FOUND`)
      expect(failed?.error?.message).toContain(`第 1 张图（photo.png）在图片空间里已不存在`)
      expect(mock.counts.uploadimg).toBe(0)
      expect(hits.length).toBe(before)
      expect(imageKindOf(new URL(`https://img.editor.example.com/u/a.png`), `http://127.0.0.1:8787`)).toBe(`external`)
    })
  })

  it(`长边超过上限的小图也会按 2560 压缩`, async () => {
    expect(imageLongEdge(tallPngHeader())).toBe(20_000)
    const cookie = await ownerCookie(context.app)
    const tall = tallPngHeader()
    putPng(context.storage, `tall.png`, tall)
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`tall.png`)}">`,
    }))
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`done`)
    expect(recordedProcesses().some(process => process.includes(`l_2560`))).toBe(true)
    expect((mock.calls.uploadimg[0]?.body as Buffer)?.[0]).toBe(0xFF)
  })

  it(`超过 1MB 的 PNG 会交给压缩，而不是原样上传`, async () => {
    const large = makePng(600, 700, randomBytes(600 * 3 * 700))
    expect(large.length).toBeGreaterThan(1_200_000)
    const cookie = await ownerCookie(context.app)
    putPng(context.storage, `large.png`, large)
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`large.png`)}">`,
    }))
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`done`)
    const uploaded = mock.calls.uploadimg[0]?.body as Buffer
    expect(uploaded?.[0]).toBe(0xFF)
    expect(uploaded.length).toBeLessThan(1_000_000)
  })

  it(`动图默认变成静图，素材模式才保留 GIF`, async () => {
    const cookie = await ownerCookie(context.app)
    const gif = makeGif()
    context.storage.put(`u/${ownerSlug}/2026/09/move.gif`, { size: gif.length, mime: `image/gif`, body: Buffer.from(gif) })
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`move.gif`)}">`,
    }))
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`done`)
    expect(job.result?.warnings?.some((warning: string) => warning.includes(`静图`))).toBe(true)
    expect((mock.calls.uploadimg[0]?.body as Buffer)?.[0]).toBe(0xFF)

    await withApp({ WECHAT_DRAFT_GIF_MODE: `material` }, async (app, storage) => {
      mock.reset()
      const nextCookie = await ownerCookie(app)
      storage.put(`u/${ownerSlug}/2026/09/move.gif`, { size: gif.length, mime: `image/gif`, body: gif })
      const materialJob = await postJob(app, nextCookie, jobBody({
        html: `<img src="${own(`move.gif`)}">`,
      }))
      const done = await waitJob(app, nextCookie, materialJob.json().jobId as string)
      expect(done.status).toBe(`done`)
      expect(done.result?.warnings?.some((warning: string) => warning.includes(`静图`)) ?? false).toBe(false)
      expect(mock.counts.uploadimg).toBe(0)
      expect(mock.calls.material.some(file => file.body?.subarray(0, 6).toString(`ascii`) === `GIF89a`)).toBe(true)
      const content = (mock.calls.draft[0] as { articles?: Array<{ content?: string }> }).articles?.[0]?.content ?? ``
      expect(content).toContain(`mmbiz.qpic.cn`)
    })
  })

  it(`封面太大时用专门的提示`, async () => {
    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie, jobBody({
      cover: { upload: `A`.repeat(2_100_001) },
    }))
    expect(created.statusCode).toBe(400)
    expect(created.json().error).toMatchObject({
      code: `COVER_TOO_LARGE`,
      message: `封面太大，请换一张小一点的图`,
    })
    expect(created.json().error.message).not.toContain(`10MB`)
  })

  it(`本地失败不占用每小时次数，同一个 AppID 的每日次数跨用户累计`, async () => {
    await withApp({ WECHAT_DRAFT_PER_OWNER_HOUR: `1` }, async (app) => {
      const cookie = await ownerCookie(app)
      const failed = await postJob(app, cookie, jobBody({
        html: `<img src="http://127.0.0.1/blocked.png">`,
      }))
      const jobId = failed.json().jobId as string
      const paused = await waitJob(app, cookie, jobId)
      expect(paused.status).toBe(`needs_attention`)
      expect(mock.calls.token).toHaveLength(0)
      const canceled = await app.inject({
        method: `DELETE`,
        url: `/v1/wechat/draft-jobs/${jobId}`,
        headers: { ...browserHeaders, cookie },
      })
      expect(canceled.json().status).toBe(`canceled`)
      const again = await postJob(app, cookie, jobBody())
      expect(again.statusCode).toBe(200)
      const finished = await waitJob(app, cookie, again.json().jobId as string)
      expect(finished.status).toBe(`done`)
    })

    await withApp({ WECHAT_DRAFT_PER_APPID_DAY: `1` }, async (app) => {
      const first = await ownerCookie(app)
      const created = await postJob(app, first, jobBody())
      await waitJob(app, first, created.json().jobId as string)
      const second = await ownerCookie(app)
      const blocked = await postJob(app, second, jobBody())
      expect(blocked.statusCode).toBe(429)
      expect(blocked.json().error.message).toContain(`这个公众号`)
    })
  })

  it(`检查公众号只换一次凭证，失败也给出对应说明`, async () => {
    const cookie = await ownerCookie(context.app)
    mock.nextToken.push({ errcode: 40164, errmsg: `invalid ip` })
    const denied = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(denied.statusCode).toBe(200)
    expect(denied.json()).toMatchObject({ ok: false, code: `IP_WHITELIST` })
    expect(JSON.stringify(denied.json())).not.toContain(SECRET)

    mock.nextToken.push({ errcode: 89503, errmsg: `need confirm` })
    const confirm = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(confirm.json()).toMatchObject({ ok: false, code: `ADMIN_CONFIRM` })

    const ok = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(ok.json()).toMatchObject({ ok: true, message: `这个公众号可以推送` })
    expect(mock.calls.token.every(body => (body as { force_refresh?: boolean }).force_refresh !== true)).toBe(true)
    expect(mock.counts.count).toBe(1)
    expect(JSON.stringify(ok.json())).not.toContain(SECRET)
  })

  it(`检查不写推送日志，草稿箱没有权限时给出原有说明`, async () => {
    await withApp({ WECHAT_DRAFT_PER_OWNER_HOUR: `1` }, async (app) => {
      const cookie = await ownerCookie(app)
      const checked = await app.inject({
        method: `POST`,
        url: `/v1/wechat/check`,
        headers: { ...browserHeaders, cookie },
        payload: { appid: APPID, secret: SECRET },
      })
      expect(checked.json()).toMatchObject({ ok: true })
      const created = await postJob(app, cookie, jobBody())
      expect(created.statusCode).toBe(200)
    })

    const cookie = await ownerCookie(context.app)
    mock.nextCount.push({ errcode: 48001, errmsg: `api unauthorized` })
    const denied = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(denied.statusCode).toBe(200)
    expect(denied.json()).toMatchObject({ ok: false, code: `API_UNAUTHORIZED` })
    expect(denied.json().message).toContain(`草稿箱接口权限`)
    expect(JSON.stringify(denied.json())).not.toContain(SECRET)

    resetCheckSlotsForTests()
    setCheckLimitForTests(1)
    const first = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(first.statusCode).toBe(200)
    const second = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/check`,
      headers: { ...browserHeaders, cookie },
      payload: { appid: APPID, secret: SECRET },
    })
    expect(second.statusCode).toBe(429)
    expect(second.json().error.message).toContain(`检查太频繁`)
  })

  it(`失败任务的重试沿用原任务，不再占一次推送次数`, async () => {
    await withApp({ WECHAT_DRAFT_PER_OWNER_HOUR: `1` }, async (app) => {
      const cookie = await ownerCookie(app)
      mock.nextDraft.push({ errcode: -1, errmsg: `busy` })
      const created = await postJob(app, cookie, jobBody())
      const jobId = created.json().jobId as string
      const failed = await waitJob(app, cookie, jobId)
      expect(failed.status).toBe(`failed`)
      expect(failed.error?.action).toBe(`retry`)
      const again = await postJob(app, cookie, jobBody())
      expect(again.statusCode).toBe(429)
      const retried = await app.inject({
        method: `POST`,
        url: `/v1/wechat/draft-jobs/${jobId}/retry`,
        headers: { ...browserHeaders, cookie },
        payload: { secret: SECRET },
      })
      expect(retried.statusCode).toBe(200)
      const done = await waitJob(app, cookie, jobId)
      expect(done.status).toBe(`done`)
    })
  })

  it(`图片空间里没有的封面不再下载公开地址`, async () => {
    const cookie = await ownerCookie(context.app)
    const before = mock.counts.uploadimg
    const created = await postJob(context.app, cookie, jobBody({
      html: `<p>正文</p>`,
      cover: { src: own(`missing-cover.png`) },
    }))
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`failed`)
    expect(job.error?.code).toBe(`SPACE_NOT_FOUND`)
    expect(job.error?.message?.startsWith(`封面：`)).toBe(true)
    expect(job.error?.message).toContain(`missing-cover.png`)
    expect(job.error?.message).toContain(`已不存在`)
    expect(job.error?.message).not.toMatch(/第 \d+ 张/)
    expect(mock.counts.uploadimg).toBe(before)
  })

  it(`封面下载失败时不上传正文图片`, async () => {
    allowLoopback()
    const cookie = await ownerCookie(context.app)
    putPng(context.storage, `a.png`, markedPng(1))
    putPng(context.storage, `b.png`, markedPng(2))
    putPng(context.storage, `c.png`, markedPng(3))
    const before = mock.counts.uploadimg
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`a.png`)}"><img src="${own(`b.png`)}"><img src="${own(`c.png`)}">`,
      cover: { src: `http://images.example.test:${imagePort}/missing` },
    }))
    expect(created.statusCode).toBe(200)
    const job = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(job.status).toBe(`failed`)
    expect([`FETCH_FAILED`, `FETCH_NOT_IMAGE`]).toContain(job.error?.code)
    expect(job.error?.message?.startsWith(`封面：`)).toBe(true)
    expect(mock.counts.uploadimg).toBe(before)
  })

  it(`正文图片失败后重试不会重新下载封面`, async () => {
    allowLoopback()
    const cookie = await ownerCookie(context.app)
    putPng(context.storage, `ok.png`)
    const created = await postJob(context.app, cookie, jobBody({
      html: `<img src="${own(`ok.png`)}"><img src="http://images.example.test:${imagePort}/missing">`,
      cover: { src: `http://images.example.test:${imagePort}/cover-once.png` },
    }))
    const jobId = created.json().jobId as string
    const paused = await waitJob(context.app, cookie, jobId)
    expect(paused.status).toBe(`needs_attention`)
    const coverHits = () => hits.filter(url => url.startsWith(`/cover-once.png`)).length
    expect(coverHits()).toBe(1)
    const retried = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/draft-jobs/${jobId}/retry-images`,
      headers: { ...browserHeaders, cookie },
      payload: { secret: SECRET },
    })
    expect(retried.statusCode).toBe(200)
    await waitJob(context.app, cookie, jobId)
    expect(coverHits()).toBe(1)
  })

  it(`临时目录被拒绝时标成 OSS_DENIED，封面带前缀`, async () => {
    allowLoopback()
    const storage = context.storage
    const original = storage.put.bind(storage)
    storage.put = (key, meta) => {
      if (key.startsWith(`tmp/wxdraft/`))
        throw Object.assign(new Error(`denied`), { status: 403, code: `AccessDenied` })
      return original(key, meta)
    }
    try {
      const cookie = await ownerCookie(context.app)
      const coverJob = await postJob(context.app, cookie, jobBody({
        html: `<p>正文</p>`,
        cover: { src: `http://images.example.test:${imagePort}/cover.webp` },
      }))
      const failedCover = await waitJob(context.app, cookie, coverJob.json().jobId as string)
      expect(failedCover.status).toBe(`failed`)
      expect(failedCover.error?.code).toBe(`OSS_DENIED`)
      expect(failedCover.error?.message?.startsWith(`封面：`)).toBe(true)

      resetDraftRuntime()
      mock.reset()
      clearTokenCache()
      const imageJob = await postJob(context.app, cookie, jobBody({
        html: `<img src="http://images.example.test:${imagePort}/body.webp">`,
      }))
      const failedImage = await waitJob(context.app, cookie, imageJob.json().jobId as string)
      const image = (failedImage.images as Array<{ status: string, error?: { code?: string } }> | undefined)?.find(item => item.status === `failed`)
      expect(image?.error?.code).toBe(`OSS_DENIED`)
      expect(image?.error?.code).not.toBe(`OSS_PROCESS`)
    }
    finally {
      storage.put = original
    }
  })

  it(`超过 3MB 的草稿请求说明是正文加封面`, async () => {
    const cookie = await ownerCookie(context.app)
    const response = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/draft-jobs`,
      headers: { ...browserHeaders, cookie },
      payload: { html: `x`.repeat(3 * 1024 * 1024) },
    })
    expect(response.statusCode).toBe(413)
    expect(response.json().error.message).toBe(`推送内容超过 3MB（正文 + 封面）`)
  })
})
