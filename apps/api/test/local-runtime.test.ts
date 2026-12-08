import { mkdir, mkdtemp, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createApp } from '../src/app'
import { loadConfig } from '../src/config'
import { openDatabase } from "../src/runtime"
import * as storage from '../src/storage'
import { ipv4Rejection } from '../src/wechat-draft/ssrf'
import { createTestApp } from './helpers'

const roots: string[] = []
async function tempDir() {
  const root = await mkdtemp(join(tmpdir(), `mobi-local-`))
  roots.push(root)
  return root
}

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it(`opens and migrates a persistent database and reuses the session secret`, async () => {
  const dataDir = await tempDir()
  const env = { NODE_ENV: `production`, DATA_DIR: dataDir }
  const config = loadConfig(env)
  expect(config.storageDriver).toBe(`local`)
  expect(config.wechatDraftEnabled).toBe(true)
  expect(config.sessionSecret).toMatch(/^[a-f0-9]{64}$/)
  expect(loadConfig(env).sessionSecret).toBe(config.sessionSecret)
  expect((await stat(join(dataDir, `.session-secret`))).mode & 0o777).toBe(0o600)

  const first = await openDatabase(config)
  const migrations = await first.db.query(`select id from schema_migrations order by id`)
  await first.close()
  const second = await openDatabase(config)
  try {
    expect(migrations.rows.length).toBeGreaterThan(0)
    expect((await second.db.query(`select id from schema_migrations order by id`)).rows).toEqual(migrations.rows)
  }
  finally {
    await second.close()
  }
})

it(`reopens disk objects with bounded range reads and missing sidecar fallback`, async () => {
  const root = await tempDir()
  const key = `u/demo/2026/09/abcdefghijklmnopqrstuv.png`
  const first = storage.createLocalDiskStorage(root)
  await first.put(key, Buffer.from(`abcdef`), `image/png`)
  await unlink(join(root, `${key}.mime`))
  const second = storage.createLocalDiskStorage(root)
  expect(await second.head(key)).toMatchObject({ size: 6, mime: `image/png` })
  expect(await second.getRange(key, 2, 3)).toEqual(Buffer.from(`cd`))
  expect(await second.list(`u/`)).toEqual([key])
  await second.delete(key)
  expect(await second.head(key)).toBeNull()
  await expect(second.put(`../escape.png`, Buffer.from(`abc`), `image/png`)).rejects.toThrow()
})

it(`serves runtime config and SPA fallback with distinct caching and reserved routes`, async () => {
  const root = await tempDir()
  await writeFile(join(root, `index.html`), `<h1>墨笔</h1>`)
  await mkdir(join(root, `static`))
  await writeFile(join(root, `static`, `bundle.js`), `export default 1`)
  const ctx = await createTestApp()
  const config = loadConfig({ STATIC_WEB_DIR: root, SESSION_SECRET: `local-test-session-secret-long-enough`, WECHAT_DRAFT_ENABLED: `false` })
  const app = await createApp({ config, db: ctx.db, storage: ctx.storage })
  try {
    const runtimeConfig = await app.inject(`/config.js`)
    expect(runtimeConfig.headers[`content-type`]).toBe(`application/javascript; charset=utf-8`)
    expect(runtimeConfig.headers[`cache-control`]).toBe(`no-store`)
    expect(runtimeConfig.body).toContain(`"mpProxyOrigin":"/mp-proxy"`)
    expect(runtimeConfig.body).toContain(`"apiOrigin":""`)
    expect(runtimeConfig.body).toContain(`"wechatDraftEnabled":false`)
    const asset = await app.inject(`/static/bundle.js`)
    expect(asset.body).toBe(`export default 1`)
    expect(asset.headers[`cache-control`]).toBe(`public, max-age=31536000, immutable`)
    const spa = await app.inject(`/editor/recent`)
    expect(spa.body).toBe(`<h1>墨笔</h1>`)
    expect(spa.headers[`cache-control`]).toBe(`no-cache`)
    expect((await app.inject(`/v1/missing`)).statusCode).toBe(404)
    const owner = await app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { "host": `192.168.1.50:8080`, "origin": `http://192.168.1.50:8080`, 'x-mobi-request': `1` },
      payload: {},
    })
    expect(owner.statusCode).toBe(200)
  }
  finally {
    await app.close()
    await ctx.app.close()
    await ctx.client.close()
  }
})

it(`permits explicit fake-IP DNS in production`, () => {
  vi.stubEnv(`NODE_ENV`, `production`)
  vi.stubEnv(`ALLOW_FAKE_IP_DNS`, `true`)
  expect(ipv4Rejection(`198.18.0.1`)).toBeNull()
  expect(ipv4Rejection(`127.0.0.1`)).not.toBeNull()
})

it(`opens an explicitly configured PGlite database directory`, async () => {
  const dataDir = await tempDir()
  const directory = join(dataDir, `custom`, `pglite`)
  const config = loadConfig({ DATA_DIR: dataDir, DATABASE_URL: `pglite://${directory}` })
  const database = await openDatabase(config)
  try {
    expect((await stat(directory)).isDirectory()).toBe(true)
    expect((await database.db.query(`select id from schema_migrations`)).rows.length).toBeGreaterThan(0)
  }
  finally {
    await database.close()
  }
})
