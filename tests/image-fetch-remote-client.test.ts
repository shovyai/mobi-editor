import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../apps/web/src/services/api/client'
import { transferErrorText } from '../apps/web/src/services/images/transfer-errors'

beforeEach(() => {
  vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe(`api.fetchRemote`, () => {
  it(`返回带类型和文件名的 File`, async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([0x89, 0x50]), { status: 200, headers: { 'Content-Type': `image/png` } }))
    vi.stubGlobal(`fetch`, fetchMock)
    const file = await api.fetchRemote(`https://a.com/path/pic.png?x=1`)
    expect(file.type).toBe(`image/png`)
    expect(file.name).toBe(`pic.png`)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`http://127.0.0.1:8787/v1/assets/fetch-remote`)
    expect(init.credentials).toBe(`include`)
    expect(JSON.parse(String(init.body))).toEqual({ url: `https://a.com/path/pic.png?x=1` })
  })

  it(`文件名里有无法解码的百分号时不抛错`, async () => {
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(new Uint8Array([1]), { status: 200, headers: { 'Content-Type': `image/png` } })))
    const file = await api.fetchRemote(`https://a.com/%E0%A4%A.png`)
    expect(file.name).toBe(`%E0%A4%A.png`)
  })

  it(`失败时抛出带错误码的 ApiError`, async () => {
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ error: { code: `FETCH_FORBIDDEN`, message: `x` } }), { status: 422 })))
    await expect(api.fetchRemote(`https://a.com/a.png`)).rejects.toMatchObject({ code: `FETCH_FORBIDDEN` })
  })
})

describe(`transferErrorText`, () => {
  it.each([
    [`FETCH_FORBIDDEN`, `防盗链`],
    [`FETCH_NOT_FOUND`, `失效`],
    [`NOT_IMAGE`, `不是图片`],
    [`TOO_LARGE`, `10MB`],
    [`QUOTA_DAILY`, `今天`],
    [`QUOTA_STORAGE`, `我的图片`],
    [`FETCH_BLOCKED`, `不允许`],
    [`TIMEOUT`, `超时`],
    [`SOMETHING_ELSE`, `没存好`],
  ])(`%s 的文案包含「%s」`, (code, text) => {
    expect(transferErrorText(code)).toContain(text)
  })
})
