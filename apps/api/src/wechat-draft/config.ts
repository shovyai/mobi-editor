export type ContentMeasure = `html` | `text`
export type GifMode = `static` | `material`

export interface WechatDraftSettings {
  enabled: boolean
  apiOrigin: string
  egressIp: string
  maxImages: number
  perOwnerHour: number
  perOwnerDay: number
  perAppidDay: number
  concurrency: number
  imageConcurrency: number
  jobTimeoutMs: number
  imageTimeoutMs: number
  maxEdge: number
  gifMode: GifMode
  contentMaxChars: number
  contentMeasure: ContentMeasure
  thirdPartyImages: boolean
  imgOrigin: string
  sessionSecret: string
  oss: {
    region: string
    bucket: string
    accessKeyId: string
    accessKeySecret: string
  }
}

function intEnv(env: Record<string, string | undefined>, key: string, fallback: number) {
  const raw = env[key]?.trim()
  if (!raw)
    return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0)
    throw new Error(`${key} 必须是非负整数`)
  return value
}

function positiveInt(env: Record<string, string | undefined>, key: string, fallback: number) {
  const value = intEnv(env, key, fallback)
  if (value < 1)
    throw new Error(`${key} 必须是正整数`)
  return value
}

function disabledSettings(): WechatDraftSettings {
  return {
    enabled: false,
    apiOrigin: ``,
    egressIp: ``,
    maxImages: 40,
    perOwnerHour: 10,
    perOwnerDay: 50,
    perAppidDay: 30,
    concurrency: 3,
    imageConcurrency: 3,
    jobTimeoutMs: 600_000,
    imageTimeoutMs: 60_000,
    maxEdge: 4000,
    gifMode: `static`,
    contentMaxChars: 20000,
    contentMeasure: `html`,
    thirdPartyImages: true,
    imgOrigin: ``,
    sessionSecret: ``,
    oss: { region: ``, bucket: ``, accessKeyId: ``, accessKeySecret: `` },
  }
}

export function readWechatDraftSettings(env: Record<string, string | undefined> = process.env): WechatDraftSettings {
  if (env.WECHAT_DRAFT_ENABLED?.trim() !== `true`)
    return disabledSettings()

  const sessionSecret = env.SESSION_SECRET?.trim() ?? ``
  if (sessionSecret.length < 32)
    throw new Error(`推送草稿需要至少 32 个字符的 SESSION_SECRET`)

  const apiOrigin = (env.WECHAT_API_ORIGIN?.trim() || `https://api.weixin.qq.com`).replace(/\/$/, ``)
  const imgOrigin = (env.IMG_ORIGIN?.trim() || ``).replace(/\/$/, ``)
  const measure: ContentMeasure = env.WECHAT_DRAFT_CONTENT_MEASURE?.trim() === `html` ? `html` : `text`
  const region = (env.OSS_REGION?.trim() || ``).replace(/^oss-/, ``)
  const gifMode: GifMode = env.WECHAT_DRAFT_GIF_MODE?.trim() === `material` ? `material` : `static`

  return {
    enabled: true,
    apiOrigin,
    egressIp: env.WECHAT_DRAFT_EGRESS_IP?.trim() || ``,
    maxImages: intEnv(env, `WECHAT_DRAFT_MAX_IMAGES`, 40),
    perOwnerHour: intEnv(env, `WECHAT_DRAFT_PER_OWNER_HOUR`, 10),
    perOwnerDay: intEnv(env, `WECHAT_DRAFT_PER_OWNER_DAY`, 50),
    perAppidDay: intEnv(env, `WECHAT_DRAFT_PER_APPID_DAY`, 30),
    concurrency: Math.max(1, intEnv(env, `WECHAT_DRAFT_CONCURRENCY`, 3)),
    imageConcurrency: Math.max(1, intEnv(env, `WECHAT_DRAFT_IMAGE_CONCURRENCY`, 3)),
    jobTimeoutMs: positiveInt(env, `WECHAT_DRAFT_JOB_TIMEOUT_MS`, 600_000),
    imageTimeoutMs: positiveInt(env, `WECHAT_DRAFT_IMAGE_TIMEOUT_MS`, 60_000),
    maxEdge: positiveInt(env, `WECHAT_DRAFT_MAX_EDGE`, 4000),
    gifMode,
    contentMaxChars: intEnv(env, `WECHAT_DRAFT_CONTENT_MAX_CHARS`, 20000),
    contentMeasure: measure,
    thirdPartyImages: env.WECHAT_DRAFT_THIRD_PARTY_IMAGES?.trim() !== `false`,
    imgOrigin,
    sessionSecret,
    oss: {
      region,
      bucket: env.OSS_BUCKET?.trim() ?? ``,
      accessKeyId: env.OSS_ACCESS_KEY_ID?.trim() ?? ``,
      accessKeySecret: env.OSS_ACCESS_KEY_SECRET?.trim() ?? ``,
    },
  }
}
