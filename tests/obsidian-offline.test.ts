import { describe, expect, it, vi } from 'vitest'
import { pickPort, startOfflineServer } from '../apps/obsidian/src/offline'

function listenError(code: string) {
  return Object.assign(new Error(code), { code })
}

describe(`选端口`, () => {
  it(`优先用设置里存下的端口`, async () => {
    const listen = vi.fn(async (port: number) => ({ port, close: async () => {} }))
    const result = await pickPort({ saved: 41234, random: () => 50000, listen })
    expect(result).toMatchObject({ port: 41234, changed: false })
    expect(listen).toHaveBeenCalledTimes(1)
  })

  it(`没存过端口时随机选一个，不算「变了」`, async () => {
    const listen = vi.fn(async (port: number) => ({ port, close: async () => {} }))
    const result = await pickPort({ saved: 0, random: () => 0, listen })
    expect(result.port).toBe(49152)
    expect(result.changed).toBe(false)
  })

  it(`存下的端口被占用：换端口并标记 changed`, async () => {
    const listen = vi.fn(async (port: number) => {
      if (port === 41234)
        throw listenError(`EADDRINUSE`)
      return { port, close: async () => {} }
    })
    const result = await pickPort({ saved: 41234, random: () => 0.5, listen })
    expect(result.port).not.toBe(41234)
    expect(result.changed).toBe(true)
  })

  it(`连续被占用最多重试 10 次后抛错`, async () => {
    const listen = vi.fn(async () => { throw listenError(`EADDRINUSE`) })
    await expect(pickPort({ saved: 0, random: () => 0.5, listen })).rejects.toMatchObject({ code: `EADDRINUSE` })
    expect(listen).toHaveBeenCalledTimes(10)
  })

  it(`非端口占用的错误直接抛出，不重试`, async () => {
    const listen = vi.fn(async () => { throw listenError(`EACCES`) })
    await expect(pickPort({ saved: 0, random: () => 0.5, listen })).rejects.toMatchObject({ code: `EACCES` })
    expect(listen).toHaveBeenCalledTimes(1)
  })
})

describe(`启动离线服务`, () => {
  it(`端口变了就保存新端口并给出提示文案`, async () => {
    const save = vi.fn(async () => {})
    const listen = vi.fn(async (port: number) => {
      if (port === 41234)
        throw listenError(`EADDRINUSE`)
      return { port, close: async () => {} }
    })
    const result = await startOfflineServer({ saved: 41234, random: () => 0.5, listen, save })
    expect(save).toHaveBeenCalledWith(result.port)
    expect(result.notice).toContain(`41234`)
    expect(result.notice).toContain(`离线端口`)
  })

  it(`端口没变不保存也没有提示`, async () => {
    const save = vi.fn(async () => {})
    const listen = vi.fn(async (port: number) => ({ port, close: async () => {} }))
    const result = await startOfflineServer({ saved: 41234, random: () => 0.5, listen, save })
    expect(save).not.toHaveBeenCalled()
    expect(result.notice).toBeNull()
  })

  it(`第一次选端口要保存`, async () => {
    const save = vi.fn(async () => {})
    const listen = vi.fn(async (port: number) => ({ port, close: async () => {} }))
    const result = await startOfflineServer({ saved: 0, random: () => 0, listen, save })
    expect(save).toHaveBeenCalledWith(result.port)
    expect(result.notice).toBeNull()
  })
})
