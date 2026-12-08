import { describe, expect, it, vi } from 'vitest'
import { AiRequestError, chatCompletion, classifyStatus } from '@/services/ai/client'
import { extractJson } from '@/services/ai/json'

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-secret-123`, model: `m1` }
const messages = [{ role: `user` as const, content: `你好` }]

function ok(content: unknown) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

async function kindOf(promise: Promise<unknown>) {
  try {
    await promise
  }
  catch (error) {
    expect(error).toBeInstanceOf(AiRequestError)
    return (error as AiRequestError).kind
  }
  return `no-error`
}

describe(`extractJson`, () => {
  it(`解析普通 JSON`, () => {
    expect(extractJson(`{"a":1}`)).toEqual({ a: 1 })
    expect(extractJson(`[1,2]`)).toEqual([1, 2])
  })
  it(`去掉代码围栏和前后说明`, () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJson(`好的，结果如下：\n{"a":[1,2]}\n希望有帮助`)).toEqual({ a: [1, 2] })
  })
  it(`无法解析时返回 null`, () => {
    expect(extractJson(`没有 JSON`)).toBeNull()
    expect(extractJson(`{坏`)).toBeNull()
    expect(extractJson(``)).toBeNull()
  })
  it(`前言里带方括号或花括号时也能取出 JSON`, () => {
    expect(extractJson(`[说明] 结果如下：{"blocks":[]}`)).toEqual({ blocks: [] })
    expect(extractJson(`思考过程{可能}：\n{"a":1}`)).toEqual({ a: 1 })
    expect(extractJson(`没有任何括号`)).toBeNull()
  })
})

describe(`classifyStatus`, () => {
  it.each([
    [401, `auth`],
    [403, `auth`],
    [402, `quota`],
    [429, `quota`],
    [404, `not-found`],
    [400, `bad-request`],
    [422, `bad-request`],
    [500, `server`],
    [503, `server`],
  ])(`%i → %s`, (status, kind) => {
    expect(classifyStatus(status)).toBe(kind)
  })
})

describe(`chatCompletion`, () => {
  it(`发出带 Bearer 的 POST，只发 model 和 messages，返回第一条内容`, async () => {
    const fetchImpl = vi.fn(async () => ok(`答案`))
    const text = await chatCompletion({ config, messages, fetchImpl })
    expect(text).toBe(`答案`)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.deepseek.com/chat/completions`)
    expect(init.method).toBe(`POST`)
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer sk-secret-123`)
    expect(JSON.parse(init.body as string)).toEqual({ model: `m1`, messages })
    expect(init.body as string).not.toContain(`sk-secret-123`)
  })

  it(`没配齐时直接报 not-configured，不发请求`, async () => {
    const fetchImpl = vi.fn()
    expect(await kindOf(chatCompletion({ config: { ...config, apiKey: `` }, messages, fetchImpl }))).toBe(`not-configured`)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it(`按状态分类的 HTTP 错误`, async () => {
    for (const [status, kind] of [[401, `auth`], [429, `quota`], [404, `not-found`], [500, `server`]] as const) {
      const fetchImpl = vi.fn(async () => new Response(`{}`, { status }))
      expect(await kindOf(chatCompletion({ config, messages, fetchImpl }))).toBe(kind)
    }
  })

  it(`返回内容缺失或不是字符串时报 bad-output`, async () => {
    expect(await kindOf(chatCompletion({ config, messages, fetchImpl: vi.fn(async () => ok(``)) }))).toBe(`bad-output`)
    expect(await kindOf(chatCompletion({ config, messages, fetchImpl: vi.fn(async () => ok(123)) }))).toBe(`bad-output`)
    expect(await kindOf(chatCompletion({ config, messages, fetchImpl: vi.fn(async () => new Response(`不是 JSON`, { status: 200 })) }))).toBe(`bad-output`)
  })

  it(`网络层失败报 network`, async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError(`Failed to fetch`) })
    expect(await kindOf(chatCompletion({ config, messages, fetchImpl }))).toBe(`network`)
  })

  it(`超时报 timeout，调用方取消报 aborted`, async () => {
    const hang = (_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    })
    expect(await kindOf(chatCompletion({ config, messages, fetchImpl: hang as typeof fetch, timeoutMs: 20 }))).toBe(`timeout`)
    const controller = new AbortController()
    const pending = kindOf(chatCompletion({ config, messages, fetchImpl: hang as typeof fetch, signal: controller.signal }))
    controller.abort()
    expect(await pending).toBe(`aborted`)
  })

  it(`错误信息里不会出现 key`, async () => {
    expect.assertions(3)
    const fetchImpl = vi.fn(async () => new Response(`{}`, { status: 401 }))
    try {
      await chatCompletion({ config, messages, fetchImpl })
      throw new Error(`should have thrown`)
    }
    catch (error) {
      expect(error).toBeInstanceOf(AiRequestError)
      expect(String((error as Error).message)).not.toContain(`sk-secret-123`)
      expect(JSON.stringify(error)).not.toContain(`sk-secret-123`)
    }
  })
})
