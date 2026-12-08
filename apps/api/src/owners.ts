import type { AppConfig } from './config'
import type { Db } from './db'
import type { RuntimeLimits } from './limits'
import { createHash, randomBytes } from 'node:crypto'
import { ApiError, createSession, deleteSession, mapOwner, ownerView, readSession, uniqueSlug } from './accounts'
import { readLimits, shanghaiDay, writeSetting } from './limits'

const CROCKFORD = `0123456789ABCDEFGHJKMNPQRSTVWXYZ`
const DAILY_FULL = `今天的上传额度用完了，可以先用链接插入`

export function normalizeRecoveryCode(input: string) {
  const cleaned = input.toUpperCase().replace(/[\s-]/g, ``).replace(/O/g, `0`).replace(/[IL]/g, `1`)
  if (!/^M0B1[0-9A-HJKMNP-TV-Z]{20}$/.test(cleaned))
    return null
  return cleaned
}

export function hashRecovery(code: string) {
  return createHash(`sha256`).update(code).digest(`hex`)
}

export function newRecoveryCode() {
  const bytes = randomBytes(13)
  let bits = 0n
  let value = 0n
  let chars = ``
  for (const byte of bytes) {
    value = (value << 8n) | BigInt(byte)
    bits += 8n
    while (bits >= 5n && chars.length < 20) {
      bits -= 5n
      chars += CROCKFORD[Number((value >> bits) & 31n)]
      value &= (1n << bits) - 1n
    }
  }
  return `MOBI-${chars.slice(0, 5)}-${chars.slice(5, 10)}-${chars.slice(10, 15)}-${chars.slice(15, 20)}`
}

async function countSince(db: Db, ipHash: string, after: Date) {
  const found = await db.query<{ n: number | string }>(
    `select count(*) as n from restore_attempts where ip_hash = $1 and at > $2`,
    [ipHash, after.toISOString()],
  )
  return Number(found.rows[0]?.n ?? 0)
}

async function assertRestoreAllowed(db: Db, ipHash: string, now: Date) {
  const tenMinutes = await countSince(db, ipHash, new Date(now.getTime() - 10 * 60 * 1000))
  const day = await countSince(db, ipHash, new Date(now.getTime() - 24 * 60 * 60 * 1000))
  if (tenMinutes >= 5 || day >= 20)
    throw new ApiError(429, `RATE_LIMIT`, `操作太频繁，请稍后再试`)
  await db.query(`insert into restore_attempts (ip_hash, at) values ($1, $2)`, [ipHash, now.toISOString()])
}

export async function createOwner(db: Db, input: {
  ipHash: string
  userAgent: string | null
  now: Date
  limits: RuntimeLimits
}) {
  const day = shanghaiDay(input.now)
  const hourAgo = new Date(input.now.getTime() - 60 * 60 * 1000).toISOString()
  return db.transaction(async (tx) => {
    const recent = await tx.query<{ n: number | string }>(
      `select count(*) as n from users where created_ip_hash = $1 and created_at > $2`,
      [input.ipHash, hourAgo],
    )
    if (Number(recent.rows[0]?.n ?? 0) >= input.limits.ipOwnersPerHour)
      throw new ApiError(429, `OWNER_LIMIT`, `这台网络今天新建图片空间的次数到了上限`)
    const daily = await tx.query<{ owners_created: number | string }>(
      `select owners_created from ip_counters where day = $1 and ip_hash = $2 for update`,
      [day, input.ipHash],
    )
    if (Number(daily.rows[0]?.owners_created ?? 0) >= input.limits.ipOwnersPerDay)
      throw new ApiError(429, `OWNER_LIMIT`, `这台网络今天新建图片空间的次数到了上限`)
    const slug = await uniqueSlug(tx)
    const created = await tx.query<{ id: number | string }>(
      `insert into users (public_slug, kind, created_ip_hash, created_at, last_seen_at)
       values ($1, 'anonymous', $2, $3, $3)
       returning id`,
      [slug, input.ipHash, input.now.toISOString()],
    )
    await tx.query(
      `insert into ip_counters (day, ip_hash, owners_created)
       values ($1, $2, 1)
       on conflict (day, ip_hash) do update
       set owners_created = ip_counters.owners_created + 1`,
      [day, input.ipHash],
    )
    const userId = String(created.rows[0].id)
    const token = await createSession(tx, {
      userId,
      userAgent: input.userAgent,
      ipHash: input.ipHash,
    })
    const owner = await readSession(tx, token)
    if (!owner)
      throw new ApiError(500, `INTERNAL`, `服务暂时不可用`)
    return { token, owner: ownerView(owner, input.limits.quotaBytes) }
  })
}

export async function rotateRecoveryCode(db: Db, userId: string, now: Date) {
  const code = newRecoveryCode()
  const normalized = normalizeRecoveryCode(code)
  if (!normalized)
    throw new ApiError(500, `INTERNAL`, `服务暂时不可用`)
  await db.query(
    `update users set recovery_hash = $2, recovery_rotated_at = $3 where id = $1 and status = 'active'`,
    [userId, hashRecovery(normalized), now.toISOString()],
  )
  return code
}

async function findByRecovery(db: Db, digest: string) {
  const found = await db.query<{
    id: number | string
    public_slug: string
    storage_bytes: number | string
    status: string
    kind: string
    recovery_hash: string | null
    created_at: string | Date
  }>(
    `select id, public_slug, storage_bytes, status, kind, recovery_hash, created_at
     from users where recovery_hash = $1 and status = 'active' and deleted_at is null`,
    [digest],
  )
  return found.rows[0] ?? null
}

export async function restoreOwner(db: Db, input: {
  code: string
  mode?: `switch` | `merge`
  current: Awaited<ReturnType<typeof readSession>>
  ipHash: string
  userAgent: string | null
  now: Date
  limits: RuntimeLimits
}) {
  await assertRestoreAllowed(db, input.ipHash, input.now)
  const normalized = normalizeRecoveryCode(input.code)
  const digest = hashRecovery(normalized ?? input.code)
  const row = normalized ? await findByRecovery(db, digest) : null
  if (!row)
    throw new ApiError(400, `BAD_CODE`, `恢复码不正确`)
  const restoredId = String(row.id)
  if (input.current && input.current.id !== restoredId && input.mode !== `switch` && input.mode !== `merge`) {
    const counted = await db.query<{ n: number | string }>(
      `select count(*) as n from assets where user_id = $1 and status in ('ready', 'pending')`,
      [input.current.id],
    )
    return {
      needsChoice: true as const,
      currentAssets: Number(counted.rows[0]?.n ?? 0),
      currentHasRecoveryCode: input.current.hasRecoveryCode,
    }
  }
  if (input.current && input.current.id !== restoredId && input.mode === `merge`) {
    const merged = await db.transaction(async (tx) => {
      // Upload reservation and completion lock owners before assets. Keep that order here too.
      const ownerIds = [input.current!.id, restoredId].sort((left, right) => BigInt(left) < BigInt(right) ? -1 : 1)
      for (const ownerId of ownerIds) {
        const locked = await tx.query<{ id: number | string }>(`select id from users where id = $1 for update`, [ownerId])
        if (!locked.rows[0])
          throw new ApiError(409, `BAD_STATE`, `图片空间状态已经变化，请重试`)
      }
      const source = await tx.query(
        `select u.id
         from users u
         join sessions s on s.user_id = u.id
         where u.id = $1 and u.status = 'active' and u.deleted_at is null
           and s.id = $2 and s.expires_at > now()
         for update of s`,
        [input.current!.id, input.current!.sessionId],
      )
      if (!source.rows[0])
        throw new ApiError(409, `BAD_STATE`, `图片空间状态已经变化，请重试`)
      const target = await tx.query(
        `select id from users
         where id = $1 and status = 'active' and deleted_at is null and recovery_hash = $2`,
        [restoredId, digest],
      )
      if (!target.rows[0])
        throw new ApiError(400, `BAD_CODE`, `恢复码不正确`)
      await tx.query(
        `update assets a
         set sha256 = null
         where a.user_id = $1 and a.status = 'ready' and exists (
           select 1 from assets b
           where b.user_id = $2 and b.status = 'ready' and b.sha256 = a.sha256
         )`,
        [input.current!.id, restoredId],
      )
      await tx.query(`update assets set user_id = $2 where user_id = $1`, [input.current!.id, restoredId])
      await tx.query(
        `insert into upload_counters (user_id, day, count, bytes)
         select $2, day, count, bytes from upload_counters where user_id = $1
         on conflict (user_id, day) do update
         set count = upload_counters.count + excluded.count,
             bytes = upload_counters.bytes + excluded.bytes`,
        [input.current!.id, restoredId],
      )
      await tx.query(`delete from upload_counters where user_id = $1`, [input.current!.id])
      await tx.query(
        `update users set storage_bytes = (
           select coalesce(sum(size_bytes), 0) from assets
           where user_id = $1 and purged_at is null and status in ('ready', 'deleted')
         ) where id = $1`,
        [restoredId],
      )
      await tx.query(`delete from sessions where user_id = $1`, [input.current!.id])
      await tx.query(`delete from user_identities where user_id = $1`, [input.current!.id])
      await tx.query(`delete from users where id = $1`, [input.current!.id])
      const token = await createSession(tx, {
        userId: restoredId,
        userAgent: input.userAgent,
        ipHash: input.ipHash,
      })
      const owner = await readSession(tx, token)
      if (!owner)
        throw new ApiError(500, `INTERNAL`, `服务暂时不可用`)
      return { token, owner: ownerView(owner, input.limits.quotaBytes) }
    })
    return { needsChoice: false as const, ...merged }
  }
  const token = await createSession(db, {
    userId: restoredId,
    userAgent: input.userAgent,
    ipHash: input.ipHash,
  })
  const owner = await readSession(db, token)
  if (!owner)
    throw new ApiError(500, `INTERNAL`, `服务暂时不可用`)
  return { needsChoice: false as const, token, owner: ownerView(owner, input.limits.quotaBytes) }
}

export async function deleteOwner(db: Db, userId: string, token: string, now: Date) {
  await db.transaction(async (tx) => {
    await tx.query(`select id from users where id = $1 for update`, [userId])
    await tx.query(
      `update assets
       set status = 'deleted', deleted_at = $2, purge_after = $2
       where user_id = $1 and purged_at is null and status <> 'deleted'`,
      [userId, now.toISOString()],
    )
    await tx.query(
      `update users
       set status = 'deleted', deleted_at = $2, recovery_hash = null
       where id = $1`,
      [userId, now.toISOString()],
    )
    await tx.query(`delete from sessions where user_id = $1`, [userId])
  })
  await deleteSession(db, token)
}

export async function forgetBrowser(db: Db, token: string) {
  await deleteSession(db, token)
}

export async function uploadStatus(db: Db, config: AppConfig, now: Date) {
  const limits = await readLimits(db, config)
  if (limits.uploadsPaused) {
    return {
      uploadsOpen: false,
      reason: limits.pauseReason || `上传已暂停`,
    }
  }
  const found = await db.query<{ uploads: number | string, bytes: number | string }>(
    `select uploads, bytes from global_counters where day = $1`,
    [shanghaiDay(now)],
  )
  const uploads = Number(found.rows[0]?.uploads ?? 0)
  const bytes = Number(found.rows[0]?.bytes ?? 0)
  if (uploads >= limits.globalDailyUploads || bytes >= limits.globalDailyBytes) {
    return {
      uploadsOpen: false,
      reason: DAILY_FULL,
    }
  }
  return { uploadsOpen: true }
}

export async function pauseUploads(db: Db, reason: string) {
  await writeSetting(db, `uploads_paused`, { paused: true, reason })
}

export async function resumeUploads(db: Db) {
  await writeSetting(db, `uploads_paused`, { paused: false })
}

export { DAILY_FULL, mapOwner }
