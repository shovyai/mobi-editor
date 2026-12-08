import type { Db } from '../src/db'
import type { ObjectStorage } from '../src/storage'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startJobLoops } from '../src/jobs'

describe(`后台任务计时器`, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it(`每五分钟安排一次 CDN 刷新队列`, () => {
    const intervals: number[] = []
    vi.spyOn(globalThis, `setInterval`).mockImplementation(((handler: (...args: unknown[]) => void, timeout?: number) => {
      void handler
      intervals.push(timeout ?? 0)
      return 1 as unknown as ReturnType<typeof setInterval>
    }) as typeof setInterval)
    vi.spyOn(globalThis, `clearInterval`).mockImplementation(() => undefined)

    const stop = startJobLoops({
      db: {} as Db,
      storage: {} as ObjectStorage,
      cdn: { refresh: vi.fn() },
      cleanupIntervalMs: 600_000,
      purgeIntervalMs: 3_600_000,
      onError: vi.fn(),
    })

    expect(intervals).toContain(5 * 60_000)
    expect(intervals).toHaveLength(3)
    stop()
  })
})
