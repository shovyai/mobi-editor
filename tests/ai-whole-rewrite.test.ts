import { describe, expect, it, vi } from 'vitest'
import { chatCompletion } from '@/services/ai/client'
import { BUILTIN_PRESETS } from '@/services/ai/rewrite-presets'
import { requestWhole } from '@/services/ai/whole-rewrite'
import { acceptWholeChunk } from '@/utils/ai/whole-accept'
import { chunkMasked, maskArticle } from '@/utils/ai/whole-mask'

// 包一层：行为不变，但可以看到传给 chatCompletion 的参数，也可以让校验函数抛一次错
vi.mock(`@/services/ai/client`, async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/ai/client')>()
  return { ...actual, chatCompletion: vi.fn(actual.chatCompletion) }
})
vi.mock(`@/utils/ai/whole-accept`, async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/ai/whole-accept')>()
  return { ...actual, acceptWholeChunk: vi.fn(actual.acceptWholeChunk) }
})

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }
const base = { preset: BUILTIN_PRESETS[0], intensity: `heavy` as const, length: `keep` as const, allowDetail: true, extra: ``, title: `标题` }

const CODE = '```js\nconst answer = 42\n```'
const para = (name: string) => `${name}段的内容：${`这是一句用来占位的话。`.repeat(4)}`
// 四段文字加一个代码块：每段约 50 字，每块最多 70 字，一段一块，会切成多块
const article = [para(`第一`), para(`第二`), CODE, para(`第三`), para(`第四`)].join(`\n\n`)
const masked = maskArticle(article)
const CHUNK_MAX = 70
const chunks = chunkMasked(masked.masked, CHUNK_MAX)

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

interface Call { chunk: string, system: string, attempt: number }

/** 假服务商：按这一块的原文和这是第几次请求这一块，决定回什么 */
function makeFetch(answer: (call: Call) => Response | Promise<Response>) {
  const attempts = new Map<string, number>()
  const calls: Call[] = []
  let inflight = 0
  let peak = 0
  const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
    const messages = JSON.parse(init!.body as string).messages as Array<{ content: string }>
    const user = messages[1].content
    const chunk = user.slice(user.indexOf(`待改写的正文：\n`) + `待改写的正文：\n`.length)
    const attempt = (attempts.get(chunk) ?? 0) + 1
    attempts.set(chunk, attempt)
    const call = { chunk, system: messages[0].content, attempt }
    calls.push(call)
    inflight += 1
    peak = Math.max(peak, inflight)
    try {
      await new Promise(resolve => setTimeout(resolve, 5))
      return await answer(call)
    }
    finally {
      inflight -= 1
    }
  })
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls, peak: () => peak }
}

const improve = (chunk: string) => chunk.replace(/占位/gu, `充实`)
const request = { ...base, masked: masked.masked, blocks: masked.blocks, prefix: masked.prefix, requireTitle: false }

describe(`requestWhole`, () => {
  it(`先确认测试数据：切成多块，代码块被遮罩`, () => {
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    expect(masked.blocks).toEqual([CODE])
    expect(chunks.join(`\n\n`)).toContain(`[[KEEP-1]]`)
  })

  it(`多块并发（最多 2 个同时在途），占位符还原，进度按块汇报`, async () => {
    const server = makeFetch(({ chunk }) => reply(improve(chunk)))
    const progress: Array<[number, number]> = []
    const outcome = await requestWhole(config, request, {
      fetchImpl: server.fetchImpl,
      maxChunkChars: CHUNK_MAX,
      onProgress: (done, total) => progress.push([done, total]),
    })
    expect(outcome).toMatchObject({ failedChunks: 0, doneBatches: chunks.length, totalBatches: chunks.length, fatal: null })
    expect(server.calls).toHaveLength(chunks.length)
    expect(server.peak()).toBe(2)
    expect(outcome.text).toBe(improve(article))
    expect(outcome.text).toContain(CODE)
    expect(progress[0]).toEqual([0, chunks.length])
    expect(progress[progress.length - 1]).toEqual([chunks.length, chunks.length])
  })

  it(`某一块第一次被拒收：用同一请求重试，重试成功就采用，进度不重复计数`, async () => {
    const target = chunks[1]
    const server = makeFetch(({ chunk, attempt }) => reply(chunk === target && attempt === 1 ? `[乱写](https://example.com)` : improve(chunk)))
    const progress: Array<[number, number]> = []
    const outcome = await requestWhole(config, request, {
      fetchImpl: server.fetchImpl,
      maxChunkChars: CHUNK_MAX,
      onProgress: (done, total) => progress.push([done, total]),
    })
    expect(server.calls).toHaveLength(chunks.length + 1)
    expect(server.calls.filter(call => call.chunk === target)).toHaveLength(2)
    expect(outcome.failedChunks).toBe(0)
    expect(outcome.text).toBe(improve(article))
    expect(progress.map(([done]) => done)).toEqual(Array.from({ length: chunks.length + 1 }, (_, index) => index))
  })

  it(`某一块两次都被拒收：这一块用原样代替，计入 failedChunks，其他块照常`, async () => {
    const target = chunks[1]
    const server = makeFetch(({ chunk }) => reply(chunk === target ? `[乱写](https://example.com)` : improve(chunk)))
    const outcome = await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(server.calls.filter(call => call.chunk === target)).toHaveLength(2)
    expect(outcome).toMatchObject({ failedChunks: 1, doneBatches: chunks.length, fatal: null })
    const expected = chunks.map(chunk => (chunk === target ? chunk : improve(chunk))).join(`\n\n`)
    expect(outcome.text).toBe(expected.replace(`[[KEEP-1]]`, CODE))
  })

  it(`服务商返回空内容（bad-output）也算被拒收：重试，再不行用原样`, async () => {
    const server = makeFetch(() => reply(``))
    const outcome = await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(server.calls).toHaveLength(chunks.length * 2)
    expect(outcome).toMatchObject({ failedChunks: chunks.length, fatal: null })
    expect(outcome.text).toBe(article)
  })

  it.each([[401, `auth`], [429, `quota`]])(`%i 是致命错误：不重试，已完成的块保留，没完成的用原样`, async (status, kind) => {
    const server = makeFetch(({ chunk, attempt }) => {
      // 第一块成功；其余全部报错
      return chunk === chunks[0] && attempt === 1 ? reply(improve(chunk)) : new Response(`{}`, { status })
    })
    const outcome = await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(outcome.fatal?.kind).toBe(kind)
    expect(server.calls.filter(call => call.chunk !== chunks[0]).every(call => call.attempt === 1)).toBe(true)
    expect(outcome.text).not.toBeNull()
    expect(outcome.text!.startsWith(improve(chunks[0]))).toBe(true)
    expect(outcome.text).toContain(chunks[chunks.length - 1].replace(`[[KEEP-1]]`, CODE))
  })

  it(`致命错误且一块都没成功：text 为 null`, async () => {
    const server = makeFetch(() => new Response(`{}`, { status: 401 }))
    const outcome = await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(outcome.fatal?.kind).toBe(`auth`)
    expect(outcome.text).toBeNull()
  })

  it(`取消发生在请求飞行中：挂起的请求被中止`, async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init!.signal!.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    }))
    const abort = new AbortController()
    const pending = requestWhole(config, request, { fetchImpl: fetchImpl as unknown as typeof fetch, maxChunkChars: CHUNK_MAX, signal: abort.signal })
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalled())
    abort.abort()
    const outcome = await pending
    expect(outcome.fatal?.kind).toBe(`aborted`)
    expect(outcome.text).toBeNull()
  })

  it(`requireTitle 只作用于第一块：第一块没标题被拒收后重试，其他块不强制`, async () => {
    const server = makeFetch(({ chunk, attempt }) => {
      if (chunk === chunks[0])
        return reply(attempt === 1 ? improve(chunk) : `# 新拟的标题\n\n${improve(chunk)}`)
      return reply(improve(chunk))
    })
    const outcome = await requestWhole(config, { ...request, requireTitle: true }, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(outcome.failedChunks).toBe(0)
    expect(outcome.text!.startsWith(`# 新拟的标题\n\n`)).toBe(true)
    const first = server.calls.filter(call => call.chunk === chunks[0])
    expect(first).toHaveLength(2)
    expect(first.every(call => call.system.includes(`必须以一个一级标题`))).toBe(true)
    const rest = server.calls.filter(call => call.chunk !== chunks[0])
    expect(rest.length).toBeGreaterThan(0)
    expect(rest.some(call => call.system.includes(`必须以一个一级标题`))).toBe(false)
  })

  it(`请求的超时默认放宽到 180 秒，可以用 timeoutMs 改`, async () => {
    const server = makeFetch(({ chunk }) => reply(improve(chunk)))
    vi.mocked(chatCompletion).mockClear()
    await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })
    expect(vi.mocked(chatCompletion).mock.calls.length).toBeGreaterThan(0)
    expect(vi.mocked(chatCompletion).mock.calls.every(([options]) => options.timeoutMs === 180000)).toBe(true)

    vi.mocked(chatCompletion).mockClear()
    await requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX, timeoutMs: 5000 })
    expect(vi.mocked(chatCompletion).mock.calls.every(([options]) => options.timeoutMs === 5000)).toBe(true)
  })

  it(`校验函数自己抛的普通异常不会被当成网络错误：原样抛出`, async () => {
    const server = makeFetch(({ chunk }) => reply(improve(chunk)))
    vi.mocked(acceptWholeChunk).mockImplementationOnce(() => {
      throw new Error(`校验出错了`)
    })
    await expect(requestWhole(config, request, { fetchImpl: server.fetchImpl, maxChunkChars: CHUNK_MAX })).rejects.toThrow(`校验出错了`)
  })
})
