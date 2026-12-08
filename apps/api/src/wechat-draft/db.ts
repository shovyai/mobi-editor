import type { Db } from '../db'
import { createHash } from 'node:crypto'

export function hashAppId(appid: string) {
  return createHash(`sha256`).update(appid).digest(`hex`)
}

export function sha256(bytes: Buffer) {
  return createHash(`sha256`).update(bytes).digest(`hex`)
}

function asCount(value: unknown) {
  const count = Number(value ?? 0)
  return Number.isFinite(count) ? count : 0
}

export async function countPushes(db: Db, ownerId: string, since: Date, appidHash?: string) {
  const params: unknown[] = [ownerId, since.toISOString()]
  let sql = `select count(*)::int as count from wx_push_log where owner_id = $1 and at >= $2`
  if (appidHash) {
    params.push(appidHash)
    sql += ` and appid_hash = $3`
  }
  const result = await db.query<{ count: number | string }>(sql, params)
  return asCount(result.rows[0]?.count)
}

export async function countAppPushes(db: Db, appidHash: string, since: Date) {
  const result = await db.query<{ count: number | string }>(
    `select count(*)::int as count from wx_push_log where appid_hash = $1 and at >= $2`,
    [appidHash, since.toISOString()],
  )
  return asCount(result.rows[0]?.count)
}

export async function markPushReached(db: Db, id: string) {
  await db.query(`update wx_push_log set reached = true where id = $1`, [id])
}

export async function voidPushLog(db: Db, id: string) {
  await db.query(`delete from wx_push_log where id = $1 and reached = false`, [id])
}

export async function insertPushLog(db: Db, input: {
  ownerId: string
  appidHash: string
  at: Date
}) {
  const result = await db.query<{ id: number | string }>(
    `insert into wx_push_log (owner_id, appid_hash, at, images) values ($1, $2, $3, 0) returning id`,
    [input.ownerId, input.appidHash, input.at.toISOString()],
  )
  return String(result.rows[0]?.id ?? ``)
}

export async function finishPushLog(db: Db, id: string, images: number, errcode: number | null) {
  await db.query(`update wx_push_log set images = $2, errcode = $3 where id = $1`, [id, images, errcode])
}

export async function markAccountPushed(db: Db, ownerId: string, appid: string, at: Date) {
  await db.query(
    `insert into wx_accounts (owner_id, appid, last_pushed_at, push_count)
     values ($1, $2, $3, 1)
     on conflict (owner_id, appid) do update
     set last_pushed_at = excluded.last_pushed_at,
         push_count = wx_accounts.push_count + 1`,
    [ownerId, appid, at.toISOString()],
  )
}

export async function listAccounts(db: Db, ownerId: string) {
  const result = await db.query<{ appid: string, last_pushed_at: string | Date | null, push_count: number | string }>(
    `select appid, last_pushed_at, push_count from wx_accounts where owner_id = $1 order by last_pushed_at desc nulls last, appid`,
    [ownerId],
  )
  return result.rows.map(row => ({
    appid: row.appid,
    lastPushedAt: row.last_pushed_at ? new Date(row.last_pushed_at).toISOString() : null,
    pushCount: Number(row.push_count),
  }))
}

export async function deleteAccount(db: Db, ownerId: string, appid: string) {
  const appidHash = hashAppId(appid)
  const owned = await db.query(`select 1 as ok from wx_accounts where owner_id = $1 and appid = $2`, [ownerId, appid])
  if (!owned.rows.length)
    return false
  await db.query(
    `delete from wx_image_cache where appid = $1 and not exists (
      select 1 from wx_accounts where appid = $1 and owner_id <> $2
    )`,
    [appid, ownerId],
  )
  await db.query(`delete from wx_push_log where owner_id = $1 and appid_hash = $2`, [ownerId, appidHash])
  await db.query(`delete from wx_accounts where owner_id = $1 and appid = $2`, [ownerId, appid])
  return true
}

export async function readImageCache(db: Db, appid: string, digest: string) {
  const result = await db.query<{ url: string | null, cover_media_id: string | null }>(
    `select url, cover_media_id from wx_image_cache where appid = $1 and sha256 = $2`,
    [appid, digest],
  )
  return result.rows[0] ?? null
}

export async function writeImageCache(db: Db, input: {
  appid: string
  digest: string
  url?: string | null
  coverMediaId?: string | null
}) {
  await db.query(
    `insert into wx_image_cache (appid, sha256, url, cover_media_id)
     values ($1, $2, $3, $4)
     on conflict (appid, sha256) do update set
       url = coalesce(excluded.url, wx_image_cache.url),
       cover_media_id = coalesce(excluded.cover_media_id, wx_image_cache.cover_media_id)`,
    [input.appid, input.digest, input.url ?? null, input.coverMediaId ?? null],
  )
}

export async function runRetention(db: Db, now: Date) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
  await db.query(`delete from wx_push_log where at < $1`, [cutoff])
  await db.query(
    `delete from wx_image_cache where appid in (
      select a.appid from wx_accounts a
      join users u on u.id = a.owner_id
      where u.status = 'deleted'
    ) and appid not in (
      select a.appid from wx_accounts a
      join users u on u.id = a.owner_id
      where u.status <> 'deleted'
    )`,
  )
  await db.query(`delete from wx_push_log where owner_id in (select id from users where status = 'deleted')`)
  await db.query(`delete from wx_accounts where owner_id in (select id from users where status = 'deleted')`)
}
