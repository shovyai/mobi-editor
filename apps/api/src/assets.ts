import type { AppConfig } from './config'
import type { Db } from './db'
import type { RuntimeLimits } from './limits'
import type { CdnRefresher, ModerationService } from './services'
import type { ObjectStorage } from './storage'
import { ApiError, newObjectId } from './accounts'
import { enqueueCdnRefresh } from './cdn-queue'
import { shanghaiDay } from './limits'
import { createLocalUploadForm } from './local-upload'
import { createPostObjectForm } from './oss-sign'
import { DAILY_FULL } from './owners'
import { NoopCdnRefresher } from './services'

const MAX_BYTES = 10 * 1024 * 1024
const MIME_EXT = {
  'image/jpeg': `jpg`,
  'image/png': `png`,
  'image/gif': `gif`,
} as const

type AssetMime = keyof typeof MIME_EXT

export interface AssetRecord {
  id: string
  url: string
  fileName: string
  mime: string
  sizeBytes: number
  width: number | null
  height: number | null
  createdAt: string
  lastUsedAt: string | null
}

interface AssetRow {
  id: number | string
  public_id: string
  user_id: number | string
  object_key: string
  url: string
  file_name: string
  mime: string
  size_bytes: number | string
  width: number | null
  height: number | null
  sha256: string | null
  status: string
  created_at: string | Date
  last_used_at: string | Date | null
}

function mapAsset(row: AssetRow): AssetRecord {
  return {
    id: row.public_id,
    url: row.url,
    fileName: row.file_name,
    mime: row.mime,
    sizeBytes: Number(row.size_bytes),
    width: row.width == null ? null : Number(row.width),
    height: row.height == null ? null : Number(row.height),
    createdAt: new Date(row.created_at).toISOString(),
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
  }
}

async function lockAssetWithOwner(tx: Db, assetId: number | string) {
  while (true) {
    const candidate = await tx.query<{ user_id: number | string }>(
      `select user_id from assets where id = $1`,
      [assetId],
    )
    if (!candidate.rows[0])
      throw new ApiError(404, `NOT_FOUND`, `没有这张图片`)
    const ownerId = String(candidate.rows[0].user_id)
    const owner = await tx.query<{ id: number | string }>(`select id from users where id = $1 for update`, [ownerId])
    if (!owner.rows[0])
      continue
    const locked = await tx.query<AssetRow>(`select * from assets where id = $1 for update`, [assetId])
    if (!locked.rows[0])
      throw new ApiError(404, `NOT_FOUND`, `没有这张图片`)
    if (String(locked.rows[0].user_id) !== ownerId)
      throw new ApiError(409, `BAD_STATE`, `图片空间状态已经变化，请重试`)
    return { asset: locked.rows[0], ownerId }
  }
}

function cleanFileName(name: string) {
  const base = name.split(/[/\\]/).pop() ?? `image`
  const cleaned = [...base].filter(char => char.charCodeAt(0) > 31).join(``).slice(0, 180)
  return cleaned || `image`
}

function normalizeMime(value: string): AssetMime | null {
  if (value === `image/jpg`)
    return `image/jpeg`
  if (value === `image/jpeg` || value === `image/png` || value === `image/gif`)
    return value
  return null
}

function objectKey(slug: string, ext: string, now: Date) {
  const year = String(now.getUTCFullYear())
  const month = String(now.getUTCMonth() + 1).padStart(2, `0`)
  return `u/${slug}/${year}/${month}/${newObjectId()}.${ext}`
}

export interface UploadRequest {
  fileName: string
  mime: string
  size: number
  sha256: string
  width?: number | null
  height?: number | null
}

function validateUpload(input: UploadRequest) {
  const mime = normalizeMime(input.mime)
  if (!mime)
    throw new ApiError(400, `BAD_MIME`, `只接受 JPG、PNG 和 GIF`)
  if (!Number.isInteger(input.size) || input.size < 1 || input.size > MAX_BYTES)
    throw new ApiError(400, `BAD_SIZE`, `图片大小不能超过 10MB`)
  if (!/^[a-f0-9]{64}$/.test(input.sha256))
    throw new ApiError(400, `BAD_HASH`, `图片校验失败`)
  const width = input.width ?? null
  const height = input.height ?? null
  if (width != null && (!Number.isInteger(width) || width < 1 || width > 20000))
    throw new ApiError(400, `BAD_IMAGE`, `图片尺寸无效`)
  if (height != null && (!Number.isInteger(height) || height < 1 || height > 20000))
    throw new ApiError(400, `BAD_IMAGE`, `图片尺寸无效`)
  return { mime, width, height, fileName: cleanFileName(input.fileName || `image`) }
}

function dayStart(day: string) {
  return new Date(`${day}T00:00:00+08:00`).toISOString()
}

async function usage(db: Db, userId: string, now: Date) {
  const day = shanghaiDay(now)
  const start = dayStart(day)
  const end = new Date(new Date(start).getTime() + 24 * 60 * 60 * 1000).toISOString()
  const found = await db.query<{
    storage_bytes: number | string
    day_count: number | string
    day_bytes: number | string
    pending_count: number | string
    pending_bytes: number | string
  }>(
    `select
       u.storage_bytes,
       coalesce(c.count, 0) as day_count,
       coalesce(c.bytes, 0) as day_bytes,
       coalesce((
         select count(*) from assets p
         where p.user_id = u.id and p.status = 'pending'
           and p.created_at >= $2 and p.created_at < $3
       ), 0) as pending_count,
       coalesce((
         select sum(size_bytes) from assets p
         where p.user_id = u.id and p.status = 'pending'
           and p.created_at >= $2 and p.created_at < $3
       ), 0) as pending_bytes
     from users u
     left join upload_counters c
       on c.user_id = u.id and c.day = $4
     where u.id = $1
     for update of u`,
    [userId, start, end, day],
  )
  const row = found.rows[0]
  if (!row)
    throw new ApiError(401, `UNAUTHENTICATED`, `还没有图片空间`)
  return {
    storageBytes: Number(row.storage_bytes),
    dayCount: Number(row.day_count),
    dayBytes: Number(row.day_bytes),
    pendingCount: Number(row.pending_count),
    pendingBytes: Number(row.pending_bytes),
  }
}

const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])

export function matchesMagic(mime: string, bytes: Buffer) {
  if (mime === `image/jpeg`)
    return bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF
  if (mime === `image/png`)
    return bytes.length >= PNG.length && bytes.subarray(0, PNG.length).equals(PNG)
  if (mime === `image/gif`) {
    const head = bytes.subarray(0, 6).toString(`ascii`)
    return head === `GIF87a` || head === `GIF89a`
  }
  return false
}

async function bumpCounter(tx: Db, table: `ip_counters` | `global_counters`, day: string, ipHash: string | null, size: number, limits: { uploads: number, bytes: number }, scope: `ip` | `global`) {
  const updated = table === `global_counters`
    ? await tx.query<{ uploads: number | string, bytes: number | string }>(
        `insert into global_counters (day, uploads, bytes) values ($1, 1, $2)
         on conflict (day) do update
         set uploads = global_counters.uploads + 1, bytes = global_counters.bytes + $2
         returning uploads, bytes`,
        [day, size],
      )
    : await tx.query<{ uploads: number | string, bytes: number | string }>(
        `insert into ip_counters (day, ip_hash, uploads, bytes) values ($1, $2, 1, $3)
         on conflict (day, ip_hash) do update
         set uploads = ip_counters.uploads + 1, bytes = ip_counters.bytes + $3
         returning uploads, bytes`,
        [day, ipHash, size],
      )
  const uploads = Number(updated.rows[0]?.uploads ?? 0)
  const bytes = Number(updated.rows[0]?.bytes ?? 0)
  if (uploads > limits.uploads || bytes > limits.bytes) {
    if (scope === `global`)
      throw new ApiError(503, `UPLOADS_PAUSED_DAILY`, DAILY_FULL)
    throw new ApiError(429, `QUOTA_IP`, `这台网络今天的上传额度用完了`)
  }
}

export async function reserveUpload(db: Db, config: AppConfig, user: { id: string, publicSlug: string }, input: UploadRequest, meta: { ipHash: string, now: Date, limits: RuntimeLimits, requestOrigin?: string }) {
  if (meta.limits.uploadsPaused)
    throw new ApiError(503, `UPLOADS_PAUSED`, meta.limits.pauseReason || `上传已暂停，请稍后再试`)
  const valid = validateUpload(input)
  const day = shanghaiDay(meta.now)
  return db.transaction(async (tx) => {
    const duplicate = await tx.query<AssetRow>(
      `select * from assets where user_id = $1 and sha256 = $2 and status = 'ready' limit 1`,
      [user.id, input.sha256],
    )
    if (duplicate.rows[0])
      return { duplicate: true as const, asset: mapAsset(duplicate.rows[0]) }

    const current = await usage(tx, user.id, meta.now)
    if (current.dayCount + current.pendingCount >= meta.limits.dailyUploads)
      throw new ApiError(429, `QUOTA_DAILY`, `今天的上传次数已用完`)
    if (current.dayBytes + current.pendingBytes + input.size > meta.limits.dailyBytes)
      throw new ApiError(429, `QUOTA_DAILY_BYTES`, `今天的上传容量已用完`)
    if (current.storageBytes + current.pendingBytes + input.size > meta.limits.quotaBytes)
      throw new ApiError(413, `QUOTA_STORAGE`, `图片空间已满`)

    const key = objectKey(user.publicSlug, MIME_EXT[valid.mime], meta.now)
    const url = `${config.imgOrigin}/${key}`
    const publicId = newObjectId()
    await tx.query(
      `insert into assets (
         public_id, user_id, object_key, url, file_name, mime, size_bytes, width, height, sha256, status, created_at
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11)`,
      [publicId, user.id, key, url, valid.fileName, valid.mime, input.size, valid.width, valid.height, input.sha256, meta.now.toISOString()],
    )
    await bumpCounter(tx, `ip_counters`, day, meta.ipHash, input.size, {
      uploads: meta.limits.ipDailyUploads,
      bytes: meta.limits.ipDailyBytes,
    }, `ip`)
    await bumpCounter(tx, `global_counters`, day, null, input.size, {
      uploads: meta.limits.globalDailyUploads,
      bytes: meta.limits.globalDailyBytes,
    }, `global`)
    const form = config.storageDriver === `local`
      ? createLocalUploadForm(config.apiOrigin || meta.requestOrigin || ``, config.ossMock ? `/v1/oss-mock` : `/v1/local-upload`, config.sessionSecret, {
          objectKey: key,
          ownerId: user.id,
          maxSize: input.size,
          mime: valid.mime,
          exp: meta.now.getTime() + 10 * 60_000,
        })
      : createPostObjectForm({
          accessKeyId: config.ossAccessKeyId,
          accessKeySecret: config.ossAccessKeySecret,
          region: config.ossRegion,
          bucket: config.ossBucket,
          key,
          mime: valid.mime,
          maxBytes: input.size + 1024,
          now: meta.now,
        })
    return {
      duplicate: false as const,
      assetId: publicId,
      upload: form,
    }
  })
}

export async function completeUpload(db: Db, storage: ObjectStorage, moderation: ModerationService, userId: string, publicId: string) {
  const found = await db.query<AssetRow>(
    `select * from assets where public_id = $1 and user_id = $2`,
    [publicId, userId],
  )
  const row = found.rows[0]
  if (!row)
    throw new ApiError(404, `NOT_FOUND`, `没有这张图片`)
  if (row.status === `ready`)
    return mapAsset(row)
  if (row.status !== `pending`)
    throw new ApiError(409, `BAD_STATE`, `这张图片不能完成上传`)

  const head = await storage.head(row.object_key)
  const declared = Number(row.size_bytes)
  const mimeOk = head?.mime === row.mime
  const sizeOk = !!head && head.size >= 1 && head.size <= declared + 1024 && head.size <= MAX_BYTES
  const magic = await storage.getRange(row.object_key, 0, 31)
  const magicOk = !!magic && matchesMagic(row.mime, magic)
  if (!head || !mimeOk || !sizeOk || !magicOk) {
    await storage.delete(row.object_key).catch(() => undefined)
    await db.query(`update assets set status = 'rejected' where id = $1 and status = 'pending'`, [row.id])
    throw new ApiError(400, `OSS_CHECK`, `图片没有按约定传到存储，已取消`)
  }

  const decision = await moderation.inspect({
    objectKey: row.object_key,
    mime: head.mime,
    size: head.size,
  })
  if (!decision.ok) {
    await storage.delete(row.object_key).catch(() => undefined)
    await db.query(`update assets set status = 'rejected' where id = $1 and status = 'pending'`, [row.id])
    throw new ApiError(422, `REJECTED`, `这张图片没有通过检查`)
  }

  try {
    return await db.transaction(async (tx) => {
      // A restore may move the asset after the request-level ownership check.
      const { asset: current, ownerId: currentUserId } = await lockAssetWithOwner(tx, row.id)
      if (current.status === `ready`)
        return mapAsset(current)
      if (current.status !== `pending`)
        throw new ApiError(409, `BAD_STATE`, `这张图片不能完成上传`)
      const updated = await tx.query<AssetRow>(
        `update assets set status = 'ready', size_bytes = $2
         where id = $1 and status = 'pending'
         returning *`,
        [row.id, head.size],
      )
      const ready = updated.rows[0]
      if (!ready) {
        const current = await tx.query<AssetRow>(`select * from assets where id = $1`, [row.id])
        if (current.rows[0]?.status === `ready`)
          return mapAsset(current.rows[0])
        throw new ApiError(409, `BAD_STATE`, `这张图片不能完成上传`)
      }
      await tx.query(`update users set storage_bytes = storage_bytes + $2 where id = $1`, [currentUserId, head.size])
      await tx.query(
        `insert into upload_counters (user_id, day, count, bytes)
         values ($1, $3, 1, $2)
         on conflict (user_id, day) do update
         set count = upload_counters.count + 1, bytes = upload_counters.bytes + $2`,
        [currentUserId, head.size, shanghaiDay(new Date(row.created_at))],
      )
      return mapAsset(ready)
    })
  }
  catch (error) {
    const code = (error as { code?: string }).code
    if (code !== `23505`)
      throw error
    const winner = await db.query<AssetRow>(
      `select winner.*
       from assets current
       join assets winner on winner.user_id = current.user_id
       where current.id = $1 and winner.sha256 = $2 and winner.status = 'ready'
       limit 1`,
      [row.id, row.sha256],
    )
    await storage.delete(row.object_key).catch(() => undefined)
    await db.query(`update assets set status = 'rejected' where id = $1 and status = 'pending'`, [row.id])
    if (winner.rows[0])
      return mapAsset(winner.rows[0])
    throw new ApiError(409, `DUPLICATE`, `这张图片刚刚上传过，请刷新后再试`)
  }
}

export async function listAssets(db: Db, userId: string, cursor: string | undefined, limit = 40) {
  const size = Math.min(Math.max(limit, 1), 40)
  let createdAt: string | null = null
  let publicId: string | null = null
  if (cursor) {
    try {
      const decoded = Buffer.from(cursor, `base64url`).toString(`utf8`)
      const splitAt = decoded.lastIndexOf(`|`)
      createdAt = decoded.slice(0, splitAt)
      publicId = decoded.slice(splitAt + 1)
      if (!createdAt || !publicId || Number.isNaN(Date.parse(createdAt)))
        throw new Error(`bad cursor`)
    }
    catch {
      throw new ApiError(400, `BAD_CURSOR`, `分页参数无效`)
    }
  }
  const found = await db.query<AssetRow>(
    `select * from assets
     where user_id = $1 and status = 'ready'
       and ($2::timestamptz is null or (created_at, public_id) < ($2::timestamptz, $3))
     order by created_at desc, public_id desc
     limit $4`,
    [userId, createdAt, publicId, size + 1],
  )
  const page = found.rows.slice(0, size).map(mapAsset)
  const more = found.rows[size]
  const nextCursor = more
    ? Buffer.from(`${new Date(more.created_at).toISOString()}|${more.public_id}`).toString(`base64url`)
    : null
  return { assets: page, nextCursor }
}

export async function markAssetUsed(db: Db, userId: string, publicId: string) {
  const updated = await db.query(
    `update assets set last_used_at = now() where public_id = $1 and user_id = $2 and status = 'ready'`,
    [publicId, userId],
  )
  if (!updated.rowCount)
    throw new ApiError(404, `NOT_FOUND`, `没有这张图片`)
}

export async function deleteAsset(db: Db, userId: string, publicId: string) {
  const found = await db.query<{ status: string, purged_at: string | null }>(
    `select status, purged_at from assets where public_id = $1 and user_id = $2`,
    [publicId, userId],
  )
  const row = found.rows[0]
  if (!row)
    throw new ApiError(404, `NOT_FOUND`, `没有这张图片`)
  if (row.status === `deleted` || row.purged_at)
    return
  if (row.status !== `ready`)
    throw new ApiError(409, `BAD_STATE`, `这张图片不能删除`)
  await db.query(
    `update assets
     set status = 'deleted', deleted_at = now(), purge_after = now() + interval '30 days'
     where public_id = $1 and user_id = $2 and status = 'ready'`,
    [publicId, userId],
  )
}

export async function cleanupPending(db: Db, storage: ObjectStorage, ttlMin = 15) {
  const found = await db.query<{ id: number | string, object_key: string }>(
    `select id, object_key from assets
     where status = 'pending' and created_at < now() - ($1 * interval '1 minute')
     limit 100`,
    [ttlMin],
  )
  let removed = 0
  for (const row of found.rows) {
    try {
      await storage.delete(row.object_key)
    }
    catch {
      continue
    }
    const deleted = await db.query(`delete from assets where id = $1 and status = 'pending'`, [row.id])
    removed += deleted.rowCount
  }
  const sessions = await db.query(`delete from sessions where expires_at < now()`)
  await db.query(`delete from ip_counters where day < (now() at time zone 'Asia/Shanghai')::date - 30`)
  await db.query(`delete from restore_attempts where at < now() - interval '30 days'`)
  return { removed, sessions: sessions.rowCount }
}

export async function purgeDeleted(
  db: Db,
  storage: ObjectStorage,
  _cdn: CdnRefresher = new NoopCdnRefresher(),
  options: { assetId?: number | string } = {},
) {
  const found = options.assetId == null
    ? await db.query<{ id: number | string, object_key: string, url: string, size_bytes: number | string }>(
        `select id, object_key, url, size_bytes
         from assets
         where status = 'deleted' and purged_at is null and purge_after <= now()
         limit 50`,
      )
    : await db.query<{ id: number | string, object_key: string, url: string, size_bytes: number | string }>(
        `select id, object_key, url, size_bytes
         from assets
         where id = $1 and status = 'deleted' and purged_at is null and purge_after <= now()`,
        [options.assetId],
      )
  let purged = 0
  for (const row of found.rows) {
    try {
      await storage.delete(row.object_key)
    }
    catch {
      continue
    }
    const did = await db.transaction(async (tx) => {
      const { ownerId } = await lockAssetWithOwner(tx, row.id)
      const updated = await tx.query(
        `update assets set purged_at = now() where id = $1 and purged_at is null`,
        [row.id],
      )
      if (!updated.rowCount)
        return false
      await enqueueCdnRefresh(tx, row.url)
      await tx.query(
        `update users set storage_bytes = greatest(storage_bytes - $2, 0) where id = $1`,
        [ownerId, Number(row.size_bytes)],
      )
      return true
    })
    if (!did)
      continue
    purged += 1
  }
  return { purged, refreshAccepted: 0 }
}

export async function reconcileObjects(db: Db, storage: ObjectStorage) {
  const remote = await storage.list(`u/`)
  const local = await db.query<{ object_key: string }>(
    `select object_key from assets
     where purged_at is null and status in ('pending', 'ready', 'deleted')`,
  )
  const known = new Set(local.rows.map(row => row.object_key))
  const remoteSet = new Set(remote)
  const orphans = remote.filter(key => !known.has(key))
  const missing = [...known].filter(key => !remoteSet.has(key))
  return { orphans, missing, ok: orphans.length === 0 && missing.length === 0 }
}
