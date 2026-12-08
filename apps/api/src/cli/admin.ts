import type { Db } from '../db'
import type { CdnRefresher } from '../services'
import type { ObjectStorage } from '../storage'
import { resolve } from 'node:path'
import { purgeDeleted } from '../assets'
import { createCdnRefresher } from '../cdn'
import { processCdnRefreshQueue } from '../cdn-queue'
import { loadConfig, loadLocalEnvFile } from '../config'
import { createPgPool, wrapPgPool } from '../db'
import { LIMIT_KEYS, readLimits, writeSetting } from '../limits'
import { pauseUploads, resumeUploads } from '../owners'
import { createAliyunStorage, createMemoryStorage } from '../storage'

loadLocalEnvFile(resolve(process.cwd(), `.env`))
loadLocalEnvFile(resolve(process.cwd(), `apps/api/.env`))

function usage() {
  console.log(`用法：
  admin uploads pause "<原因>"
  admin uploads resume
  admin uploads status
  admin limits show
  admin limits set <key> <value>
  admin asset takedown <url-or-publicId>
  admin owner disable <publicSlug>
  admin owner enable <publicSlug>
  admin stats [--days 7]`)
}

export async function takedownAsset(db: Db, storage: ObjectStorage, cdn: CdnRefresher, target: string) {
  const found = await db.query<{ id: number | string, url: string }>(
    `select id, url from assets where url = $1 or public_id = $1`,
    [target],
  )
  const row = found.rows[0]
  if (!row)
    throw new Error(`没有这张图片`)
  await db.transaction(async (tx) => {
    await tx.query(
      `update assets set status = 'deleted', deleted_at = now(), purge_after = now() where id = $1`,
      [row.id],
    )
  })
  const purged = await purgeDeleted(db, storage, cdn, { assetId: row.id })
  if (purged.purged !== 1) {
    const status = await db.query<{ purged_at: string | null }>(`select purged_at from assets where id = $1`, [row.id])
    if (!status.rows[0]?.purged_at)
      throw new Error(`下架未完成：存储对象仍可能可访问，请检查后重试`)
  }
  const refresh = await processCdnRefreshQueue(db, cdn, { url: row.url, immediate: true })
  return {
    hidden: true,
    purged: purged.purged,
    accepted: refresh.refreshed > 0,
  }
}

export async function adminStats(db: Db, days: number) {
  const owners = await db.query(
    `select (created_at at time zone 'Asia/Shanghai')::date as day, count(*)::int as owners
     from users
     where created_at >= now() - ($1 * interval '1 day')
     group by 1
     order by 1`,
    [days],
  )
  const uploads = await db.query(
    `select day, uploads, bytes from global_counters
     where day >= (now() at time zone 'Asia/Shanghai')::date - $1
     order by day`,
    [days],
  )
  const ips = await db.query(
    `select ip_hash, sum(bytes)::bigint as bytes, sum(uploads)::int as uploads
     from ip_counters
     where day >= (now() at time zone 'Asia/Shanghai')::date - $1
     group by ip_hash
     order by bytes desc
     limit 10`,
    [days],
  )
  return { owners: owners.rows, uploads: uploads.rows, topIpHashes: ips.rows }
}

async function main() {
  const [group, action, ...rest] = process.argv.slice(2)
  if (!group) {
    usage()
    process.exit(1)
  }
  const config = loadConfig(process.env)
  const pool = createPgPool(config.databaseUrl)
  const db = wrapPgPool(pool)
  try {
    if (group === `uploads` && action === `pause`) {
      const reason = rest.join(` `).trim()
      if (!reason)
        throw new Error(`需要暂停原因`)
      await pauseUploads(db, reason)
      console.log(JSON.stringify({ paused: true }))
    }
    else if (group === `uploads` && action === `resume`) {
      await resumeUploads(db)
      console.log(JSON.stringify({ paused: false }))
    }
    else if (group === `uploads` && action === `status`) {
      const limits = await readLimits(db, config)
      console.log(JSON.stringify({ paused: limits.uploadsPaused, reason: limits.pauseReason }))
    }
    else if (group === `limits` && action === `show`) {
      const limits = await readLimits(db, config)
      console.log(JSON.stringify(limits))
    }
    else if (group === `limits` && action === `set`) {
      const key = rest[0]
      const value = Number(rest[1])
      if (!LIMIT_KEYS.includes(key as typeof LIMIT_KEYS[number]) || !Number.isInteger(value) || value < 0)
        throw new Error(`limits set 需要已知的键和非负整数`)
      await writeSetting(db, key, value)
      console.log(JSON.stringify({ key, value }))
    }
    else if (group === `asset` && action === `takedown`) {
      const target = rest[0]
      if (!target)
        throw new Error(`需要图片地址或编号`)
      const storage = config.ossMock ? createMemoryStorage() : createAliyunStorage(config)
      const cdn = createCdnRefresher(config, {
        info(fields, message) {
          console.error(JSON.stringify({ message, ...fields }))
        },
      })
      console.log(JSON.stringify(await takedownAsset(db, storage, cdn, target)))
    }
    else if (group === `owner` && (action === `disable` || action === `enable`)) {
      const slug = rest[0]
      const status = action === `disable` ? `disabled` : `active`
      const updated = await db.query(
        `update users set status = $2 where public_slug = $1 and status <> 'deleted'`,
        [slug, status],
      )
      if (!updated.rowCount)
        throw new Error(`没有这个图片空间`)
      console.log(JSON.stringify({ publicSlug: slug, status }))
    }
    else if (group === `stats`) {
      const flag = rest.indexOf(`--days`)
      const days = flag >= 0 ? Number(rest[flag + 1]) : 7
      if (!Number.isInteger(days) || days < 1 || days > 366)
        throw new Error(`--days 需要 1 到 366`)
      console.log(JSON.stringify(await adminStats(db, days)))
    }
    else {
      usage()
      process.exitCode = 1
    }
  }
  finally {
    await pool.end()
  }
}

const entry = process.argv[1] ?? ``
if (entry.endsWith(`admin.ts`) || entry.endsWith(`admin.js`)) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : `管理命令失败`
    console.error(message)
    process.exit(1)
  })
}
