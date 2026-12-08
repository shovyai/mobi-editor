import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { AppConfig } from './config'
import { realpath, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import fastifyStatic from '@fastify/static'

export function requestOrigin(request: FastifyRequest): string {
  try {
    const origin = new URL(`${request.protocol}://${request.host}`)
    if (![`http:`, `https:`].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== `/` || origin.search || origin.hash)
      return ``
    return origin.origin
  }
  catch {
    return ``
  }
}

export async function registerWeb(app: FastifyInstance, config: AppConfig, wechatDraftEnabled: boolean) {
  const browserConfig = JSON.stringify({
    assetLibraryEnabled: true,
    apiOrigin: config.publicApiOrigin,
    imgOrigin: config.publicImgOrigin,
    mpProxyOrigin: `/mp-proxy`,
    wechatDraftEnabled,
    imgThumbs: true,
  })
  app.get(`/config.js`, async (_request, reply) => reply
    .type(`application/javascript; charset=utf-8`)
    .header(`cache-control`, `no-store`)
    .send(`window.__MOBI_CONFIG__ = ${browserConfig};\n`))

  if (!config.staticWebDir)
    return
  const root = await realpath(config.staticWebDir).catch(() => null)
  if (!root || !await stat(root).then(info => info.isDirectory(), () => false))
    return

  await app.register(fastifyStatic, { root, serve: false, cacheControl: false, dotfiles: `deny` })
  app.setNotFoundHandler(async (request, reply) => {
    const path = request.url.split(`?`)[0] ?? `/`
    if (![`GET`, `HEAD`].includes(request.method) || /^\/(?:v1|u|mp-proxy|cgi-bin|fetch-image|health|config\.js)(?:\/|$)/.test(path))
      return reply.code(404).send({ message: `Not Found` })

    let name: string
    try {
      name = decodeURIComponent(path).replace(/^\/+/, ``)
    }
    catch {
      return reply.code(400).send()
    }
    if (name.includes(`\\`) || name.includes(`\0`) || name.split(`/`).some(part => part.startsWith(`.`)))
      return reply.code(404).send()

    const file = await realpath(resolve(root, name)).catch(() => null)
    if (file && file !== root && !file.startsWith(root + sep))
      return reply.code(404).send()
    const candidate = file ? await stat(file).catch(() => null) : null
    if (candidate?.isFile()) {
      const immutable = !name.endsWith(`.html`) && (name.startsWith(`static/`) || /-[\w-]{8,}\.\w+$/.test(name))
      return reply.header(`cache-control`, immutable ? `public, max-age=31536000, immutable` : `no-cache`).sendFile(name)
    }
    const index = name ? `${name.replace(/\/$/, ``)}/index.html` : `index.html`
    for (const entry of new Set([...(candidate?.isDirectory() ? [index] : []), `index.html`])) {
      const actual = await realpath(resolve(root, entry)).catch(() => null)
      if (actual?.startsWith(root + sep) && await stat(actual).then(info => info.isFile(), () => false))
        return reply.header(`cache-control`, `no-cache`).sendFile(entry)
    }
    return reply.code(404).send({ message: `Not Found` })
  })
}
