import { afterAll, describe, expect, it } from 'vitest'
import { completeUpload, reconcileObjects } from '../src/assets'
import { takedownAsset } from '../src/cli/admin'
import { cleanupOnce, purgeOnce } from '../src/jobs'
import { NoopCdnRefresher } from '../src/services'
import { browserHeaders, sessionCookie } from './env'
import { createTestApp } from './helpers'

const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4])

function sha(seed: string) {
  return Buffer.from(seed).toString(`hex`).padEnd(64, `0`).slice(0, 64)
}

async function owner(app: Awaited<ReturnType<typeof createTestApp>>[`app`]) {
  const response = await app.inject({ method: `POST`, url: `/v1/owner`, headers: browserHeaders })
  return sessionCookie(response.headers)
}

const context = await createTestApp()
const rateContext = await createTestApp()

describe(`素材的删除、清除和对账`, () => {
  afterAll(async () => {
    await context.app.close()
    await context.client.close()
  })

  it(`删除一张、清除、下架，并报告对账`, async () => {
    const cookie = await owner(context.app)
    const created = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `封面.png`, mime: `image/png`, size: png.length, sha256: sha(`keep`), width: 4, height: 4 },
    })
    const key = created.json().upload.fields.key as string
    context.storage.put(key, { size: png.length, mime: `image/png`, body: png })
    const done = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${created.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie },
    })
    expect(done.statusCode).toBe(200)

    const removed = await context.app.inject({
      method: `DELETE`,
      url: `/v1/assets/${created.json().assetId}`,
      headers: { ...browserHeaders, cookie },
    })
    expect(removed.statusCode).toBe(200)
    await context.db.query(`update assets set purge_after = now() - interval '1 minute' where public_id = $1`, [created.json().assetId])
    const purged = await purgeOnce(context.db, context.storage, new NoopCdnRefresher())
    expect(purged.purged).toBe(1)

    const again = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `b.png`, mime: `image/png`, size: png.length, sha256: sha(`down`), width: 4, height: 4 },
    })
    const downKey = again.json().upload.fields.key as string
    context.storage.put(downKey, { size: png.length, mime: `image/png`, body: png })
    await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${again.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie },
    })
    const hidden = await takedownAsset(context.db, context.storage, new NoopCdnRefresher(), again.json().assetId)
    expect(hidden.hidden).toBe(true)
    expect(hidden.purged).toBe(1)

    context.storage.put(`u/orphan/2026/09/abcdefghijklmnopqrstuv.png`, { size: 4, mime: `image/png`, body: png })
    const report = await reconcileObjects(context.db, context.storage)
    expect(report.orphans).toContain(`u/orphan/2026/09/abcdefghijklmnopqrstuv.png`)

    const wiped = await context.app.inject({
      method: `DELETE`,
      url: `/v1/owner`,
      headers: { ...browserHeaders, cookie },
      payload: { confirm: `删除` },
    })
    expect(wiped.statusCode).toBe(200)
    const gone = await context.app.inject({ method: `GET`, url: `/v1/owner`, headers: { cookie } })
    expect(gone.json().owner).toBeNull()
  })

  it(`超过 15 分钟的未完成上传会被清掉`, async () => {
    const cookie = await owner(context.app)
    const created = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `c.png`, mime: `image/png`, size: png.length, sha256: sha(`old`), width: 2, height: 2 },
    })
    await context.db.query(`update assets set created_at = now() - interval '20 minutes' where public_id = $1`, [created.json().assetId])
    const cleaned = await cleanupOnce(context.db, context.storage, 15)
    expect(cleaned.removed).toBe(1)
  })

  it(`完成上传使用事务中素材的当前所有者`, async () => {
    const moving = await createTestApp()
    const cookieA = await owner(moving.app)
    const created = await moving.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { fileName: `迁移中.png`, mime: `image/png`, size: png.length, sha256: sha(`moving`), width: 2, height: 2 },
    })
    const assetId = created.json().assetId as string
    const key = created.json().upload.fields.key as string
    moving.storage.put(key, { size: png.length, mime: `image/png`, body: png })
    const before = await moving.db.query<{ user_id: number | string }>(
      `select user_id from assets where public_id = $1`,
      [assetId],
    )
    const sourceId = String(before.rows[0].user_id)
    await owner(moving.app)
    const target = await moving.db.query<{ id: number | string }>(
      `select id from users where id <> $1 order by id desc limit 1`,
      [sourceId],
    )
    const targetId = String(target.rows[0].id)

    await completeUpload(moving.db, moving.storage, {
      async inspect() {
        await moving.db.query(`update assets set user_id = $2 where public_id = $1`, [assetId, targetId])
        return { ok: true }
      },
    }, sourceId, assetId)

    const owners = await moving.db.query<{ id: number | string, storage_bytes: number | string }>(
      `select id, storage_bytes from users where id in ($1, $2) order by id`,
      [sourceId, targetId],
    )
    const storageByOwner = new Map(owners.rows.map(row => [String(row.id), Number(row.storage_bytes)]))
    expect(storageByOwner.get(sourceId)).toBe(0)
    expect(storageByOwner.get(targetId)).toBe(png.length)
    const counted = await moving.db.query<{ user_id: number | string }>(
      `select user_id from upload_counters where user_id in ($1, $2)`,
      [sourceId, targetId],
    )
    expect(counted.rows.map(row => String(row.user_id))).toEqual([targetId])
    await moving.app.close()
    await moving.client.close()
  })

  it(`清除使用事务中素材的当前所有者扣减容量`, async () => {
    const moving = await createTestApp()
    const cookieA = await owner(moving.app)
    const created = await moving.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { fileName: `待清除.png`, mime: `image/png`, size: png.length, sha256: sha(`purge-moving`), width: 2, height: 2 },
    })
    const assetId = created.json().assetId as string
    const key = created.json().upload.fields.key as string
    moving.storage.put(key, { size: png.length, mime: `image/png`, body: png })
    await moving.app.inject({
      method: `POST`,
      url: `/v1/assets/${assetId}/complete`,
      headers: { ...browserHeaders, cookie: cookieA },
    })
    const source = await moving.db.query<{ user_id: number | string }>(
      `select user_id from assets where public_id = $1`,
      [assetId],
    )
    const sourceId = String(source.rows[0].user_id)
    await owner(moving.app)
    const target = await moving.db.query<{ id: number | string }>(
      `select id from users where id <> $1 order by id desc limit 1`,
      [sourceId],
    )
    const targetId = String(target.rows[0].id)
    await moving.app.inject({
      method: `DELETE`,
      url: `/v1/assets/${assetId}`,
      headers: { ...browserHeaders, cookie: cookieA },
    })
    await moving.db.query(`update assets set purge_after = now() - interval '1 minute' where public_id = $1`, [assetId])

    const purged = await purgeOnce(moving.db, {
      head: (...args) => moving.storage.head(...args),
      getRange: (...args) => moving.storage.getRange(...args),
      list: (...args) => moving.storage.list(...args),
      async delete(objectKey) {
        await moving.storage.delete(objectKey)
        await moving.db.query(`update assets set user_id = $2 where public_id = $1`, [assetId, targetId])
        await moving.db.query(`update users set storage_bytes = 0 where id = $1`, [sourceId])
        await moving.db.query(`update users set storage_bytes = $2 where id = $1`, [targetId, png.length])
      },
    }, new NoopCdnRefresher())

    expect(purged.purged).toBe(1)
    const owners = await moving.db.query<{ id: number | string, storage_bytes: number | string }>(
      `select id, storage_bytes from users where id in ($1, $2)`,
      [sourceId, targetId],
    )
    const storageByOwner = new Map(owners.rows.map(row => [String(row.id), Number(row.storage_bytes)]))
    expect(storageByOwner.get(sourceId)).toBe(0)
    expect(storageByOwner.get(targetId)).toBe(0)
    await moving.app.close()
    await moving.client.close()
  })

  it(`不接受的类型会被拒绝`, async () => {
    const cookie = await owner(context.app)
    const response = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `a.webp`, mime: `image/webp`, size: 20, sha256: sha(`webp`), width: 2, height: 2 },
    })
    expect(response.statusCode).toBe(400)
  })
})

describe(`恢复码限流`, () => {
  afterAll(async () => {
    await rateContext.app.close()
    await rateContext.client.close()
  })

  it(`错误恢复码连续失败后会被拦住`, async () => {
    for (let index = 0; index < 5; index += 1) {
      const response = await rateContext.app.inject({
        method: `POST`,
        url: `/v1/owner/restore`,
        headers: browserHeaders,
        payload: { code: `MOBI-00000-00000-00000-0000${index}` },
      })
      expect(response.statusCode).toBe(400)
    }
    const blocked = await rateContext.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: browserHeaders,
      payload: { code: `MOBI-00000-00000-00000-00009` },
    })
    expect(blocked.statusCode).toBe(429)
  })
})
