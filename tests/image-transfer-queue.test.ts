import { describe, expect, it, vi } from 'vitest'
import { createTransferQueue } from '../apps/web/src/services/images/transfer-queue'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function coded(code: string) {
  return Object.assign(new Error(`x`), { code })
}

describe(`转存队列`, () => {
  it(`成功后回调新地址，状态变 done`, async () => {
    const onDone = vi.fn()
    const queue = createTransferQueue({ store: async url => `${url}#stored`, onDone })
    queue.enqueue(`https://a.com/1.png`)
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`pending`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `done`, next: `https://a.com/1.png#stored` })
    expect(onDone).toHaveBeenCalledWith(`https://a.com/1.png`, `https://a.com/1.png#stored`)
  })

  it(`同一地址只处理一次`, async () => {
    const store = vi.fn(async (url: string) => `${url}#s`)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
  })

  it(`处理中再次入队同一地址，不会并发处理两次`, async () => {
    const gate = deferred<string>()
    const store = vi.fn(() => gate.promise)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`running`)
    queue.enqueue(`https://a.com/1.png`)
    gate.resolve(`ok`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
  })

  it(`最多同时 3 张`, async () => {
    const gates = Array.from({ length: 5 }, () => deferred<string>())
    let running = 0
    let peak = 0
    let index = 0
    const queue = createTransferQueue({
      store: async () => {
        running += 1
        peak = Math.max(peak, running)
        const gate = gates[index++]
        const value = await gate.promise
        running -= 1
        return value
      },
      onDone: () => {},
    })
    for (let i = 0; i < 5; i += 1)
      queue.enqueue(`https://a.com/${i}.png`)
    await Promise.resolve()
    expect(peak).toBe(3)
    gates.forEach((gate, i) => gate.resolve(`ok${i}`))
    await queue.idle()
    expect(peak).toBe(3)
  })

  it(`一张完成后空出的名额立刻给排队的下一张`, async () => {
    const gates = Array.from({ length: 4 }, () => deferred<string>())
    const started: string[] = []
    const queue = createTransferQueue({
      store: (url) => {
        started.push(url)
        return gates[started.length - 1].promise
      },
      onDone: () => {},
    })
    for (let i = 0; i < 4; i += 1)
      queue.enqueue(`https://a.com/${i}.png`)
    await Promise.resolve()
    expect(started).toHaveLength(3)
    gates[0].resolve(`ok`)
    await vi.waitFor(() => expect(started).toHaveLength(4))
    gates.forEach(gate => gate.resolve(`ok`))
    await queue.idle()
  })

  it(`临时错误自动重试一次，仍失败标 failed 并记错误码`, async () => {
    const store = vi.fn(async () => {
      throw coded(`TIMEOUT`)
    })
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(2)
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `TIMEOUT` })
  })

  it(`重试成功就标 done，不留下失败痕迹`, async () => {
    const store = vi.fn()
      .mockRejectedValueOnce(coded(`NETWORK`))
      .mockResolvedValueOnce(`https://space/1.png`)
    const onDone = vi.fn()
    const queue = createTransferQueue({ store, onDone })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(2)
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `done`, next: `https://space/1.png` })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it(`永久错误不重试`, async () => {
    const store = vi.fn(async () => {
      throw coded(`FETCH_FORBIDDEN`)
    })
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `FETCH_FORBIDDEN` })
  })

  it.each([`HEIC`, `UNSUPPORTED`, `QUOTA_DAILY`, `QUOTA_DAILY_BYTES`, `QUOTA_IP`, `QUOTA_STORAGE`, `UPLOADS_PAUSED`, `SKIPPED`])(`%s 重试也没用，只试一次`, async (code) => {
    const store = vi.fn(async () => {
      throw coded(code)
    })
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code })
  })

  it(`重试期间占着同一个名额，不会超过并发上限`, async () => {
    let running = 0
    let peak = 0
    const calls = new Map<string, number>()
    const queue = createTransferQueue({
      store: async (url) => {
        running += 1
        peak = Math.max(peak, running)
        await Promise.resolve()
        running -= 1
        const n = (calls.get(url) ?? 0) + 1
        calls.set(url, n)
        if (n === 1)
          throw coded(`TIMEOUT`)
        return `${url}#s`
      },
      onDone: () => {},
    })
    for (let i = 0; i < 6; i += 1)
      queue.enqueue(`https://a.com/${i}.png`)
    await queue.idle()
    expect(peak).toBeLessThanOrEqual(3)
    expect(queue.summary()).toEqual({ pending: 0, failed: 0, done: 6 })
  })

  it(`没有错误码的异常也变成失败状态，并继续处理后面的图`, async () => {
    const store = vi.fn(async (url: string) => {
      if (url.endsWith(`/bad.png`))
        throw new TypeError(`boom`)
      return `${url}#s`
    })
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/bad.png`)
    queue.enqueue(`https://a.com/good.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/bad.png`)).toMatchObject({ status: `failed`, code: `UPLOAD_FAILED`, message: `boom` })
    expect(queue.get(`https://a.com/good.png`)?.status).toBe(`done`)
  })

  it.each([[null], [undefined], [`字符串`], [42]])(`抛出非 Error 的值 %s 也不会卡住队列`, async (thrown) => {
    const queue = createTransferQueue({
      store: async () => {
        throw thrown
      },
      onDone: () => {},
    })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `UPLOAD_FAILED` })
  })

  it(`store 同步抛错也按失败处理`, async () => {
    const queue = createTransferQueue({
      store: () => {
        throw coded(`NOT_IMAGE`)
      },
      onDone: () => {},
    })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `NOT_IMAGE` })
  })

  it(`onDone 抛错时标 failed，名额释放，后面的图照常处理`, async () => {
    const onDone = vi.fn((url: string) => {
      if (url.endsWith(`/1.png`))
        throw new Error(`替换失败`)
    })
    const queue = createTransferQueue({ store: async url => `${url}#s`, onDone })
    queue.enqueue(`https://a.com/1.png`)
    queue.enqueue(`https://a.com/2.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `UPLOAD_FAILED`, message: `替换失败` })
    expect(queue.get(`https://a.com/2.png`)?.status).toBe(`done`)
  })

  it(`retry 让失败的图重新排队`, async () => {
    let fail = true
    const queue = createTransferQueue({
      store: async (url) => {
        if (fail)
          throw Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` })
        return `${url}#s`
      },
      onDone: () => {},
    })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    fail = false
    queue.retry(`https://a.com/1.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`done`)
  })

  it(`retry 对没失败的图无效`, async () => {
    const store = vi.fn(async (url: string) => `${url}#s`)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.retry(`https://a.com/none.png`)
    expect(queue.get(`https://a.com/none.png`)).toBeUndefined()
    queue.enqueue(`https://a.com/1.png`)
    queue.retry(`https://a.com/1.png`)
    await queue.idle()
    queue.retry(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
  })

  it(`summary 统计各状态数量，变化时通知`, async () => {
    const onChange = vi.fn()
    const queue = createTransferQueue({ store: async url => url, onDone: () => {}, onChange })
    queue.enqueue(`https://a.com/1.png`)
    expect(queue.summary()).toEqual({ pending: 1, failed: 0, done: 0 })
    await queue.idle()
    expect(queue.summary()).toEqual({ pending: 0, failed: 0, done: 1 })
    expect(onChange).toHaveBeenCalled()
  })

  it(`处理中的图算在 pending 里`, async () => {
    const gate = deferred<string>()
    const queue = createTransferQueue({ store: () => gate.promise, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`running`)
    expect(queue.summary()).toEqual({ pending: 1, failed: 0, done: 0 })
    gate.resolve(`x`)
    await queue.idle()
  })

  it(`forget 之后不再回调，也不再计数`, async () => {
    const gate = deferred<string>()
    const onDone = vi.fn()
    const queue = createTransferQueue({ store: () => gate.promise, onDone })
    queue.enqueue(`https://a.com/1.png`)
    queue.forget(`https://a.com/1.png`)
    gate.resolve(`x`)
    await queue.idle()
    expect(onDone).not.toHaveBeenCalled()
    expect(queue.summary()).toEqual({ pending: 0, failed: 0, done: 0 })
  })

  it(`处理中被 forget，下载成功的结果也不再回调`, async () => {
    const gate = deferred<string>()
    const onDone = vi.fn()
    const queue = createTransferQueue({ store: () => gate.promise, onDone })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    queue.forget(`https://a.com/1.png`)
    gate.resolve(`https://space/1.png`)
    await queue.idle()
    expect(onDone).not.toHaveBeenCalled()
    expect(queue.get(`https://a.com/1.png`)).toBeUndefined()
  })

  it(`处理中被 forget，结果丢弃，失败也不会冒出来`, async () => {
    const gate = deferred<string>()
    const onDone = vi.fn()
    const queue = createTransferQueue({ store: () => gate.promise, onDone })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    queue.forget(`https://a.com/1.png`)
    gate.reject(coded(`FETCH_FORBIDDEN`))
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toBeUndefined()
    expect(queue.summary()).toEqual({ pending: 0, failed: 0, done: 0 })
    expect(onDone).not.toHaveBeenCalled()
  })

  it(`排队中还没开始就被 forget，不会去下载`, async () => {
    const gates = Array.from({ length: 3 }, () => deferred<string>())
    const store = vi.fn((url: string) => {
      const index = Number(url.match(/(\d)\.png/)![1])
      return (gates[index] ?? deferred<string>()).promise
    })
    const queue = createTransferQueue({ store, onDone: () => {} })
    for (let i = 0; i < 4; i += 1)
      queue.enqueue(`https://a.com/${i}.png`)
    await Promise.resolve()
    expect(store).toHaveBeenCalledTimes(3)
    queue.forget(`https://a.com/3.png`)
    gates.forEach(gate => gate.resolve(`ok`))
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(3)
    expect(queue.get(`https://a.com/3.png`)).toBeUndefined()
  })

  it(`入队后同步 forget，不会去下载`, async () => {
    const store = vi.fn(async (url: string) => url)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    queue.forget(`https://a.com/1.png`)
    await queue.idle()
    await Promise.resolve()
    expect(store).not.toHaveBeenCalled()
  })

  it(`第一次失败后被 forget，不会再发起自动重试`, async () => {
    const first = deferred<string>()
    const store = vi.fn(() => first.promise)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    queue.forget(`https://a.com/1.png`)
    first.reject(coded(`TIMEOUT`))
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(1)
  })

  it(`处理中被 forget 又重新入队，旧结果丢弃，按新一轮处理`, async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const store = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const onDone = vi.fn()
    const queue = createTransferQueue({ store, onDone })
    queue.enqueue(`https://a.com/1.png`)
    await Promise.resolve()
    queue.forget(`https://a.com/1.png`)
    queue.enqueue(`https://a.com/1.png`)
    first.resolve(`stale`)
    await vi.waitFor(() => expect(store).toHaveBeenCalledTimes(2))
    expect(onDone).not.toHaveBeenCalled()
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`running`)
    second.resolve(`fresh`)
    await queue.idle()
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith(`https://a.com/1.png`, `fresh`)
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `done`, next: `fresh` })
  })

  it(`forget 已存好的图后可以再次入队`, async () => {
    const store = vi.fn(async (url: string) => `${url}#s`)
    const queue = createTransferQueue({ store, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    queue.forget(`https://a.com/1.png`)
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(2)
  })

  it(`idle 在队列空闲时立刻返回，多个等待者都会被唤醒`, async () => {
    const queue = createTransferQueue({ store: async url => url, onDone: () => {} })
    await queue.idle()
    queue.enqueue(`https://a.com/1.png`)
    await Promise.all([queue.idle(), queue.idle()])
    expect(queue.get(`https://a.com/1.png`)?.status).toBe(`done`)
  })

  it(`entries 返回当前全部条目`, async () => {
    const queue = createTransferQueue({ store: async url => `${url}#s`, onDone: () => {} })
    queue.enqueue(`https://a.com/1.png`)
    queue.enqueue(`https://a.com/2.png`)
    await queue.idle()
    expect(queue.entries().map(([url]) => url)).toEqual([`https://a.com/1.png`, `https://a.com/2.png`])
  })

  it(`最终没存好时 onFailed 只调用一次，且只给错误码；自动重试成功则不调用`, async () => {
    const onFailed = vi.fn()
    const store = vi.fn().mockRejectedValue(coded(`NETWORK`))
    const queue = createTransferQueue({ store, onDone: () => {}, onFailed })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(store).toHaveBeenCalledTimes(2)
    expect(onFailed).toHaveBeenCalledTimes(1)
    expect(onFailed).toHaveBeenCalledWith(`https://a.com/1.png`, `NETWORK`)

    const recovered = vi.fn()
    const flaky = vi.fn().mockRejectedValueOnce(coded(`NETWORK`)).mockResolvedValueOnce(`https://img/x.png`)
    const second = createTransferQueue({ store: flaky, onDone: () => {}, onFailed: recovered })
    second.enqueue(`https://a.com/2.png`)
    await second.idle()
    expect(recovered).not.toHaveBeenCalled()
  })

  it(`onFailed 里抛错不影响队列状态`, async () => {
    const queue = createTransferQueue({
      store: vi.fn().mockRejectedValue(coded(`FETCH_FORBIDDEN`)),
      onDone: () => {},
      onFailed: () => {
        throw new Error(`boom`)
      },
    })
    queue.enqueue(`https://a.com/1.png`)
    await queue.idle()
    expect(queue.get(`https://a.com/1.png`)).toMatchObject({ status: `failed`, code: `FETCH_FORBIDDEN` })
  })
})
