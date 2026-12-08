import type { Db } from './db'
import type { CdnRefresher } from './services'
import type { ObjectStorage } from './storage'
import { cleanupPending, purgeDeleted } from './assets'
import { NoopCdnRefresher } from './cdn'
import { processCdnRefreshQueue } from './cdn-queue'

export async function cleanupOnce(db: Db, storage: ObjectStorage, ttlMin = 15) {
  return cleanupPending(db, storage, ttlMin)
}

export async function purgeOnce(db: Db, storage: ObjectStorage, cdn: CdnRefresher = new NoopCdnRefresher()) {
  return purgeDeleted(db, storage, cdn)
}

export async function refreshCdnOnce(db: Db, cdn: CdnRefresher) {
  return processCdnRefreshQueue(db, cdn)
}

export function startJobLoops(input: {
  db: Db
  storage: ObjectStorage
  cleanupIntervalMs: number
  purgeIntervalMs: number
  pendingTtlMin?: number
  cdn?: CdnRefresher
  onError: (error: unknown, job: string) => void
  onResult?: (counts: { count: number, failed: number, abandoned: number }, job: string) => void
}) {
  const cdn = input.cdn ?? new NoopCdnRefresher()
  const timers = [
    setInterval(() => {
      cleanupOnce(input.db, input.storage, input.pendingTtlMin ?? 15).catch(error => input.onError(error, `cleanup`))
    }, input.cleanupIntervalMs),
    setInterval(() => {
      purgeOnce(input.db, input.storage, cdn).catch(error => input.onError(error, `purge`))
    }, input.purgeIntervalMs),
    setInterval(() => {
      refreshCdnOnce(input.db, cdn)
        .then((result) => {
          if (result.claimed) {
            input.onResult?.({
              count: result.refreshed,
              failed: result.failed,
              abandoned: result.abandoned,
            }, `cdn-refresh`)
          }
        })
        .catch(error => input.onError(error, `cdn-refresh`))
    }, 5 * 60 * 1000),
  ]
  return () => {
    for (const timer of timers)
      clearInterval(timer)
  }
}
