import { resolve } from 'node:path'
import { loadConfig, loadLocalEnvFile } from '../config'
import { createPgPool, migrateDown, migrateUp, wrapPgPool } from '../db'

loadLocalEnvFile(resolve(process.cwd(), `.env`))
loadLocalEnvFile(resolve(process.cwd(), `apps/api/.env`))

const direction = process.argv[2] === `down` ? `down` : `up`
const config = loadConfig(process.env)
const pool = createPgPool(config.databaseUrl)
const db = wrapPgPool(pool)

if (direction === `down`)
  await migrateDown(db)
else
  await migrateUp(db)

console.log(direction === `down` ? `已回滚` : `迁移已完成`)
await pool.end()
