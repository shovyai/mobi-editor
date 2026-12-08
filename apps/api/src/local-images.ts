import type { FastifyInstance } from 'fastify'
import type { ObjectStorage } from './storage'
import { createHash } from 'node:crypto'
import { MAX_UPLOAD_BYTES } from './local-upload'
import { PUBLIC_OBJECT_KEY } from './storage'
import { imagePipeline } from './wechat-draft/local-image-process'

const types = new Set([`image/jpeg`, `image/png`, `image/gif`])
const immutable = `public, max-age=31536000, immutable`

export function registerLocalImages(app: FastifyInstance, storage: ObjectStorage) {
  app.get<{ Params: { '*': string }, Querystring: { "w"?: string, 'x-oss-process'?: string } }>(`/u/*`, async (request, reply) => {
    const key = `u/${request.params[`*`]}`
    if (!PUBLIC_OBJECT_KEY.test(key))
      return reply.callNotFound()
    const found = await storage.head(key)
    if (!found || !types.has(found.mime))
      return reply.callNotFound()

    const process = request.query[`x-oss-process`]
    const directive = typeof process === `string` ? process : ``
    const requested = request.query.w ?? /(?:^|[,/])w_(\d+)/.exec(directive)?.[1]
    const width = typeof requested === `string` && /^\d+$/.test(requested) && found.mime !== `image/gif`
      ? Math.max(64, Math.min(2560, Number(requested)))
      : 0
    const format = /(?:^|\/)format,(webp|png|jpe?g)(?:\/|$)/.exec(directive)?.[1]
    let mime = found.mime
    if (width && format)
      mime = format === `webp` || format === `png` ? `image/${format}` : `image/jpeg`

    const revision = found.etag ?? createHash(`sha256`).update(found.body ?? key).digest(`hex`)
    const etag = `"${revision}-${width}-${mime.split(`/`)[1]}"`
    const validators = request.headers[`if-none-match`]?.split(`,`).map(value => value.trim().replace(/^W\//, ``))
    if (validators?.some(value => value === etag || value === `*`))
      return reply.headers({ etag, 'cache-control': immutable, 'x-content-type-options': `nosniff` }).code(304).send()

    try {
      let body: Buffer | NodeJS.ReadableStream | undefined
      if (width && found.size <= MAX_UPLOAD_BYTES) {
        const bytes = found.body ?? await storage.getRange(key, 0, found.size - 1)
        if (!bytes)
          return reply.callNotFound()
        const pipeline = imagePipeline().resize({ width, withoutEnlargement: true }).toFormat(mime === `image/webp` ? `webp` : mime === `image/png` ? `png` : `jpeg`)
        const converted = pipeline.toBuffer()
        pipeline.end(bytes)
        body = await converted
      }
      else if (width) {
        return reply.code(413).send()
      }
      else {
        body = storage.getStream ? await storage.getStream(key) : found.body
      }
      if (!body)
        return reply.callNotFound()
      if (!width)
        reply.header(`content-length`, found.size)
      return reply.type(mime).headers({ etag, 'cache-control': immutable, 'x-content-type-options': `nosniff` }).send(body)
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === `ENOENT`)
        return reply.callNotFound()
      if (width)
        return reply.code(422).send()
      throw error
    }
  })
}
