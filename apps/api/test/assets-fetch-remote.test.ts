import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { setDraftFetchOverridesForTests } from '../src/wechat-draft/ssrf'
import { browserHeaders, rejectNonFixtureAddress, sessionCookie } from './env'
import { createTestApp } from './helpers'

const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])
const webp = Buffer.concat([Buffer.from(`RIFF`), Buffer.alloc(4), Buffer.from(`WEBP`)])

describe(`代取外链图`, () => {
  let context: Awaited<ReturnType<typeof createTestApp>>
  let cookie = ``

  beforeAll(async () => {
    context = await createTestApp()
    const response = await context.app.inject({ method: `POST`, url: `/v1/owner`, headers: browserHeaders })
    cookie = sessionCookie(response.headers)
  })

  beforeEach(() => setDraftFetchOverridesForTests(null))

  afterAll(async () => {
    setDraftFetchOverridesForTests(null)
    await context.app.close()
    await context.client.close()
  })

  function post(app: FastifyInstance, body: unknown, withCookie = true) {
    return app.inject({
      method: `POST`,
      url: `/v1/assets/fetch-remote`,
      headers: { ...browserHeaders, ...(withCookie ? { cookie } : {}), 'content-type': `application/json` },
      payload: JSON.stringify(body),
    })
  }

  it(`没有图片空间时 401`, async () => {
    const response = await post(context.app, { url: `https://images.example/a.png` }, false)
    expect(response.statusCode).toBe(401)
  })

  it(`返回图片字节和类型`, async () => {
    setDraftFetchOverridesForTests({
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 200, headers: { 'content-type': `image/png` }, body: png }),
    })
    const response = await post(context.app, { url: `https://images.example/a.png` })
    expect(response.statusCode).toBe(200)
    expect(response.headers[`content-type`]).toBe(`image/png`)
    expect(response.headers[`cache-control`]).toBe(`no-store`)
    expect(Buffer.from(response.rawPayload).equals(png)).toBe(true)
  })

  it(`webp 按嗅探结果返回 image/webp，交给浏览器转换`, async () => {
    setDraftFetchOverridesForTests({
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 200, headers: { 'content-type': `image/jpeg` }, body: webp }),
    })
    const response = await post(context.app, { url: `https://images.example/a.jpg` })
    expect(response.statusCode).toBe(200)
    expect(response.headers[`content-type`]).toBe(`image/webp`)
  })

  it(`内网地址被拒绝`, async () => {
    setDraftFetchOverridesForTests({ lookup: async () => [`127.0.0.1`] })
    const response = await post(context.app, { url: `https://inside.example/a.png` })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe(`FETCH_BLOCKED`)
  })

  it(`防盗链 403 映射成 FETCH_FORBIDDEN`, async () => {
    setDraftFetchOverridesForTests({
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 403, headers: {}, body: Buffer.alloc(0) }),
    })
    const response = await post(context.app, { url: `https://images.example/a.png` })
    expect(response.statusCode).toBe(422)
    expect(response.json().error.code).toBe(`FETCH_FORBIDDEN`)
  })

  it.each([`ENOTFOUND`, `EAI_AGAIN`])(`遇到 DNS 错误 %s 时返回 502`, async (code) => {
    setDraftFetchOverridesForTests({ lookup: async () => { throw Object.assign(new Error(`DNS failure`), { code }) } })
    const response = await post(context.app, { url: `https://images.example/a.png` })
    expect(response.statusCode).toBe(502)
    expect(response.json().error.code).toBe(`FETCH_FAILED`)
  })

  it(`格式错误的重定向地址返回 502`, async () => {
    setDraftFetchOverridesForTests({
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 302, headers: { location: `http://[` }, body: Buffer.alloc(0) }),
    })
    const response = await post(context.app, { url: `https://images.example/a.png` })
    expect(response.statusCode).toBe(502)
    expect(response.json().error.code).toBe(`FETCH_FAILED`)
  })

  it(`地址不是 http(s) 时请求体校验就拒绝`, async () => {
    const response = await post(context.app, { url: `file:///etc/passwd` })
    expect(response.statusCode).toBe(400)
  })
})
