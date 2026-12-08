import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterEach, expect, it } from 'vitest'
import { createApp } from '../src/app'
import { loadConfig } from '../src/config'
import { migrateUp, wrapPglite } from '../src/db'
import { createLocalDiskStorage, createMemoryStorage } from '../src/storage'
import { testEnv } from './env'

const dirs: string[] = []
const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

async function openApp(storage: ReturnType<typeof createMemoryStorage> | ReturnType<typeof createLocalDiskStorage>, overrides: Record<string, string> = {}) {
  const client = new PGlite()
  const db = wrapPglite(client)
  await migrateUp(db)
  const app = await createApp({
    config: loadConfig(testEnv(overrides)),
    db,
    storage,
    startJobs: false,
  })
  return {
    app,
    async close() {
      await app.close()
      await client.close()
    },
  }
}

it(`模拟上传写盘后，重新创建存储仍能用 GET /u 读回同样的字节`, async () => {
  const root = mkdtempSync(join(tmpdir(), `mobi-oss-`))
  dirs.push(root)
  const key = `u/demo/2026/09/abcdefghijklmnopqrstuv.png`
  await createLocalDiskStorage(root).put(key, png, `image/png`)
  const second = await openApp(createLocalDiskStorage(root))
  const image = await second.app.inject({ method: `GET`, url: `/${key}` })
  expect(image.statusCode).toBe(200)
  expect(String(image.headers[`content-type`])).toContain(`image/png`)
  expect(Buffer.compare(image.rawPayload, png)).toBe(0)
  await second.close()
})

it(`关闭模拟存储时没有读取图片的路由`, async () => {
  const opened = await openApp(createMemoryStorage(), { OSS_MOCK: `false` })
  const image = await opened.app.inject({
    method: `GET`,
    url: `/u/demo/2026/09/abcdefghijklmnopqrstuv.png`,
  })
  expect(image.statusCode).toBe(404)
  await opened.close()
})
