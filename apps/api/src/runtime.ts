import type { AppConfig } from './config'
import type { Db } from './db'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { createPgPool, migrateUp, wrapPglite, wrapPgPool } from './db'
import { createAliyunStorage, createLocalDiskStorage } from './storage'

export async function openDatabase(config: AppConfig): Promise<{ db: Db, close: () => Promise<void> }> {
  let db: Db
  let close: () => Promise<void>
  if (/^postgres(?:ql)?:\/\//.test(config.databaseUrl)) {
    const pool = createPgPool(config.databaseUrl)
    db = wrapPgPool(pool)
    close = () => pool.end()
  }
  else {
    const configured = config.databaseUrl.slice(`pglite://`.length)
    const directory = configured ? resolve(config.dataDir, configured) : join(config.dataDir, `pglite`)
    await mkdir(dirname(directory), { recursive: true })
    const client = new PGlite(directory)
    db = wrapPglite(client)
    close = () => client.close()
  }
  try {
    await migrateUp(db)
    return { db, close }
  }
  catch (error) {
    await close().catch(() => {})
    throw error
  }
}

export function openStorage(config: AppConfig) {
  return config.storageDriver === `local`
    ? createLocalDiskStorage(join(config.dataDir, config.ossMock ? `oss-mock` : `uploads`))
    : createAliyunStorage(config)
}
