import type { AppConfig } from './config'
import type { Db } from './db'

export interface RuntimeLimits {
  quotaBytes: number
  dailyUploads: number
  dailyBytes: number
  ipOwnersPerHour: number
  ipOwnersPerDay: number
  ipDailyUploads: number
  ipDailyBytes: number
  globalDailyUploads: number
  globalDailyBytes: number
  uploadsPaused: boolean
  pauseReason: string | null
}

export const LIMIT_KEYS = [
  `quota_bytes`,
  `daily_uploads`,
  `daily_bytes`,
  `ip_owners_per_hour`,
  `ip_owners_per_day`,
  `ip_daily_uploads`,
  `ip_daily_bytes`,
  `global_daily_uploads`,
  `global_daily_bytes`,
] as const

export type LimitKey = typeof LIMIT_KEYS[number]

const KEY_FIELD: Record<LimitKey, keyof RuntimeLimits> = {
  quota_bytes: `quotaBytes`,
  daily_uploads: `dailyUploads`,
  daily_bytes: `dailyBytes`,
  ip_owners_per_hour: `ipOwnersPerHour`,
  ip_owners_per_day: `ipOwnersPerDay`,
  ip_daily_uploads: `ipDailyUploads`,
  ip_daily_bytes: `ipDailyBytes`,
  global_daily_uploads: `globalDailyUploads`,
  global_daily_bytes: `globalDailyBytes`,
}

function jsonValue(value: unknown) {
  if (typeof value === `string`) {
    try {
      return JSON.parse(value) as unknown
    }
    catch {
      return value
    }
  }
  return value
}

function numberValue(value: unknown) {
  const parsed = jsonValue(value)
  const raw = typeof parsed === `number` ? parsed : Number(parsed)
  return Number.isFinite(raw) ? raw : null
}

export function defaultsFromConfig(config: AppConfig): RuntimeLimits {
  return {
    quotaBytes: config.quotaBytes,
    dailyUploads: config.quotaDailyUploads,
    dailyBytes: config.quotaDailyBytes,
    ipOwnersPerHour: config.ipOwnersPerHour,
    ipOwnersPerDay: config.ipOwnersPerDay,
    ipDailyUploads: config.ipDailyUploads,
    ipDailyBytes: config.ipDailyBytes,
    globalDailyUploads: config.globalDailyUploads,
    globalDailyBytes: config.globalDailyBytes,
    uploadsPaused: config.uploadsPaused,
    pauseReason: config.uploadsPaused ? `上传已暂停` : null,
  }
}

export async function readLimits(db: Db, config: AppConfig): Promise<RuntimeLimits> {
  const limits = defaultsFromConfig(config)
  const found = await db.query<{ key: string, value: unknown }>(`select key, value from settings`)
  for (const row of found.rows) {
    if (row.key === `uploads_paused`) {
      const value = jsonValue(row.value) as { paused?: boolean, reason?: string }
      if (!config.uploadsPaused && value && typeof value === `object`) {
        limits.uploadsPaused = value.paused === true
        limits.pauseReason = typeof value.reason === `string` ? value.reason : null
      }
      continue
    }
    const field = KEY_FIELD[row.key as LimitKey]
    const numeric = numberValue(row.value)
    if (field && field !== `uploadsPaused` && field !== `pauseReason` && numeric != null && numeric >= 0)
      limits[field] = numeric
  }
  if (config.uploadsPaused) {
    limits.uploadsPaused = true
    limits.pauseReason = `上传已暂停`
  }
  return limits
}

export function shanghaiDay(now: Date) {
  return new Intl.DateTimeFormat(`en-CA`, {
    timeZone: `Asia/Shanghai`,
    year: `numeric`,
    month: `2-digit`,
    day: `2-digit`,
  }).format(now)
}

export async function writeSetting(db: Db, key: string, value: unknown) {
  await db.query(
    `insert into settings (key, value, updated_at) values ($1, $2::jsonb, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  )
}
