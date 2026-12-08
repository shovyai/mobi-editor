import { PGlite } from '@electric-sql/pglite'
import { migrateDown, migrateUp, wrapPglite } from '../db'

const client = new PGlite()
const db = wrapPglite(client)

async function tableExists(name: string) {
  const found = await db.query<{ name: string | null }>(`select to_regclass($1) as name`, [name])
  return Boolean(found.rows[0]?.name)
}

async function assertUp() {
  if (!await tableExists(`public.users`) || !await tableExists(`public.cdn_refresh_queue`))
    throw new Error(`向上迁移后缺少用户表或 CDN 队列`)
  const found = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'assets' and column_name = 'cdn_refreshed_at'`,
  )
  if (!found.rows.length)
    throw new Error(`向上迁移后缺少 CDN 刷新时间字段`)
}

try {
  await migrateUp(db)
  await assertUp()
  await migrateDown(db)
  if (await tableExists(`public.users`) || await tableExists(`public.cdn_refresh_queue`))
    throw new Error(`向下迁移后仍有业务表`)
  await migrateUp(db)
  await assertUp()
  console.log(`临时内嵌 Postgres：up → down → up 通过`)
}
finally {
  await client.close()
}
