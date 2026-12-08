import type { Db } from './db'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { isIPv4 } from 'node:net'

export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message)
    this.name = `ApiError`
  }
}

const SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60

export function hashToken(token: string) {
  return createHash(`sha256`).update(token).digest(`hex`)
}

export function hashIp(secret: string, ip: string) {
  return createHmac(`sha256`, secret).update(ip).digest(`hex`)
}

export function newToken() {
  return randomBytes(32).toString(`base64url`)
}

export function newPublicSlug() {
  return randomBytes(9).toString(`base64url`)
}

export function newObjectId() {
  return randomBytes(16).toString(`base64url`)
}

function bareHostname(hostname: string) {
  const lower = hostname.toLowerCase()
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(lower)
  if (bracketed)
    return bracketed[1]
  return lower.replace(/^([^:]+):\d+$/, `$1`).replace(/\.$/, ``)
}

export function isLocalHost(hostname: string) {
  const host = bareHostname(hostname)
  return host === `localhost` || host === `::1` || (isIPv4(host) && host.startsWith(`127.`))
}

export function isLocalSessionHost(hostname: string) {
  const host = bareHostname(hostname)
  if (isLocalHost(host) || host.endsWith(`.local`))
    return true
  if (!isIPv4(host))
    return false
  const [first, second] = host.split(`.`).map(Number)
  return first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31)
}

export function sessionCookieName(secure: boolean) {
  return secure ? `__Host-mobi_sid` : `mobi_sid`
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: `lax` as const,
    path: `/`,
    maxAge: SESSION_MAX_AGE_SECONDS,
  }
}

export interface SessionOwner {
  id: string
  publicSlug: string
  storageBytes: number
  status: string
  kind: string
  hasRecoveryCode: boolean
  createdAt: string
  sessionId: string
  refreshed: boolean
}

interface OwnerRow {
  id: number | string
  public_slug: string
  storage_bytes: number | string
  status: string
  kind: string
  recovery_hash: string | null
  created_at: string | Date
  session_id: string
  refreshed: boolean
}

export function mapOwner(row: Omit<OwnerRow, `session_id` | `refreshed`> & { sessionId?: string, refreshed?: boolean }): SessionOwner {
  return {
    id: String(row.id),
    publicSlug: row.public_slug,
    storageBytes: Number(row.storage_bytes),
    status: row.status,
    kind: row.kind,
    hasRecoveryCode: !!row.recovery_hash,
    createdAt: new Date(row.created_at).toISOString(),
    sessionId: row.sessionId ?? ``,
    refreshed: row.refreshed ?? false,
  }
}

export async function uniqueSlug(db: Db) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = newPublicSlug()
    const found = await db.query(`select 1 from users where public_slug = $1`, [slug])
    if (!found.rows.length)
      return slug
  }
  throw new ApiError(500, `INTERNAL`, `服务暂时不可用`)
}

export async function createSession(db: Db, input: {
  userId: string
  userAgent: string | null
  ipHash: string | null
}) {
  const token = newToken()
  await db.query(
    `insert into sessions (id, user_id, expires_at, last_refreshed_at, user_agent, ip_hash)
     values ($1, $2, now() + interval '365 days', now(), $3, $4)`,
    [hashToken(token), input.userId, input.userAgent?.slice(0, 300) ?? null, input.ipHash],
  )
  return token
}

export async function readSession(db: Db, token: string) {
  const found = await db.query<OwnerRow>(
    `select u.id, u.public_slug, u.storage_bytes, u.status, u.kind, u.recovery_hash, u.created_at,
            s.id as session_id,
            (s.last_refreshed_at <= now() - interval '24 hours') as refreshed
     from sessions s
     join users u on u.id = s.user_id
     where s.id = $1 and s.expires_at > now() and u.status = 'active' and u.deleted_at is null`,
    [hashToken(token)],
  )
  const row = found.rows[0]
  if (!row)
    return null
  const refreshed = row.refreshed === true
  if (refreshed) {
    await db.query(
      `update sessions
       set expires_at = now() + interval '365 days', last_refreshed_at = now()
       where id = $1`,
      [row.session_id],
    )
    await db.query(`update users set last_seen_at = now() where id = $1`, [row.id])
  }
  return mapOwner({
    ...row,
    sessionId: row.session_id,
    refreshed,
  })
}

export async function deleteSession(db: Db, token: string) {
  await db.query(`delete from sessions where id = $1`, [hashToken(token)])
}

export function ownerView(owner: SessionOwner, quotaBytes: number) {
  return {
    publicSlug: owner.publicSlug,
    storageBytes: owner.storageBytes,
    quotaBytes,
    hasRecoveryCode: owner.hasRecoveryCode,
    createdAt: owner.createdAt,
  }
}
