import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { setDraftFetchOverridesForTests } from '../src/wechat-draft/ssrf'
import { rejectNonFixtureAddress } from './env'
import { createTestApp } from './helpers'

let app: FastifyInstance
let close: () => Promise<void>
beforeAll(async () => {
  const context = await createTestApp()
  app = context.app
  close = async () => {
    await app.close()
    await context.client.close()
  }
})
afterEach(() => {
  setDraftFetchOverridesForTests(null)
  vi.unstubAllGlobals()
})
afterAll(async () => close())

it(`reports proxy health`, async () => {
  expect((await app.inject(`/mp-proxy/health`)).json()).toEqual({ ok: true, service: `mp-proxy` })
})

it.each([`http://[::ffff:127.0.0.1]/image`, `http://127.0.0.1/image`])(`rejects local addresses without a request: %s`, async (url) => {
  const request = vi.fn()
  setDraftFetchOverridesForTests({ request })
  expect((await app.inject(`/mp-proxy/fetch-image?url=${encodeURIComponent(url)}`)).statusCode).toBe(403)
  expect(request).not.toHaveBeenCalled()
})

const png = Buffer.from(`89504e470d0a1a0a`, `hex`)
it.each([
  { mime: `image/svg+xml`, bytes: png, status: 415 },
  { mime: `image/png`, bytes: Buffer.from(`<svg/>`), status: 415 },
  { mime: `image/png`, bytes: Buffer.from(`89504e4700000000`, `hex`), status: 415 },
  { mime: `image/jpeg`, bytes: png, status: 415 },
  { mime: `image/png`, bytes: Buffer.alloc(10 * 1024 * 1024 + 1), status: 413 },
  { mime: `image/png`, bytes: png, status: 200 },
])(`validates remote image type and size ($status)`, async ({ mime, bytes, status }) => {
  setDraftFetchOverridesForTests({
    lookup: async () => [`203.0.113.20`],
    rejection: rejectNonFixtureAddress,
    request: async () => ({ status: 200, headers: { 'content-type': mime }, body: bytes }),
  })
  const response = await app.inject(`/mp-proxy/fetch-image?url=https://images.example/photo`)
  expect(response.statusCode).toBe(status)
  if (status === 200) {
    expect(response.rawPayload).toEqual(bytes)
    expect(response.headers[`x-content-type-options`]).toBe(`nosniff`)
    expect(response.headers[`cache-control`]).toBe(`no-store`)
  }
})

it.each([
  { path: `/cgi-bin/stable_token`, mime: `application/json`, body: `{"appid":"test"}` },
  { path: `/cgi-bin/media/uploadimg?access_token=test`, mime: `multipart/form-data; boundary=test`, body: `--test--\r\n` },
  { path: `/cgi-bin/material/add_material?type=image`, mime: `multipart/form-data; boundary=test`, body: `--test--\r\n` },
])(`forwards $path only to WeChat and strips unsafe headers`, async ({ path, mime, body }) => {
  const upstream = vi.fn(async () => new Response(`{"ok":true}`, {
    headers: { 'content-type': `application/json`, 'set-cookie': `private=token`, 'cache-control': `public` },
  }))
  vi.stubGlobal(`fetch`, upstream)
  const response = await app.inject({
    method: `POST`,
    url: `/mp-proxy${path}`,
    headers: { 'content-type': mime, "origin": `http://localhost:5173` },
    payload: body,
  })
  expect(response.statusCode).toBe(200)
  expect(response.headers[`set-cookie`]).toBeUndefined()
  expect(response.headers[`cache-control`]).toBe(`no-store`)
  expect(upstream).toHaveBeenCalledWith(`https://api.weixin.qq.com${path}`, expect.objectContaining({
    method: `POST`,
    redirect: `error`,
    body: new Uint8Array(Buffer.from(body)),
    signal: expect.any(AbortSignal),
  }))
})

it(`rejects oversized upstream requests before forwarding`, async () => {
  const upstream = vi.fn()
  vi.stubGlobal(`fetch`, upstream)
  const response = await app.inject({
    method: `POST`,
    url: `/mp-proxy/cgi-bin/stable_token`,
    headers: { 'content-type': `application/json` },
    payload: Buffer.alloc(10 * 1024 * 1024 + 1),
  })
  expect(response.statusCode).toBe(413)
  expect(upstream).not.toHaveBeenCalled()
})

it(`rate-limits the proxy path and preserves the split-dev alias`, async () => {
  const upstream = vi.fn(async () => new Response(`{"ok":true}`, { headers: { 'content-type': `application/json` } }))
  vi.stubGlobal(`fetch`, upstream)
  const send = (url: string) => app.inject({
    method: `POST`,
    url,
    remoteAddress: `192.0.2.50`,
    headers: { 'content-type': `application/json` },
    payload: `{}`,
  })
  expect((await send(`/cgi-bin/stable_token`)).statusCode).toBe(200)
  for (let request = 0; request < 60; request += 1)
    expect((await send(`/mp-proxy/cgi-bin/stable_token`)).statusCode).toBe(200)
  expect((await send(`/mp-proxy/cgi-bin/stable_token`)).statusCode).toBe(429)
  expect(upstream).toHaveBeenCalledTimes(61)
})
