import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'
import type { Db } from './db'
import type { CdnRefresher, ModerationService } from './services'
import type { ObjectStorage } from './storage'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import Fastify from 'fastify'
import {
  ApiError,
  hashIp,
  isLocalSessionHost,
  ownerView,
  readSession,
  sessionCookieName,
  sessionCookieOptions,
} from './accounts'
import {
  completeUpload,
  deleteAsset,
  listAssets,
  markAssetUsed,
  matchesMagic,
  reserveUpload,
} from './assets'
import { createCdnRefresher } from './cdn'
import { loggerOptions } from './config'
import { startJobLoops } from './jobs'
import { readLimits } from './limits'
import { registerLocalImages } from './local-images'
import { MAX_UPLOAD_BYTES, receiveLocalUpload } from './local-upload'
import { isMpProxyPath, registerMpProxy } from './mp-proxy/routes'
import {
  createOwner,
  deleteOwner,
  forgetBrowser,
  restoreOwner,
  rotateRecoveryCode,
  uploadStatus,
} from './owners'
import { fetchRemoteImage } from './remote-image'
import { NoopModeration } from './services'
import { registerWeb, requestOrigin } from './web'
import { readWechatDraftSettings } from './wechat-draft/config'
import { registerWechatDraftRoutes } from './wechat-draft/routes'

export interface AppDeps {
  config: AppConfig
  db: Db
  storage: ObjectStorage
  moderation?: ModerationService
  cdn?: CdnRefresher
  startJobs?: boolean
  now?: () => Date
  logStream?: NodeJS.WritableStream
  lookupPublicIp?: () => Promise<string>
}

declare module 'fastify' {
  interface FastifyRequest {
    mobiUser: Awaited<ReturnType<typeof readSession>>
  }
}

const objectSchema = { type: `object`, additionalProperties: false } as const
const emptyQuery = { ...objectSchema, properties: {} }

function oneHeader(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

const userHits = new Map<string, number[]>()

function allowUser(userId: string) {
  const now = Date.now()
  const recent = (userHits.get(userId) ?? []).filter(time => now - time < 60_000)
  if (recent.length >= 120)
    return false
  recent.push(now)
  userHits.set(userId, recent)
  if (userHits.size > 5000) {
    for (const [id, hits] of userHits) {
      if (now - (hits.at(-1) ?? 0) >= 60_000)
        userHits.delete(id)
    }
    for (const id of userHits.keys()) {
      if (userHits.size <= 5000)
        break
      userHits.delete(id)
    }
  }
  return true
}

export async function createApp(deps: AppDeps) {
  const { config, db, storage } = deps
  const moderation = deps.moderation ?? new NoopModeration()
  const now = deps.now ?? (() => new Date())
  const app = Fastify({
    trustProxy: config.trustProxy,
    disableRequestLogging: true,
    logger: deps.logStream ? { ...loggerOptions, stream: deps.logStream } : loggerOptions,
    ajv: { customOptions: { coerceTypes: true, removeAdditional: false } },
  })
  const cdn = deps.cdn ?? createCdnRefresher(config, {
    info(fields, message) {
      app.log.info(fields, message)
    },
  })
  app.removeContentTypeParser(`application/json`)
  app.addContentTypeParser(`application/json`, { parseAs: `string` }, (_request, body, done) => {
    const text = typeof body === `string` ? body : ``
    if (!text.trim()) {
      done(null, {})
      return
    }
    try {
      done(null, JSON.parse(text))
    }
    catch {
      const error = new Error(`请求格式不正确`) as Error & { statusCode: number }
      error.statusCode = 400
      done(error, undefined)
    }
  })

  await app.register(cookie)
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin)
        callback(null, false)
      else
        callback(null, config.publicWebOrigins.includes(origin))
    },
    credentials: true,
    methods: [`GET`, `POST`, `DELETE`, `OPTIONS`],
    allowedHeaders: [`Content-Type`, `X-Mobi-Request`],
  })
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: `1 minute`,
  })
  const local = config.storageDriver === `local`
  if (local) {
    await app.register(multipart, {
      limits: { fileSize: MAX_UPLOAD_BYTES + 1, files: 1, fields: 8, fieldSize: 4096 },
    })
  }

  app.addHook(`onRequest`, async (request, reply) => {
    reply.header(`cache-control`, `no-store`)
    const path = request.url.split(`?`)[0]
    const origin = oneHeader(request.headers.origin)
    const allowed = !!origin && (config.publicWebOrigins.includes(origin)
      || ((!config.apiOrigin || config.staticWebDir) && origin === requestOrigin(request)))
    if (isMpProxyPath(path ?? ``)) {
      if (origin && !allowed)
        await reply.code(403).send({ error: { code: `CSRF`, message: `请求来源不被允许` } })
      return
    }
    if (request.method === `GET` || request.method === `HEAD` || request.method === `OPTIONS`)
      return
    if (!allowed) {
      await reply.code(403).send({ error: { code: `CSRF`, message: `请求来源不被允许` } })
      return
    }
    if (local && (path === `/v1/local-upload` || path === `/v1/oss-mock`))
      return
    if (oneHeader(request.headers[`x-mobi-request`]) !== `1`)
      await reply.code(403).send({ error: { code: `CSRF`, message: `缺少请求标记` } })
  })

  app.addHook(`onResponse`, async (request, reply) => {
    request.log.info({
      method: request.method,
      path: request.url.split(`?`)[0],
      status: reply.statusCode,
    }, `request`)
  })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError)
      return reply.code(error.statusCode).send({ error: { code: error.code, message: error.message } })
    const statusCode = typeof error === `object` && error && `statusCode` in error ? Number(error.statusCode) : 500
    if (statusCode === 429)
      return reply.code(429).send({ error: { code: `RATE_LIMIT`, message: `操作太频繁，请稍后再试` } })
    if (statusCode >= 400 && statusCode < 500) {
      const tooLarge = statusCode === 413
      const path = request.url.split(`?`)[0] ?? ``
      const tooLargeMessage = path.startsWith(`/v1/wechat/`)
        ? `推送内容超过 3MB（正文 + 封面）`
        : `图片大小不能超过 10MB`
      return reply.code(statusCode).send({
        error: {
          code: tooLarge ? `BAD_SIZE` : `BAD_REQUEST`,
          message: tooLarge ? tooLargeMessage : `请求格式不正确`,
        },
      })
    }
    request.log.error({ name: error instanceof Error ? error.name : `Error` }, `unhandled`)
    return reply.code(500).send({ error: { code: `INTERNAL`, message: `服务暂时不可用` } })
  })

  function useSecureCookie(request: FastifyRequest) {
    const forwarded = oneHeader(request.headers[`x-forwarded-proto`])?.split(`,`)[0]?.trim().toLowerCase()
    if (request.protocol === `https` || forwarded === `https`)
      return true
    return config.apiOrigin.startsWith(`https://`) && !isLocalSessionHost(request.hostname)
  }

  function sessionToken(request: FastifyRequest) {
    const secure = useSecureCookie(request)
    // Public HTTPS origins keep the __Host- cookie requirement.
    return request.cookies[sessionCookieName(secure)]
      ?? (secure && isLocalSessionHost(request.hostname) ? request.cookies[sessionCookieName(false)] : undefined)
  }

  function writeSession(reply: FastifyReply, request: FastifyRequest, token: string | null) {
    const secure = useSecureCookie(request)
    const name = sessionCookieName(secure)
    const options = sessionCookieOptions(secure)
    if (token) {
      reply.setCookie(name, token, options)
      return
    }
    reply.clearCookie(name, options)
    if (secure && request.cookies[sessionCookieName(false)])
      reply.clearCookie(sessionCookieName(false), sessionCookieOptions(false))
  }

  async function currentOwner(request: FastifyRequest, reply: FastifyReply) {
    const token = sessionToken(request)
    if (!token)
      return null
    const owner = await readSession(db, token)
    if (!owner)
      return null
    if (owner.refreshed)
      writeSession(reply, request, token)
    return owner
  }

  async function requireOwner(request: FastifyRequest, reply: FastifyReply) {
    const owner = await currentOwner(request, reply)
    if (!owner)
      throw new ApiError(401, `UNAUTHENTICATED`, `还没有图片空间`)
    if (!allowUser(owner.id))
      throw new ApiError(429, `RATE_LIMIT`, `操作太频繁，请稍后再试`)
    return owner
  }

  function clientMeta(request: FastifyRequest) {
    return {
      ipHash: hashIp(config.sessionSecret, request.ip),
      userAgent: oneHeader(request.headers[`user-agent`]) ?? null,
      now: now(),
    }
  }

  let statusCache: { at: number, body: { uploadsOpen: boolean, reason?: string } } | null = null

  app.get(`/health`, { schema: { querystring: emptyQuery }, config: { rateLimit: false } }, async () => {
    await db.query(`select 1 as ok`)
    return { ok: true }
  })

  app.get(`/v1/status`, { schema: { querystring: emptyQuery } }, async () => {
    const clock = now()
    if (statusCache && clock.getTime() - statusCache.at < 30_000)
      return statusCache.body
    const body = await uploadStatus(db, config, clock)
    statusCache = { at: clock.getTime(), body }
    return body
  })

  app.get(`/v1/owner`, { schema: { querystring: emptyQuery } }, async (request, reply) => {
    const owner = await currentOwner(request, reply)
    if (!owner)
      return { owner: null }
    const limits = await readLimits(db, config)
    return { owner: ownerView(owner, limits.quotaBytes) }
  })

  app.post(`/v1/owner`, {
    schema: { body: { ...objectSchema, properties: {} }, querystring: emptyQuery },
  }, async (request, reply) => {
    const existing = await currentOwner(request, reply)
    const limits = await readLimits(db, config)
    if (existing)
      return { owner: ownerView(existing, limits.quotaBytes) }
    const meta = clientMeta(request)
    const created = await createOwner(db, { ...meta, limits })
    writeSession(reply, request, created.token)
    return { owner: created.owner }
  })

  app.post(`/v1/owner/recovery-code`, {
    schema: { body: { ...objectSchema, properties: {} }, querystring: emptyQuery },
  }, async (request, reply) => {
    const owner = await requireOwner(request, reply)
    const code = await rotateRecoveryCode(db, owner.id, now())
    reply.header(`cache-control`, `no-store`)
    return { code }
  })

  app.post(`/v1/owner/restore`, {
    schema: {
      body: {
        ...objectSchema,
        required: [`code`],
        properties: {
          code: { type: `string`, minLength: 1, maxLength: 64 },
          mode: { type: `string`, enum: [`switch`, `merge`] },
        },
      },
      querystring: emptyQuery,
    },
  }, async (request, reply) => {
    const body = request.body as { code: string, mode?: `switch` | `merge` }
    const limits = await readLimits(db, config)
    const result = await restoreOwner(db, {
      code: body.code,
      mode: body.mode,
      current: await currentOwner(request, reply),
      ...clientMeta(request),
      limits,
    })
    if (result.needsChoice) {
      return {
        needsChoice: true,
        currentAssets: result.currentAssets,
        currentHasRecoveryCode: result.currentHasRecoveryCode,
      }
    }
    writeSession(reply, request, result.token)
    return { owner: result.owner }
  })

  app.post(`/v1/owner/forget-this-browser`, {
    schema: { body: { ...objectSchema, properties: {} }, querystring: emptyQuery },
  }, async (request, reply) => {
    const token = sessionToken(request)
    if (token)
      await forgetBrowser(db, token)
    writeSession(reply, request, null)
    return { ok: true }
  })

  app.delete(`/v1/owner`, {
    schema: {
      body: {
        ...objectSchema,
        required: [`confirm`],
        properties: { confirm: { type: `string` } },
      },
      querystring: emptyQuery,
    },
  }, async (request, reply) => {
    const body = request.body as { confirm: string }
    if (body.confirm !== `删除`)
      throw new ApiError(400, `BAD_CONFIRM`, `请输入「删除」`)
    const owner = await requireOwner(request, reply)
    const token = sessionToken(request) ?? ``
    await deleteOwner(db, owner.id, token, now())
    writeSession(reply, request, null)
    return { ok: true }
  })

  const REMOTE_MIME = { jpeg: `image/jpeg`, png: `image/png`, gif: `image/gif`, webp: `image/webp` } as const

  app.post(`/v1/assets/fetch-remote`, {
    schema: {
      body: {
        ...objectSchema,
        required: [`url`],
        properties: {
          url: { type: `string`, minLength: 8, maxLength: 4096, pattern: `^https?://` },
        },
      },
      querystring: emptyQuery,
    },
    config: {
      rateLimit: {
        max: 60,
        timeWindow: `1 hour`,
      },
    },
  }, async (request, reply) => {
    await requireOwner(request, reply)
    const { url } = request.body as { url: string }
    const image = await fetchRemoteImage(url)
    reply.header(`Content-Type`, REMOTE_MIME[image.kind])
    reply.header(`Cache-Control`, `no-store`)
    return reply.send(image.bytes)
  })

  function withRequestImageOrigin<T extends { url: string }>(asset: T, request: FastifyRequest): T {
    return asset.url.startsWith(`/u/`)
      ? { ...asset, url: `${config.imgOrigin || requestOrigin(request)}${asset.url}` }
      : asset
  }

  const limitAssetSign = app.rateLimit({ max: config.signRateLimit, timeWindow: `10 minutes` })
  for (const path of [`/v1/assets/uploads`, `/v1/assets/sign`]) {
    app.post(path, {
      schema: {
        body: {
          ...objectSchema,
          required: [`fileName`, `mime`, `size`, `sha256`],
          properties: {
            fileName: { type: `string`, minLength: 1, maxLength: 180 },
            mime: { type: `string` },
            size: { type: `integer`, minimum: 1, maximum: 10 * 1024 * 1024 },
            sha256: { type: `string`, pattern: `^[a-fA-F0-9]{64}$` },
            width: { type: [`integer`, `null`], minimum: 1, maximum: 20000 },
            height: { type: [`integer`, `null`], minimum: 1, maximum: 20000 },
          },
        },
        querystring: emptyQuery,
      },
      config: { rateLimit: false },
      onRequest: limitAssetSign,
    }, async (request, reply) => {
      const owner = await requireOwner(request, reply)
      const limits = await readLimits(db, config)
      const body = request.body as {
        fileName: string
        mime: string
        size: number
        sha256: string
        width?: number | null
        height?: number | null
      }
      const reserved = await reserveUpload(db, config, owner, {
        fileName: body.fileName,
        mime: body.mime,
        size: body.size,
        sha256: body.sha256.toLowerCase(),
        width: body.width ?? null,
        height: body.height ?? null,
      }, { ...clientMeta(request), limits, requestOrigin: requestOrigin(request) })
      return reserved.duplicate ? { ...reserved, asset: withRequestImageOrigin(reserved.asset, request) } : reserved
    })
  }

  app.post(`/v1/assets/:assetId/complete`, {
    schema: {
      params: {
        ...objectSchema,
        required: [`assetId`],
        properties: { assetId: { type: `string`, pattern: `^[\\w-]{8,40}$` } },
      },
      body: { ...objectSchema, properties: {} },
      querystring: emptyQuery,
    },
  }, async (request, reply) => {
    const owner = await requireOwner(request, reply)
    const assetId = (request.params as { assetId: string }).assetId
    return withRequestImageOrigin(await completeUpload(db, storage, moderation, owner.id, assetId), request)
  })

  app.get(`/v1/assets`, {
    schema: {
      querystring: {
        ...objectSchema,
        properties: {
          cursor: { type: `string`, maxLength: 200 },
          limit: { type: `integer`, minimum: 1, maximum: 40 },
        },
      },
    },
  }, async (request, reply) => {
    const owner = await requireOwner(request, reply)
    const query = request.query as { cursor?: string, limit?: number }
    const result = await listAssets(db, owner.id, query.cursor, query.limit ?? 40)
    return { ...result, assets: result.assets.map(asset => withRequestImageOrigin(asset, request)) }
  })

  app.post(`/v1/assets/:id/used`, {
    schema: {
      params: {
        ...objectSchema,
        required: [`id`],
        properties: { id: { type: `string`, pattern: `^[\\w-]{8,40}$` } },
      },
      body: { ...objectSchema, properties: {} },
      querystring: emptyQuery,
    },
  }, async (request, reply) => {
    const owner = await requireOwner(request, reply)
    await markAssetUsed(db, owner.id, (request.params as { id: string }).id)
    return { ok: true }
  })

  app.delete(`/v1/assets/:id`, {
    schema: {
      params: {
        ...objectSchema,
        required: [`id`],
        properties: { id: { type: `string`, pattern: `^[\\w-]{8,40}$` } },
      },
      querystring: emptyQuery,
    },
  }, async (request, reply) => {
    const owner = await requireOwner(request, reply)
    await deleteAsset(db, owner.id, (request.params as { id: string }).id)
    return { ok: true }
  })

  if (local) {
    for (const path of [`/v1/local-upload`, `/v1/oss-mock`]) {
      app.post(path, async (request, reply) => {
        await receiveLocalUpload({ request, db, storage, secret: config.sessionSecret, now, matchesMagic })
        return reply.code(201).type(`application/xml`).send(`<PostResponse></PostResponse>`)
      })
    }
    registerLocalImages(app, storage)
  }

  await app.register(registerMpProxy, { prefix: `/mp-proxy` })
  await app.register(registerMpProxy)
  const draftSettings = readWechatDraftSettings({
    ...process.env,
    WECHAT_DRAFT_ENABLED: process.env.WECHAT_DRAFT_ENABLED ?? String(config.wechatDraftEnabled),
    SESSION_SECRET: process.env.SESSION_SECRET ?? config.sessionSecret,
    IMG_ORIGIN: process.env.IMG_ORIGIN ?? config.imgOrigin,
  })
  await registerWeb(app, config, draftSettings.enabled)

  await registerWechatDraftRoutes(app, {
    db,
    storage,
    now,
    requireOwner,
    logger: app.log,
    apiOrigin: config.apiOrigin,
    settings: draftSettings,
    ...(deps.lookupPublicIp ? { lookupPublicIp: deps.lookupPublicIp } : {}),
  })

  // Grok: wechat-draft hook goes here
  if (deps.startJobs) {
    const stop = startJobLoops({
      db,
      storage,
      cdn,
      cleanupIntervalMs: config.cleanupIntervalMs,
      purgeIntervalMs: config.purgeIntervalMs,
      pendingTtlMin: config.pendingTtlMin,
      onError: (error, job) => {
        void error
        app.log.error({ job }, `job failed`)
      },
      onResult: (counts, job) => {
        app.log.info({ job, ...counts }, `job complete`)
      },
    })
    app.addHook(`onClose`, async () => {
      stop()
    })
  }

  return app
}
