import { afterAll, describe, expect, it } from 'vitest'
import { runRetention } from '../src/wechat-draft/db'
import { createTestApp } from './helpers'

const DELETED_APPID = [`wx`, `01234567`, `89abcdef`].join(``)
const ALIVE_APPID = [`wx`, `abcdef01`, `23456789`].join(``)

const context = await createTestApp()

describe(`草稿推送记录保留`, () => {
  afterAll(async () => {
    await context.app.close()
    await context.client.close()
  })

  it(`删掉 30 天前的日志，以及已删除用户的全部记录`, async () => {
    const deleted = await context.db.query<{ id: number | string }>(
      `insert into users (public_slug, status) values ('gone-wx-owner', 'deleted') returning id`,
    )
    const alive = await context.db.query<{ id: number | string }>(
      `insert into users (public_slug, status) values ('live-wx-owner', 'active') returning id`,
    )
    const deletedId = deleted.rows[0]?.id
    const aliveId = alive.rows[0]?.id
    await context.db.query(
      `insert into wx_accounts (owner_id, appid, push_count) values ($1, '${DELETED_APPID}', 2), ($2, '${ALIVE_APPID}', 1)`,
      [deletedId, aliveId],
    )
    await context.db.query(
      `insert into wx_push_log (owner_id, appid_hash, at) values ($1, 'old', now() - interval '31 days'), ($1, 'fresh', now()), ($2, 'gone', now())`,
      [aliveId, deletedId],
    )
    await context.db.query(
      `insert into wx_image_cache (appid, sha256, url) values ('${DELETED_APPID}', 'aa', 'http://mmbiz.qpic.cn/a'), ('${ALIVE_APPID}', 'bb', 'http://mmbiz.qpic.cn/b')`,
    )

    await runRetention(context.db, new Date())

    const accounts = await context.db.query<{ appid: string }>(`select appid from wx_accounts order by appid`)
    expect(accounts.rows.map(row => row.appid)).toEqual([ALIVE_APPID])
    const logs = await context.db.query<{ appid_hash: string }>(`select appid_hash from wx_push_log`)
    expect(logs.rows.map(row => row.appid_hash)).toEqual([`fresh`])
    const cache = await context.db.query<{ appid: string }>(`select appid from wx_image_cache`)
    expect(cache.rows.map(row => row.appid)).toEqual([ALIVE_APPID])
  })
})
