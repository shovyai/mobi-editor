import type { Db } from '../src/db'
import { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { purgeDeleted } from '../src/assets'
import { NoopCdnRefresher } from '../src/cdn'
import { takedownAsset } from '../src/cli/admin'
import { migrateUp, wrapPglite } from '../src/db'
import { refreshCdnOnce } from '../src/jobs'
import { createMemoryStorage } from '../src/storage'

describe(`清除与下架的 CDN 后备`, () => {
  let client: PGlite
  let db: Db
  let storage: ReturnType<typeof createMemoryStorage>
  let sequence = 0

  beforeEach(async () => {
    client = new PGlite()
    db = wrapPglite(client)
    await migrateUp(db)
    storage = createMemoryStorage()
  })

  afterEach(async () => {
    await client.close()
  })

  async function asset(status: `ready` | `deleted`, due = false) {
    sequence += 1
    const slug = `cdn-flow-${sequence}`
    const url = `https://img.example.com/${slug}.png`
    const key = `u/${slug}/a.png`
    const owner = await db.query<{ id: number }>(
      `insert into users (public_slug, storage_bytes) values ($1, 4) returning id`,
      [slug],
    )
    await db.query(
      `insert into assets (
         public_id, user_id, object_key, url, file_name, mime, size_bytes, status, deleted_at, purge_after
       ) values ($1, $2, $3, $4, 'a.png', 'image/png', 4, $5, $6, $7)`,
      [slug, owner.rows[0].id, key, url, status, status === `deleted` ? new Date().toISOString() : null, due ? new Date(0).toISOString() : null],
    )
    storage.put(key, { size: 4, mime: `image/png`, body: Buffer.from(`test`) })
    return { publicId: slug, url, key }
  }

  it(`清除只入队，由定时任务刷新并在失败时持久重试`, async () => {
    const row = await asset(`deleted`, true)
    const refresh = vi.fn().mockRejectedValue(new Error(`offline`))
    const result = await purgeDeleted(db, storage, { refresh })

    expect(result).toEqual({ purged: 1, refreshAccepted: 0 })
    expect(refresh).not.toHaveBeenCalled()
    expect(await storage.head(row.key)).toBeNull()
    const pending = await db.query<{ attempts: number }>(`select attempts from cdn_refresh_queue where url = $1`, [row.url])
    expect(pending.rows[0].attempts).toBe(0)
    await refreshCdnOnce(db, { refresh })
    const queued = await db.query<{ attempts: number }>(`select attempts from cdn_refresh_queue where url = $1`, [row.url])
    expect(queued.rows[0].attempts).toBe(1)
  })

  it(`存储删除完成前队列不可见，完成后才可供 CDN 任务领取`, async () => {
    const row = await asset(`deleted`, true)
    let release: (() => void) | undefined
    const waiting = new Promise<void>((resolve) => { release = resolve })
    const deletionStarted = vi.fn()
    const delayedStorage = {
      ...storage,
      async delete(key: string) {
        deletionStarted()
        await waiting
        await storage.delete(key)
      },
    }
    const purging = purgeDeleted(db, delayedStorage, new NoopCdnRefresher())
    await vi.waitFor(() => expect(deletionStarted).toHaveBeenCalledTimes(1))
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(0)
    release?.()
    expect((await purging).purged).toBe(1)
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(1)
  })

  it(`存储删除后入队失败会保留未清除状态，允许下次重试`, async () => {
    const row = await asset(`deleted`, true)
    await db.exec(`drop table cdn_refresh_queue`)

    await expect(purgeDeleted(db, storage, { refresh: vi.fn() })).rejects.toThrow()
    expect(await storage.head(row.key)).toBeNull()
    const status = await db.query<{ purged_at: string | null }>(`select purged_at from assets where public_id = $1`, [row.publicId])
    expect(status.rows[0].purged_at).toBeNull()
  })

  it(`admin 下架对象删除失败时不报告已隐藏或已刷新`, async () => {
    const row = await asset(`ready`)
    const refresh = vi.fn()
    const failingStorage = {
      ...storage,
      delete: vi.fn().mockRejectedValue(new Error(`storage offline`)),
    }

    await expect(takedownAsset(db, failingStorage, { refresh }, row.publicId)).rejects.toThrow(`下架未完成`)
    expect(await storage.head(row.key)).not.toBeNull()
    expect(refresh).not.toHaveBeenCalled()
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(0)
  })

  it(`admin 下架已清除但等待 CDN 重试时仍可再次即时刷新`, async () => {
    const row = await asset(`ready`)
    const refresh = vi.fn().mockRejectedValueOnce(new Error(`offline`)).mockResolvedValue(undefined)
    const first = await takedownAsset(db, storage, { refresh }, row.publicId)
    expect(first).toMatchObject({ hidden: true, purged: 1, accepted: false })
    const second = await takedownAsset(db, storage, { refresh }, row.publicId)
    expect(second).toMatchObject({ hidden: true, purged: 0, accepted: true })
    expect(refresh).toHaveBeenCalledTimes(2)
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(0)
  })

  it(`admin 下架当场刷新成功并返回 accepted`, async () => {
    const row = await asset(`ready`)
    const refresh = vi.fn().mockResolvedValue(undefined)

    const result = await takedownAsset(db, storage, { refresh }, row.publicId)

    expect(result).toMatchObject({ hidden: true, purged: 1, accepted: true })
    expect(refresh).toHaveBeenCalledWith([row.url])
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(0)
  })

  it(`admin 在刷新关闭时保留队列并返回未接受`, async () => {
    const row = await asset(`ready`)

    const result = await takedownAsset(db, storage, new NoopCdnRefresher(), row.publicId)

    expect(result).toMatchObject({ hidden: true, purged: 1, accepted: false })
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(1)
  })

  it(`admin 下架立即重试同 URL 的延迟队列项`, async () => {
    const row = await asset(`ready`)
    const refresh = vi.fn().mockResolvedValue(undefined)
    await db.query(
      `insert into cdn_refresh_queue (url, attempts, next_at) values ($1, 2, '2030-01-01T00:00:00Z')`,
      [row.url],
    )

    const result = await takedownAsset(db, storage, { refresh }, row.publicId)

    expect(result).toMatchObject({ hidden: true, purged: 1, accepted: true })
    expect(refresh).toHaveBeenCalledWith([row.url])
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(0)
  })

  it(`admin 当场刷新失败时返回未接受并保留队列`, async () => {
    const row = await asset(`ready`)

    const result = await takedownAsset(db, storage, { refresh: vi.fn().mockRejectedValue(new Error(`offline`)) }, row.publicId)

    expect(result).toMatchObject({ hidden: true, purged: 1, accepted: false })
    expect((await db.query(`select url from cdn_refresh_queue where url = $1`, [row.url])).rows).toHaveLength(1)
  })
})
