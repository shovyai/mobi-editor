import type { Writable } from 'node:stream'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from '../src/app'
import { loadConfig } from '../src/config'
import { migrateUp, wrapPglite } from '../src/db'
import { createMemoryStorage } from '../src/storage'
import { testEnv } from './env'

export async function createTestApp(overrides: Record<string, string> = {}, options: {
  now?: () => Date
  logStream?: Writable
  lookupPublicIp?: () => Promise<string>
} = {}) {
  const client = new PGlite()
  const db = wrapPglite(client)
  await migrateUp(db)
  const config = loadConfig(testEnv(overrides))
  const storage = createMemoryStorage()
  const app = await createApp({
    config,
    db,
    storage,
    startJobs: false,
    now: options.now,
    logStream: options.logStream,
    lookupPublicIp: options.lookupPublicIp ?? (async () => ``),
  })
  return { app, db, storage, client }
}
