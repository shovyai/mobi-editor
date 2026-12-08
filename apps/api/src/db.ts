import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

export interface QueryResult<T> {
  rows: T[]
  rowCount: number
}

export interface Db {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<QueryResult<T>>
  exec: (sql: string) => Promise<void>
  transaction: <T>(fn: (db: Db) => Promise<T>) => Promise<T>
}

export function migrationsDir() {
  if (process.env.MOBI_MIGRATIONS_DIR)
    return process.env.MOBI_MIGRATIONS_DIR
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    join(here, `../migrations`),
    join(here, `../../migrations`),
    join(process.cwd(), `apps/api/migrations`),
    join(process.cwd(), `migrations`),
  ]
  const found = candidates.find(dir => existsSync(join(dir, `001_init.up.sql`)))
  if (!found)
    throw new Error(`找不到数据库迁移文件`)
  return found
}

async function ensureMigrationsTable(db: Db) {
  await db.exec(`
    create table if not exists schema_migrations (
      id text primary key,
      applied_at timestamptz not null default now()
    )
  `)
}

async function migrationIds(dir: string) {
  const names = (await readdir(dir))
    .filter(name => name.endsWith(`.up.sql`))
    .map(name => name.slice(0, -`.up.sql`.length))
    .sort()
  if (!names.length)
    throw new Error(`找不到数据库迁移文件`)
  return names
}

export async function migrateUp(db: Db, dir = migrationsDir()) {
  await ensureMigrationsTable(db)
  const applied = await db.query<{ id: string }>(`select id from schema_migrations`)
  const seen = new Set(applied.rows.map(row => row.id))
  const files = await migrationIds(dir)
  for (const id of files) {
    if (seen.has(id))
      continue
    const sql = await readFile(join(dir, `${id}.up.sql`), `utf8`)
    await db.transaction(async (tx) => {
      await tx.exec(sql)
      await tx.query(`insert into schema_migrations (id) values ($1)`, [id])
    })
  }
}

export async function migrateDown(db: Db, dir = migrationsDir()) {
  await ensureMigrationsTable(db)
  const applied = await db.query<{ id: string }>(`select id from schema_migrations order by id desc`)
  for (const row of applied.rows) {
    const sql = await readFile(join(dir, `${row.id}.down.sql`), `utf8`)
    await db.transaction(async (tx) => {
      await tx.exec(sql)
      await tx.query(`delete from schema_migrations where id = $1`, [row.id])
    })
  }
}

function asRowCount(value: number | null | undefined, rows: unknown[]) {
  if (typeof value === `number`)
    return value
  return rows.length
}

function wrapQueryable(queryable: { query: pg.Pool[`query`] }, transaction: Db[`transaction`]): Db {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await queryable.query(sql, params)
      const rows = Array.isArray(result) ? result.flatMap(item => item.rows) : result.rows
      const rowCount = Array.isArray(result)
        ? result.reduce((sum, item) => sum + (item.rowCount ?? 0), 0)
        : result.rowCount
      return { rows: rows as T[], rowCount: asRowCount(rowCount, rows) }
    },
    async exec(sql: string) {
      await queryable.query(sql)
    },
    transaction,
  }
}

export function wrapPgPool(pool: pg.Pool): Db {
  return wrapQueryable(pool, async (fn) => {
    const client = await pool.connect()
    try {
      await client.query(`begin`)
      const value = await fn(wrapQueryable(client, async () => {
        throw new Error(`不支持嵌套事务`)
      }))
      await client.query(`commit`)
      return value
    }
    catch (error) {
      await client.query(`rollback`)
      throw error
    }
    finally {
      client.release()
    }
  })
}

export function createPgPool(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl })
  pg.types.setTypeParser(20, value => Number(value))
  return pool
}

interface PgliteQueryable {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[], affectedRows?: number }>
  exec: (sql: string) => Promise<unknown>
}

interface PgliteLike extends PgliteQueryable {
  transaction: <T>(fn: (tx: PgliteQueryable) => Promise<T>) => Promise<T>
}

export function wrapPglite(client: PgliteLike): Db {
  const wrap = (current: PgliteQueryable): Db => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const result = await current.query<T>(sql, params)
      return {
        rows: result.rows,
        rowCount: asRowCount(result.affectedRows, result.rows),
      }
    },
    async exec(sql: string) {
      await current.exec(sql)
    },
    async transaction<T>(fn: (db: Db) => Promise<T>) {
      if (!(`transaction` in current) || typeof current.transaction !== `function`)
        throw new Error(`不支持嵌套事务`)
      return current.transaction(async (tx: PgliteQueryable) => fn(wrap(tx)))
    },
  })
  return wrap(client)
}
