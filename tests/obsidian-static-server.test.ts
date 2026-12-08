// @vitest-environment node
import type { StaticServer } from '../apps/obsidian/src/static-server'
import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createStaticServer } from '../apps/obsidian/src/static-server'

const encode = (text: string) => new TextEncoder().encode(text)
let server: StaticServer

function request(path: string, options: { method?: string, host?: string } = {}): Promise<{ status: number, headers: http.IncomingHttpHeaders, body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: `127.0.0.1`,
      port: server.port,
      path,
      method: options.method ?? `GET`,
      headers: { host: options.host ?? `127.0.0.1:${server.port}` },
    }, (res) => {
      let body = ``
      res.on(`data`, chunk => (body += chunk))
      res.on(`end`, () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
    })
    req.on(`error`, reject)
    req.end()
  })
}

beforeAll(async () => {
  const files = new Map<string, Uint8Array>([
    [`index.html`, encode(`<h1>首页</h1>`)],
    [`static/a.js`, encode(`console.log(1)`)],
    [`static/font.woff2`, encode(`font`)],
    // 归档之外的东西不在 map 里，穿越出去也读不到
  ])
  server = await createStaticServer({ files, port: 0 })
})

afterAll(async () => {
  await server.close()
})

describe(`回环静态服务`, () => {
  it(`只监听 127.0.0.1`, () => {
    expect(server.host).toBe(`127.0.0.1`)
    expect(server.port).toBeGreaterThan(0)
  })

  it(`根路径回 index.html`, async () => {
    const res = await request(`/?host=obsidian&src=obsidian`)
    expect(res.status).toBe(200)
    expect(res.body).toBe(`<h1>首页</h1>`)
    expect(res.headers[`content-type`]).toContain(`text/html`)
  })

  it(`按扩展名给内容类型`, async () => {
    expect((await request(`/static/a.js`)).headers[`content-type`]).toContain(`javascript`)
    expect((await request(`/static/font.woff2`)).headers[`content-type`]).toContain(`font/woff2`)
  })

  it(`安全响应头，且没有 CORS 头`, async () => {
    const res = await request(`/static/a.js`)
    expect(res.headers[`x-content-type-options`]).toBe(`nosniff`)
    expect(res.headers[`cache-control`]).toBe(`no-cache`)
    expect(res.headers[`access-control-allow-origin`]).toBeUndefined()
  })

  it(`不存在的路径 404，不回落到 index.html`, async () => {
    expect((await request(`/nope.js`)).status).toBe(404)
  })

  it.each([`/../secret.txt`, `/%2e%2e/secret.txt`, `/static/../../secret.txt`, `/static/%2e%2e/%2e%2e/secret.txt`, `/%00`, `/static/a.js%00.png`])(`路径穿越 %s 被拒绝`, async (path) => {
    const res = await request(path)
    expect([400, 403, 404]).toContain(res.status)
  })

  it(`目录不列出内容`, async () => {
    const res = await request(`/static/`)
    expect([403, 404]).toContain(res.status)
  })

  it(`请求头 Host 不对（DNS 重绑定）返回 403`, async () => {
    expect((await request(`/`, { host: `evil.example.com:${server.port}` })).status).toBe(403)
    expect((await request(`/`, { host: `127.0.0.1` })).status).toBe(403)
    expect((await request(`/`, { host: `localhost:${server.port}` })).status).toBe(403)
  })

  it(`只允许 GET 和 HEAD`, async () => {
    expect((await request(`/`, { method: `POST` })).status).toBe(405)
    expect((await request(`/`, { method: `HEAD` })).status).toBe(200)
  })
})

describe(`端口`, () => {
  it(`指定端口被占用时抛出带 code 的错误`, async () => {
    await expect(createStaticServer({ files: new Map(), port: server.port })).rejects.toMatchObject({ code: `EADDRINUSE` })
  })

  it(`close 之后端口不再响应`, async () => {
    const temp = await createStaticServer({ files: new Map(), port: 0 })
    const { port } = temp
    await temp.close()
    await expect(new Promise((resolve, reject) => {
      const req = http.get({ host: `127.0.0.1`, port, path: `/` }, resolve)
      req.on(`error`, reject)
    })).rejects.toMatchObject({ code: `ECONNREFUSED` })
  })
})
