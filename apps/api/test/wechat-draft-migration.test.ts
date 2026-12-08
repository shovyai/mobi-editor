import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { migrateUp, migrationsDir, wrapPglite } from '../src/db'

describe(`迁移 003`, () => {
  it(`只引用 users，并且可以单独 down 再 up`, async () => {
    const dir = migrationsDir()
    const up = await readFile(join(dir, `003_wechat_draft.up.sql`), `utf8`)
    const down = await readFile(join(dir, `003_wechat_draft.down.sql`), `utf8`)
    expect(up).not.toMatch(/\balter\s+table\b/i)
    expect(up).not.toMatch(/references\s+(?!users\b)\w+/i)
    expect(up).not.toContain(`assets`)
    expect(up).not.toContain(`sessions`)

    const client = new PGlite()
    const db = wrapPglite(client)
    try {
      await migrateUp(db)
      const names = async () => {
        const result = await db.query<{ tablename: string }>(
          `select tablename from pg_tables where schemaname = 'public'`,
        )
        return result.rows.map(row => row.tablename)
      }
      expect(await names()).toEqual(expect.arrayContaining([`users`, `wx_accounts`, `wx_push_log`, `wx_image_cache`]))
      await db.exec(down)
      const afterDown = await names()
      expect(afterDown).not.toContain(`wx_accounts`)
      expect(afterDown).not.toContain(`wx_push_log`)
      expect(afterDown).not.toContain(`wx_image_cache`)
      expect(afterDown).toContain(`users`)
      await db.exec(up)
      expect(await names()).toContain(`wx_image_cache`)
    }
    finally {
      await client.close()
    }
  })
})
