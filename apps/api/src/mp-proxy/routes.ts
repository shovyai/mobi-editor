import type { FastifyInstance } from 'fastify'
import { ApiError } from '../accounts'
import { fetchPublicImage, SsrfError } from '../wechat-draft/ssrf'

const MAX_BODY_SIZE = 10 * 1024 * 1024
const WECHAT_ORIGIN = `https://api.weixin.qq.com`
const JSON_TYPE = `application/json`
const IMAGE_TYPES = { jpeg: `image/jpeg`, png: `image/png`, gif: `image/gif`, webp: `image/webp` }
const POST_PATHS = [
  `/cgi-bin/stable_token`,
  `/cgi-bin/media/uploadimg`,
  `/cgi-bin/material/add_material`,
]
const limit = { rateLimit: { max: 60, timeWindow: `1 minute` } }

export function isMpProxyPath(path: string) {
  return path.startsWith(`/mp-proxy/`) || path === `/fetch-image` || POST_PATHS.includes(path)
}

async function readUpstream(response: Response) {
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done)
          break
        size += value.byteLength
        if (size > MAX_BODY_SIZE)
          throw new Error(`Upstream response too large`)
        chunks.push(value)
      }
    }
    finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  }
  return Buffer.concat(chunks, size)
}

export async function registerMpProxy(app: FastifyInstance) {
  app.removeAllContentTypeParsers()
  app.addContentTypeParser(`*`, { parseAs: `buffer` }, (_request, body, done) => done(null, body))
  app.addHook(`onRequest`, async (_request, reply) => {
    reply.header(`cache-control`, `no-store`).header(`x-content-type-options`, `nosniff`)
  })

  if (app.prefix)
    app.get(`/health`, async () => ({ ok: true, service: `mp-proxy` }))

  app.get<{ Querystring: { url?: string } }>(`/fetch-image`, { config: limit }, async (request, reply) => {
    const url = request.query.url
    if (typeof url !== `string` || url.length > 4096)
      throw new ApiError(400, `BAD_URL`, `图片地址格式不正确`)
    try {
      const image = await fetchPublicImage(url)
      const mime = IMAGE_TYPES[image.kind]
      if (image.mime !== mime)
        throw new SsrfError(`type`)
      return reply.type(mime).send(image.bytes)
    }
    catch (error) {
      if (!(error instanceof SsrfError))
        throw error
      if (error.reason === `size`)
        throw new ApiError(413, `BAD_SIZE`, `图片大小不能超过 10MB`)
      if (error.reason === `type` || error.reason === `magic`)
        throw new ApiError(415, `BAD_IMAGE`, `目标地址没有返回支持的图片`)
      if (error.reason === `status` || error.reason === `timeout` || error.reason === `network`)
        throw new ApiError(502, `FETCH_FAILED`, `抓取图片失败`)
      throw new ApiError(403, `FETCH_BLOCKED`, `目标地址不允许下载`)
    }
  })

  for (const path of POST_PATHS) {
    app.post<{ Body: Buffer }>(path, { bodyLimit: MAX_BODY_SIZE, config: limit }, async (request, reply) => {
      const contentType = request.headers[`content-type`] ?? ``
      const mediaType = contentType.split(`;`)[0]?.trim().toLowerCase()
      if (mediaType !== (path === `/cgi-bin/stable_token` ? JSON_TYPE : `multipart/form-data`))
        throw new ApiError(415, `BAD_TYPE`, `请求类型不受支持`)
      const search = request.url.includes(`?`) ? request.url.slice(request.url.indexOf(`?`)) : ``
      try {
        const response = await fetch(`${WECHAT_ORIGIN}${path}${search}`, {
          method: `POST`,
          headers: { 'content-type': contentType },
          body: new Uint8Array(request.body),
          redirect: `error`,
          signal: AbortSignal.timeout(30_000),
        })
        const body = await readUpstream(response)
        const type = response.headers.get(`content-type`)?.split(`;`)[0]?.trim().toLowerCase()
        return reply.code(response.status).type(type === JSON_TYPE ? JSON_TYPE : `text/plain; charset=utf-8`).send(body)
      }
      catch {
        throw new ApiError(502, `PROXY_FAILED`, `微信接口暂时不可用`)
      }
    })
  }
}
