import type { Db } from '../src/db'
import { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NoopCdnRefresher } from '../src/cdn'
import { enqueueCdnRefresh, processCdnRefreshQueue } from '../src/cdn-queue'
import { migrateUp, wrapPglite } from '../src/db'

describe(`cdn 刷新队列`, () => {
  let client: PGlite
  let db: Db

  beforeEach(async () => {
    client = new PGlite()
    db = wrapPglite(client)
    await migrateUp(db)
  })

  afterEach(async () => {
    await client.close()
  })

  it(`关闭刷新时保留队列项和尝试次数，等待开启后再发送`, async () => {
    const url = `https://img.example.com/disabled.png`
    await enqueueCdnRefresh(db, url)

    const result = await processCdnRefreshQueue(db, new NoopCdnRefresher())

    expect(result).toEqual({ claimed: 0, refreshed: 0, failed: 0, abandoned: 0 })
    const queued = await db.query<{ attempts: number }>(`select attempts from cdn_refresh_queue where url = $1`, [url])
    expect(queued.rows).toEqual([{ attempts: 0 }])
  })

  it(`重复入队保留已有的失败状态`, async () => {
    const url = `https://img.example.com/a.png`
    await enqueueCdnRefresh(db, url)
    await db.query(
      `update cdn_refresh_queue set attempts = 3, last_error = 'temporary', next_at = '2030-01-01T00:00:00Z' where url = $1`,
      [url],
    )

    await enqueueCdnRefresh(db, url)

    const queued = await db.query<{ attempts: number, last_error: string, next_at: string }>(
      `select attempts, last_error, next_at from cdn_refresh_queue where url = $1`,
      [url],
    )
    expect(queued.rows[0]).toMatchObject({ attempts: 3, last_error: `temporary` })
    expect(new Date(queued.rows[0].next_at).toISOString()).toBe(`2030-01-01T00:00:00.000Z`)
  })

  it(`失败依次退避 1m、5m、30m、2h，之后每天一次，并在第 10 次放弃`, async () => {
    const url = `https://img.example.com/retry.png`
    const refresh = vi.fn().mockRejectedValue(new Error(`secret URL must not reach logs`))
    const delays = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000, 24 * 60 * 60_000]
    let now = new Date(`2026-01-01T00:00:00Z`)
    await enqueueCdnRefresh(db, url, now)

    for (let attempt = 1; attempt <= 9; attempt += 1) {
      const result = await processCdnRefreshQueue(db, { refresh }, { now, limit: 1 })
      expect(result).toEqual({ claimed: 1, refreshed: 0, failed: 1, abandoned: 0 })
      const queued = await db.query<{ attempts: number, next_at: string }>(
        `select attempts, next_at from cdn_refresh_queue where url = $1`,
        [url],
      )
      expect(queued.rows[0].attempts).toBe(attempt)
      const expectedDelay = delays[Math.min(attempt - 1, delays.length - 1)]
      expect(new Date(queued.rows[0].next_at).getTime()).toBe(now.getTime() + expectedDelay)
      now = new Date(now.getTime() + expectedDelay)
    }

    const last = await processCdnRefreshQueue(db, { refresh }, { now, limit: 1 })
    expect(last).toEqual({ claimed: 1, refreshed: 0, failed: 1, abandoned: 1 })
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [url])).rows).toHaveLength(0)
  })

  it(`成功删除队列项并更新匹配素材的刷新时间`, async () => {
    const url = `https://img.example.com/success.png`
    const now = new Date(`2026-02-03T04:05:06Z`)
    const owner = await db.query<{ id: number }>(
      `insert into users (public_slug) values ('cdn-owner') returning id`,
    )
    await db.query(
      `insert into assets (public_id, user_id, object_key, url, file_name, mime, size_bytes, status)
       values ('cdn-asset', $1, 'u/cdn-owner/a.png', $2, 'a.png', 'image/png', 1, 'deleted')`,
      [owner.rows[0].id, url],
    )
    await enqueueCdnRefresh(db, url, now)

    const result = await processCdnRefreshQueue(db, { refresh: vi.fn().mockResolvedValue(undefined) }, { now })

    expect(result).toEqual({ claimed: 1, refreshed: 1, failed: 0, abandoned: 0 })
    expect((await db.query(`select url from cdn_refresh_queue`)).rows).toHaveLength(0)
    const asset = await db.query<{ cdn_refreshed_at: string }>(`select cdn_refreshed_at from assets where url = $1`, [url])
    expect(new Date(asset.rows[0].cdn_refreshed_at).toISOString()).toBe(now.toISOString())
  })

  it(`并发 worker 不会重复处理同一个 URL`, async () => {
    const url = `https://img.example.com/concurrent.png`
    const now = new Date(`2026-03-01T00:00:00Z`)
    await enqueueCdnRefresh(db, url, now)
    let release: (() => void) | undefined
    const waiting = new Promise<void>((resolve) => {
      release = resolve
    })
    const refresh = vi.fn(async () => waiting)

    const first = processCdnRefreshQueue(db, { refresh }, { now })
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    const second = processCdnRefreshQueue(db, { refresh }, { now })
    release?.()
    const results = await Promise.all([first, second])

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(results.map(result => result.claimed).sort()).toEqual([0, 1])
  })
})
