import type { Db } from '../src/db'
import { Writable } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { createApp } from '../src/app'
import { loadConfig } from '../src/config'
import { createMemoryStorage } from '../src/storage'
import { testEnv } from './env'

vi.mock(import(`../src/accounts`), async (original) => {
  return {
    ...await original(),
    readSession: async (_db: Db, token: string) => ({
      id: token,
      publicSlug: token,
      storageBytes: 0,
      status: `active`,
      kind: `anonymous`,
      hasRecoveryCode: false,
      createdAt: `1970-01-01T00:00:00.000Z`,
      sessionId: token,
      refreshed: false,
    }),
  }
})

it(`用户限速表满时优先清理过期条目，并保留活跃用户的计数`, async () => {
  const db: Db = {
    query: async () => ({ rows: [], rowCount: 0 }),
    exec: async () => {},
    transaction: async fn => fn(db),
  }
  const app = await createApp({
    config: loadConfig(testEnv()),
    db,
    storage: createMemoryStorage(),
    startJobs: false,
    logStream: new Writable({ write(_data, _encoding, callback) { callback() } }),
  })
  const clock = vi.spyOn(Date, `now`).mockReturnValue(1000)
  const request = (user: string, ip = `127.0.0.1`) => app.inject({
    url: `/v1/assets`,
    headers: { cookie: `mobi_sid=${user}` },
    remoteAddress: ip,
  })
  try {
    await request(`old`)
    clock.mockReturnValue(61_000)
    for (let i = 0; i < 120; i += 1)
      await request(`active`)
    for (let i = 0; i < 120; i += 1)
      await request(`survivor`, `198.51.100.1`)
    for (let i = 0; i < 4998; i += 1)
      await request(`user-${i}`, `192.0.2.${1 + Math.floor(i / 100)}`)
    expect((await request(`active`)).statusCode).toBe(429)
    await request(`overflow`)
    expect((await request(`survivor`, `198.51.100.1`)).statusCode).toBe(429)
    expect((await request(`active`)).statusCode).toBe(200)
  }
  finally {
    clock.mockRestore()
    await app.close()
  }
})
