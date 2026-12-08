import { randomBytes } from 'node:crypto'
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = `ConfigError`
  }
}

export function loadLocalEnvFile(path: string) {
  try {
    const text = readFileSync(path, `utf8`)
    for (const line of text.split(`\n`)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith(`#`) || !trimmed.includes(`=`))
        continue
      const eq = trimmed.indexOf(`=`)
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if ((value.startsWith(`"`) && value.endsWith(`"`)) || (value.startsWith(`'`) && value.endsWith(`'`)))
        value = value.slice(1, -1)
      if (key && process.env[key] == null)
        process.env[key] = value
    }
  }
  catch {
    // 没有本地 env 文件时继续使用进程环境
  }
}

export interface AppConfig {
  nodeEnv: string
  host: string
  port: number
  dataDir: string
  staticWebDir?: string
  storageDriver: 'local' | 'oss'
  wechatDraftEnabled: boolean
  publicApiOrigin: string
  publicImgOrigin: string
  databaseUrl: string
  sessionSecret: string
  publicWebOrigins: string[]
  apiOrigin: string
  imgOrigin: string
  ossMock: boolean
  ossRegion: string
  ossBucket: string
  ossAccessKeyId: string
  ossAccessKeySecret: string
  trustProxy: boolean | string
  quotaBytes: number
  quotaDailyUploads: number
  quotaDailyBytes: number
  ipOwnersPerHour: number
  ipOwnersPerDay: number
  ipDailyUploads: number
  ipDailyBytes: number
  globalDailyUploads: number
  globalDailyBytes: number
  signRateLimit: number
  uploadsPaused: boolean
  pendingTtlMin: number
  cleanupIntervalMs: number
  purgeIntervalMs: number
  cdnRefreshEnabled: boolean
  cdnAccessKeyId: string
  cdnAccessKeySecret: string
  cdnRefreshTimeoutMs: number
}

const MIB = 1024 * 1024
const GIB = 1024 * MIB

function required(env: Record<string, string | undefined>, key: string) {
  const value = env[key]?.trim() ?? ``
  if (!value)
    throw new ConfigError(`缺少环境变量 ${key}`)
  return value
}

function intEnv(env: Record<string, string | undefined>, key: string, fallback: number) {
  const raw = env[key]?.trim()
  if (!raw)
    return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0)
    throw new ConfigError(`${key} 必须是非负整数`)
  return value
}

function positiveIntEnv(env: Record<string, string | undefined>, key: string, fallback: number) {
  const value = intEnv(env, key, fallback)
  if (value < 1)
    throw new ConfigError(`${key} 必须是正整数`)
  return value
}

function boolEnv(env: Record<string, string | undefined>, key: string) {
  return env[key]?.trim() === `true`
}

function parseOrigins(value: string) {
  const origins = value.split(`,`).map(item => item.trim()).filter(Boolean)
  if (!origins.length)
    throw new ConfigError(`PUBLIC_WEB_ORIGINS 至少要有一个来源`)
  for (const origin of origins) {
    let url: URL
    try {
      url = new URL(origin)
    }
    catch {
      throw new ConfigError(`PUBLIC_WEB_ORIGINS 里有无法解析的地址`)
    }
    if (url.protocol !== `http:` && url.protocol !== `https:`)
      throw new ConfigError(`PUBLIC_WEB_ORIGINS 只接受 http 或 https`)
  }
  return origins
}

function parseHttpUrl(value: string, key: string) {
  let url: URL
  try {
    url = new URL(value)
  }
  catch {
    throw new ConfigError(`${key} 不是合法地址`)
  }
  if (url.protocol !== `http:` && url.protocol !== `https:`)
    throw new ConfigError(`${key} 只接受 http 或 https`)
  return url.origin
}

function trustProxyEnv(env: Record<string, string | undefined>) {
  const raw = env.TRUST_PROXY?.trim()
  if (!raw || raw === `127.0.0.1`)
    return `127.0.0.1`
  if (raw === `true`)
    return true
  if (raw === `false`)
    return false
  return raw
}

function readOrCreateSessionSecret(dataDir: string) {
  const path = join(dataDir, `.session-secret`)
  try {
    return readFileSync(path, `utf8`).trim()
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== `ENOENT`)
      throw error
  }
  mkdirSync(dataDir, { recursive: true })
  const secret = randomBytes(32).toString(`hex`)
  const temporary = join(dataDir, `.session-secret-${randomBytes(12).toString(`hex`)}`)
  try {
    writeFileSync(temporary, secret, { mode: 0o600, flag: `wx` })
    linkSync(temporary, path)
    return secret
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== `EEXIST`)
      throw error
    return readFileSync(path, `utf8`).trim()
  }
  finally {
    rmSync(temporary, { force: true })
  }
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const nodeEnv = env.NODE_ENV?.trim() || `development`
  const databaseUrl = env.DATABASE_URL?.trim() ?? ``
  if (databaseUrl && !/^(?:postgres(?:ql)?|pglite):\/\//.test(databaseUrl))
    throw new ConfigError(`DATABASE_URL 只接受 Postgres 或 PGlite 地址`)

  const dataDir = resolve(env.DATA_DIR?.trim() || (nodeEnv === `development`
    ? fileURLToPath(new URL(`../.data`, import.meta.url))
    : `data`))
  const ossMock = boolEnv(env, `OSS_MOCK`)
  const driver = env.STORAGE_DRIVER?.trim() || undefined
  if (driver && driver !== `local` && driver !== `oss`)
    throw new ConfigError(`STORAGE_DRIVER 只接受 local 或 oss`)
  const ossKeys = [`OSS_BUCKET`, `OSS_ACCESS_KEY_ID`, `OSS_ACCESS_KEY_SECRET`]
  const useOss = driver === `oss` || (!driver && ossKeys.every(key => env[key]?.trim()))
  const storageDriver = !ossMock && useOss ? `oss` : `local`
  const oss = (key: string) => storageDriver === `oss` ? required(env, key) : ``
  const sessionSecret = env.SESSION_SECRET?.trim() ?? readOrCreateSessionSecret(dataDir)
  if (sessionSecret.length < 32)
    throw new ConfigError(`SESSION_SECRET 至少需要 32 个字符`)
  const origins = env.PUBLIC_WEB_ORIGINS?.trim()
  const localWebOrigins = [`http://127.0.0.1:5173`, `http://localhost:5173`, `http://127.0.0.1:4173`, `http://localhost:4173`]
  const optionalOrigin = (key: string) => env[key]?.trim() ? parseHttpUrl(required(env, key), key) : ``

  const cdnRefreshEnabled = boolEnv(env, `CDN_REFRESH_ENABLED`)

  const config: AppConfig = {
    nodeEnv,
    dataDir,
    staticWebDir: env.STATIC_WEB_DIR?.trim() || undefined,
    storageDriver,
    wechatDraftEnabled: env.WECHAT_DRAFT_ENABLED == null
      ? env.DEPLOYMENT_MODE === `self-hosted` || storageDriver === `local`
      : boolEnv(env, `WECHAT_DRAFT_ENABLED`),
    publicApiOrigin: optionalOrigin(`PUBLIC_API_ORIGIN`),
    publicImgOrigin: optionalOrigin(`PUBLIC_IMG_ORIGIN`),
    host: env.HOST?.trim() || `127.0.0.1`,
    port: intEnv(env, `PORT`, 8787),
    databaseUrl,
    sessionSecret,
    publicWebOrigins: origins ? parseOrigins(origins) : nodeEnv === `development` ? localWebOrigins : [],
    apiOrigin: optionalOrigin(`API_ORIGIN`),
    imgOrigin: optionalOrigin(`IMG_ORIGIN`),
    ossMock,
    ossRegion: oss(`OSS_REGION`).replace(/^oss-/, ``),
    ossBucket: oss(`OSS_BUCKET`),
    ossAccessKeyId: oss(`OSS_ACCESS_KEY_ID`),
    ossAccessKeySecret: oss(`OSS_ACCESS_KEY_SECRET`),
    trustProxy: trustProxyEnv(env),
    quotaBytes: intEnv(env, `QUOTA_BYTES`, 500 * MIB),
    quotaDailyUploads: intEnv(env, `QUOTA_DAILY_UPLOADS`, 200),
    quotaDailyBytes: intEnv(env, `QUOTA_DAILY_BYTES`, 200 * MIB),
    ipOwnersPerHour: intEnv(env, `IP_OWNERS_PER_HOUR`, 5),
    ipOwnersPerDay: intEnv(env, `IP_OWNERS_PER_DAY`, 20),
    ipDailyUploads: intEnv(env, `IP_DAILY_UPLOADS`, 400),
    ipDailyBytes: intEnv(env, `IP_DAILY_BYTES`, 500 * MIB),
    globalDailyUploads: intEnv(env, `GLOBAL_DAILY_UPLOADS`, 5000),
    globalDailyBytes: intEnv(env, `GLOBAL_DAILY_BYTES`, 5 * GIB),
    signRateLimit: intEnv(env, `SIGN_RATE_LIMIT`, 60),
    uploadsPaused: boolEnv(env, `UPLOADS_PAUSED`),
    pendingTtlMin: intEnv(env, `PENDING_TTL_MIN`, 15),
    cleanupIntervalMs: intEnv(env, `JOB_CLEANUP_MS`, 10 * 60 * 1000),
    purgeIntervalMs: intEnv(env, `JOB_PURGE_MS`, 60 * 60 * 1000),
    cdnRefreshEnabled,
    cdnAccessKeyId: cdnRefreshEnabled ? required(env, `CDN_ACCESS_KEY_ID`) : ``,
    cdnAccessKeySecret: cdnRefreshEnabled ? required(env, `CDN_ACCESS_KEY_SECRET`) : ``,
    cdnRefreshTimeoutMs: positiveIntEnv(env, `CDN_REFRESH_TIMEOUT_MS`, 10_000),
  }

  if (config.port < 1 || config.port > 65535)
    throw new ConfigError(`PORT 不在有效范围`)
  return config
}

export const loggerOptions = {
  level: `info`,
  redact: {
    paths: [
      `req.headers.cookie`,
      `req.headers.authorization`,
      `res.headers["set-cookie"]`,
      `secret`,
      `token`,
      `code`,
      `recoveryCode`,
      `access_token`,
      `appSecret`,
      `accessKeySecret`,
      `*.secret`,
      `*.token`,
      `*.code`,
      `*.recoveryCode`,
      `*.access_token`,
      `*.appSecret`,
      `*.accessKeySecret`,
    ],
    censor: `[redacted]`,
  },
}
