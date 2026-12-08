import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { createApp } from '../src/app'
import { loadConfig } from '../src/config'
import { createLocalDiskStorage } from '../src/storage'
import { browserHeaders, sessionCookie, testEnv } from './env'
import { createTestApp } from './helpers'

function multipart(fields: Record<string, string>, body: Buffer, mime = `image/png`) {
  const boundary = `mobi-test-boundary`
  const entries = Object.entries(fields).map(([name, value]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
  ).join(``)
  const file = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="image.png"\r\nContent-Type: ${mime}\r\n\r\n`
  return {
    headers: { "origin": browserHeaders.origin, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(entries + file), body, Buffer.from(`\r\n--${boundary}--\r\n`)]),
  }
}

it(`binds a production upload to a pending reservation, expiry, exact MIME and size, and serves cached thumbnails`, async () => {
  const root = await mkdtemp(join(tmpdir(), `mobi-upload-`))
  const context = await createTestApp()
  const config = loadConfig(testEnv({ NODE_ENV: `production`, OSS_MOCK: `false`, STORAGE_DRIVER: `local`, API_ORIGIN: ``, IMG_ORIGIN: `` }))
  const storage = createLocalDiskStorage(root)
  let clock = Date.now()
  const app = await createApp({ config, db: context.db, storage, now: () => new Date(clock) })
  try {
    const headers = { ...browserHeaders, "host": `api.example.com`, 'x-forwarded-proto': `https`, 'x-forwarded-host': `mobi.example.com` }
    const owner = await app.inject({ method: `POST`, url: `/v1/owner`, headers, payload: {} })
    expect(owner.statusCode).toBe(200)
    const png = await sharp({ create: { width: 128, height: 96, channels: 3, background: `red` } }).png().toBuffer()
    const reserve = () => app.inject({
      method: `POST`,
      url: `/v1/assets/sign`,
      headers: { ...headers, cookie: sessionCookie(owner.headers) },
      payload: { fileName: `image.png`, mime: `image/png`, size: png.length, sha256: `a`.repeat(64) },
    })
    const signed = await reserve()
    expect(signed.statusCode).toBe(200)
    const { upload, assetId } = signed.json()
    expect(new URL(upload.url).origin).toBe(`https://mobi.example.com`)
    const url = new URL(upload.url).pathname
    const post = (fields: Record<string, string>, bytes = png, type = `image/png`) =>
      app.inject({ method: `POST`, url, ...multipart(fields, bytes, type) })
    const fields = upload.fields as Record<string, string>
    const key = fields.key!
    expect((await post({ key })).statusCode).toBe(403)
    expect((await post({ ...fields, policy: `${fields.policy}x` })).statusCode).toBe(403)
    expect((await post({ ...fields, key: key.replace(/\.png$/, `.gif`) })).statusCode).toBe(403)
    expect((await post(fields, png, `text/html`)).statusCode).toBe(415)
    expect((await post(fields, Buffer.alloc(png.length))).statusCode).toBe(415)
    expect((await post(fields, Buffer.concat([png, Buffer.from([0])]))).statusCode).toBe(413)
    clock += 11 * 60_000
    expect((await post(fields)).statusCode).toBe(403)
    clock -= 11 * 60_000
    expect((await post(fields)).statusCode).toBe(201)
    expect((await post(fields)).statusCode).toBe(409)

    const complete = await app.inject({
      method: `POST`,
      url: `/v1/assets/${assetId}/complete`,
      headers: { ...headers, cookie: sessionCookie(owner.headers) },
      payload: {},
    })
    expect(complete.json().url).toBe(`https://mobi.example.com/${key}`)
    const original = await app.inject(`/${key}`)
    expect(original.rawPayload).toEqual(png)
    expect(original.headers).toMatchObject({
      'content-type': `image/png`,
      'cache-control': `public, max-age=31536000, immutable`,
      'x-content-type-options': `nosniff`,
    })
    expect((await app.inject({ url: `/${key}`, headers: { 'if-none-match': original.headers.etag } })).statusCode).toBe(304)
    const thumb = await app.inject(`/${key}?x-oss-process=image/resize,w_40/format,webp`)
    expect(thumb.headers[`content-type`]).toBe(`image/webp`)
    expect(thumb.headers.etag).not.toBe(original.headers.etag)
    expect((await sharp(thumb.rawPayload).metadata()).width).toBe(64)
  }
  finally {
    await app.close()
    await context.app.close()
    await context.client.close()
    await rm(root, { recursive: true, force: true })
  }
})
