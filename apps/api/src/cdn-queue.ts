import type { Db } from './db'
import type { CdnRefresher } from './services'
import { NoopCdnRefresher } from './cdn'

const RETRY_DELAYS_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 60 * 60_000,
] as const
const DAILY_RETRY_MS = 24 * 60 * 60_000
const MAX_ATTEMPTS = 10

export async function enqueueCdnRefresh(db: Db, url: string, now = new Date()) {
  await db.query(
    `insert into cdn_refresh_queue (url, next_at) values ($1, $2)
     on conflict (url) do nothing`,
    [url, now.toISOString()],
  )
}

function retryDelayMs(attempts: number) {
  return RETRY_DELAYS_MS[attempts - 1] ?? DAILY_RETRY_MS
}

export async function processCdnRefreshQueue(
  db: Db,
  cdn: CdnRefresher,
  options: { now?: Date, limit?: number, url?: string, immediate?: boolean } = {},
) {
  if (cdn instanceof NoopCdnRefresher)
    return { claimed: 0, refreshed: 0, failed: 0, abandoned: 0 }

  const now = options.now ?? new Date()
  const limit = options.limit ?? 1000
  return db.transaction(async (tx) => {
    const claimed = options.url
      ? await tx.query<{ url: string, attempts: number }>(
          `select url, attempts
           from cdn_refresh_queue
           where url = $1 and ($2::boolean or next_at <= $3)
           for update skip locked`,
          [options.url, options.immediate ?? false, now.toISOString()],
        )
      : await tx.query<{ url: string, attempts: number }>(
          `select url, attempts
           from cdn_refresh_queue
           where next_at <= $1
           order by next_at, url
           for update skip locked
           limit $2`,
          [now.toISOString(), limit],
        )
    if (!claimed.rows.length)
      return { claimed: 0, refreshed: 0, failed: 0, abandoned: 0 }

    const urls = claimed.rows.map(row => row.url)
    try {
      await cdn.refresh(urls)
      await tx.query(`delete from cdn_refresh_queue where url = any($1::text[])`, [urls])
      await tx.query(
        `update assets set cdn_refreshed_at = $2 where url = any($1::text[])`,
        [urls, now.toISOString()],
      )
      return { claimed: urls.length, refreshed: urls.length, failed: 0, abandoned: 0 }
    }
    catch (error) {
      let abandoned = 0
      const errorName = error instanceof Error ? error.name : `Error`
      for (const row of claimed.rows) {
        const attempts = row.attempts + 1
        if (attempts >= MAX_ATTEMPTS) {
          await tx.query(`delete from cdn_refresh_queue where url = $1`, [row.url])
          abandoned += 1
          continue
        }
        const nextAt = new Date(now.getTime() + retryDelayMs(attempts))
        await tx.query(
          `update cdn_refresh_queue
           set attempts = $2, next_at = $3, last_error = $4
           where url = $1`,
          [row.url, attempts, nextAt.toISOString(), errorName],
        )
      }
      return { claimed: urls.length, refreshed: 0, failed: urls.length, abandoned }
    }
  })
}
