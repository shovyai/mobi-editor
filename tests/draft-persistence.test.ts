import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe(`浏览器草稿持久存储`, () => {
  it(`并发创建草稿只申请一次`, async () => {
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal(`navigator`, { storage: { persisted: vi.fn().mockResolvedValue(false), persist } })
    const { requestDraftPersistence } = await import('@/utils/draft-persistence')
    expect(await Promise.all([requestDraftPersistence(), requestDraftPersistence()])).toEqual([true, true])
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it(`已经持久化时不重复申请`, async () => {
    const persist = vi.fn()
    vi.stubGlobal(`navigator`, { storage: { persisted: vi.fn().mockResolvedValue(true), persist } })
    const { requestDraftPersistence } = await import('@/utils/draft-persistence')
    expect(await requestDraftPersistence()).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it(`拒绝和异常不阻断草稿保存`, async () => {
    vi.stubGlobal(`navigator`, { storage: { persist: vi.fn().mockRejectedValue(new Error(`denied`)) } })
    const { requestDraftPersistence } = await import('@/utils/draft-persistence')
    expect(await requestDraftPersistence()).toBe(false)
  })

  it(`不支持该 API 时正常返回`, async () => {
    vi.stubGlobal(`navigator`, {})
    const { requestDraftPersistence } = await import('@/utils/draft-persistence')
    expect(await requestDraftPersistence()).toBe(false)
  })
})
