import { createHmac } from 'node:crypto'

interface TokenEntry {
  token: string
  expiresAt: number
}

const MAX_ENTRIES = 1000
const entries = new Map<string, TokenEntry>()

export function tokenCacheKey(sessionSecret: string, appid: string, secret: string) {
  const mac = createHmac(`sha256`, sessionSecret).update(secret).digest(`hex`)
  return `${appid}:${mac}`
}

function pruneExpiredTokens(nowMs: number) {
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= nowMs)
      entries.delete(key)
  }
}

export function readCachedToken(key: string, nowMs: number) {
  pruneExpiredTokens(nowMs)
  return entries.get(key)?.token ?? null
}

export function writeCachedToken(key: string, token: string, expiresInSec: number, nowMs: number) {
  pruneExpiredTokens(nowMs)
  const ttlSec = Math.max(1, expiresInSec - 300)
  entries.set(key, { token, expiresAt: nowMs + ttlSec * 1000 })
  if (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next()
    if (!oldest.done)
      entries.delete(oldest.value)
  }
}

export function dropCachedToken(key: string) {
  entries.delete(key)
}

export function clearTokenCache() {
  entries.clear()
}
