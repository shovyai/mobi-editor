import { describe, expect, it, vi } from 'vitest'
import { batchByChars, requestRewrite } from '@/services/ai/rewrite'
import { BUILTIN_PRESETS } from '@/services/ai/rewrite-presets'

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }
const request = { preset: BUILTIN_PRESETS[0], intensity: `medium` as const, length: `keep` as const, extra: ``, title: `标题` }

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

function inputOf(init?: RequestInit): string[] {
  const user = JSON.parse(init!.body as string).messages[1].content as string
  return JSON.parse(user.split(`\n`).slice(2).join(`\n`)) as string[]
}

/** 遵守 signal 的挂起请求：被取消时按 fetch 的习惯 reject AbortError */
function hangUntilAborted(signal: AbortSignal): Promise<Response> {
  return new Promise<Response>((_resolve, reject) => {
    const fail = () => reject(new DOMException(`aborted`, `AbortError`))
    if (signal.aborted)
      fail()
    else
      signal.addEventListener(`abort`, fail, { once: true })
  })
}

describe(`batchByChars`, () => {
  it(`按字数分批，单段超长也独占一批`, () => {
    expect(batchByChars([`aaaa`, `bbbb`, `cccc`], 8)).toEqual([[0, 1], [2]])
    expect(batchByChars([`a`.repeat(20), `b`], 8)).toEqual([[0], [1]])
    expect(batchByChars([], 8)).toEqual([])
  })
})

describe(`requestRewrite`, () => {
  it(`按批请求并汇报进度；某一批输出坏了只影响那一批`, async () => {
    const units = [`甲`.repeat(10), `乙`.repeat(10), `丙`.repeat(10)]
    let call = 0
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      call += 1
      return call === 2 ? reply(`坏掉的输出`) : reply(JSON.stringify(inputOf(init).map(text => `${text}改`)))
    })
    const progress: Array<[number, number]> = []
    const outcome = await requestRewrite(config, { ...request, units }, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      maxBatchChars: 12,
      onProgress: (done, total) => progress.push([done, total]),
    })
    expect(outcome.failedBatches).toBe(1)
    expect(outcome.results.filter(item => item === null)).toHaveLength(1)
    expect(outcome.results.filter(item => item?.endsWith(`改`))).toHaveLength(2)
    expect(outcome).toMatchObject({ doneBatches: 3, totalBatches: 3, fatal: null })
    expect(progress[0]).toEqual([0, 3])
    expect(progress[progress.length - 1]).toEqual([3, 3])
  })

  it(`请求里带任务代号和文章标题`, async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => reply(JSON.stringify(inputOf(init))))
    await requestRewrite(config, { ...request, units: [`甲`] }, { fetchImpl: fetchImpl as unknown as typeof fetch })
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.messages[0].content).toContain(`任务代号：rewrite`)
    expect(body.messages[1].content.split(`\n`)[0]).toBe(`文章标题：标题`)
  })

  it(`鉴权失败记在 fatal 里，不抛出`, async () => {
    const fetchImpl = vi.fn(async () => new Response(`{}`, { status: 401 }))
    const outcome = await requestRewrite(config, { ...request, units: [`甲`] }, { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(outcome.fatal?.kind).toBe(`auth`)
    expect(outcome.results).toEqual([null])
    expect(outcome.doneBatches).toBe(0)
  })

  it(`致命错误之前完成的批次保留`, async () => {
    const units = [`甲`.repeat(10), `乙`.repeat(10), `丙`.repeat(10)]
    let call = 0
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      call += 1
      return call === 1 ? reply(JSON.stringify(inputOf(init).map(text => `${text}改`))) : new Response(`{}`, { status: 429 })
    })
    const outcome = await requestRewrite(config, { ...request, units }, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBatchChars: 10 })
    expect(outcome.fatal?.kind).toBe(`quota`)
    expect(outcome.results[0]?.endsWith(`改`)).toBe(true)
  })

  it(`外部取消：fatal 是 aborted`, async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(async () => reply(`[]`))
    const outcome = await requestRewrite(config, { ...request, units: [`甲`] }, { fetchImpl: fetchImpl as unknown as typeof fetch, signal: controller.signal })
    expect(outcome.fatal?.kind).toBe(`aborted`)
  })

  it(`批内多单元：改写结果按位置对回原序号`, async () => {
    const units = [`苹果`, `香蕉橙`, `葡萄干干`, `西瓜`, `柠檬茶茶茶`]
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => reply(JSON.stringify(inputOf(init).map(text => `${text}改`))))
    const outcome = await requestRewrite(config, { ...request, units }, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBatchChars: 8 })
    expect(outcome.totalBatches).toBeGreaterThan(1)
    expect(outcome.results).toEqual([`苹果改`, `香蕉橙改`, `葡萄干干改`, `西瓜改`, `柠檬茶茶茶改`])
  })

  it(`并发上限是 2`, async () => {
    const units = [`甲`.repeat(10), `乙`.repeat(10), `丙`.repeat(10), `丁`.repeat(10)]
    let inFlight = 0
    let peak = 0
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise(resolve => setTimeout(resolve, 5))
      inFlight -= 1
      return reply(JSON.stringify(inputOf(init)))
    })
    const outcome = await requestRewrite(config, { ...request, units }, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBatchChars: 10 })
    expect(outcome.totalBatches).toBe(4)
    expect(outcome.doneBatches).toBe(4)
    expect(peak).toBe(2)
  })

  it(`遵守 signal 的请求下，fatal 保留最初的错误而不是 aborted`, async () => {
    const units = [`甲`.repeat(10), `乙`.repeat(10)]
    let call = 0
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      call += 1
      if (call === 1)
        return new Promise<Response>(resolve => setTimeout(() => resolve(new Response(`{}`, { status: 401 })), 5))
      return hangUntilAborted(init!.signal!)
    })
    const outcome = await requestRewrite(config, { ...request, units }, { fetchImpl: fetchImpl as unknown as typeof fetch, maxBatchChars: 10 })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(outcome.fatal?.kind).toBe(`auth`)
  })

  it(`请求进行中被外部取消：fatal 是 aborted，已完成的批次保留`, async () => {
    const units = [`甲`.repeat(10), `乙`.repeat(10)]
    const controller = new AbortController()
    let call = 0
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      call += 1
      if (call === 1)
        return new Promise<Response>(resolve => setTimeout(() => resolve(reply(JSON.stringify(inputOf(init).map(text => `${text}改`)))), 5))
      return hangUntilAborted(init!.signal!)
    })
    const outcome = await requestRewrite(config, { ...request, units }, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      maxBatchChars: 10,
      signal: controller.signal,
      onProgress: (done) => {
        if (done === 1)
          controller.abort()
      },
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(outcome.fatal?.kind).toBe(`aborted`)
    expect(outcome.results[0]?.endsWith(`改`)).toBe(true)
    expect(outcome.results[1]).toBeNull()
    expect(outcome.doneBatches).toBe(1)
  })

  it(`结束后移除外部 signal 上的监听器`, async () => {
    const controller = new AbortController()
    const add = vi.spyOn(controller.signal, `addEventListener`)
    const remove = vi.spyOn(controller.signal, `removeEventListener`)
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => reply(JSON.stringify(inputOf(init))))
    await requestRewrite(config, { ...request, units: [`甲`] }, { fetchImpl: fetchImpl as unknown as typeof fetch, signal: controller.signal })
    const added = add.mock.calls.filter(call => call[0] === `abort`).map(call => call[1])
    const removed = remove.mock.calls.filter(call => call[0] === `abort`).map(call => call[1])
    expect(added.length).toBeGreaterThan(0)
    for (const handler of added)
      expect(removed).toContain(handler)
  })
})
