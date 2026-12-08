import { Writable } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readSession } from '../src/accounts'
import { purgeOnce } from '../src/jobs'
import { restoreOwner } from '../src/owners'
import { NoopCdnRefresher } from '../src/services'
import { browserHeaders, sessionCookie, setCookieLine } from './env'
import { createTestApp } from './helpers'

type AppContext = Awaited<ReturnType<typeof createTestApp>>

const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13])

function sha(seed: string) {
  return Buffer.from(seed).toString(`hex`).padEnd(64, `0`).slice(0, 64)
}

async function becomeOwner(app: Awaited<ReturnType<typeof createTestApp>>[`app`], headers = browserHeaders) {
  const response = await app.inject({
    method: `POST`,
    url: `/v1/owner`,
    headers,
  })
  expect(response.statusCode).toBe(200)
  return sessionCookie(response.headers)
}

function tokenFromCookie(cookie: string) {
  return cookie.slice(cookie.indexOf(`=`) + 1)
}

const restoreLimits = {
  quotaBytes: 1024 * 1024,
  dailyUploads: 100,
  dailyBytes: 1024 * 1024,
  ipOwnersPerHour: 100,
  ipOwnersPerDay: 100,
  ipDailyUploads: 100,
  ipDailyBytes: 1024 * 1024,
  globalDailyUploads: 100,
  globalDailyBytes: 1024 * 1024,
  uploadsPaused: false,
  pauseReason: null,
}

describe(`会话和请求来源`, () => {
  let context: AppContext
  beforeAll(async () => {
    context = await createTestApp({ API_ORIGIN: `https://api.editor.example.com`, IP_OWNERS_PER_HOUR: `100`, IP_OWNERS_PER_DAY: `100` })
  })
  afterAll(async () => {
    await context.app.close()
    await context.client.close()
  })

  it(`没有 Cookie 时不创建所有者`, async () => {
    const response = await context.app.inject({ method: `GET`, url: `/v1/owner` })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ owner: null })
  })

  it(`修改请求缺少来源或标记时拒绝`, async () => {
    const missingOrigin = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { 'content-type': `application/json`, 'x-mobi-request': `1` },
    })
    expect(missingOrigin.statusCode).toBe(403)
    expect(missingOrigin.json().error.message).toBe(`请求来源不被允许`)

    const missingMark = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { 'content-type': `application/json`, 'origin': `http://localhost:5173` },
    })
    expect(missingMark.statusCode).toBe(403)
    expect(missingMark.json().error.message).toBe(`缺少请求标记`)
  })

  it(`localhost 使用不带 Secure 的 mobi_sid`, async () => {
    const response = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { ...browserHeaders, host: `localhost:8787` },
    })
    const line = setCookieLine(response.headers)
    expect(line.startsWith(`mobi_sid=`)).toBe(true)
    expect(line).not.toContain(`Secure`)
    expect(line).not.toMatch(/Domain=/i)
    expect(line).toContain(`HttpOnly`)
    expect(line).toContain(`Path=/`)
    expect(line).toContain(`Max-Age=31536000`)
  })

  it(`正式域名使用 __Host- 前缀且不设 Domain`, async () => {
    const response = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { ...browserHeaders, host: `api.editor.example.com` },
    })
    const line = setCookieLine(response.headers)
    expect(line.startsWith(`__Host-mobi_sid=`)).toBe(true)
    expect(line).toContain(`Secure`)
    expect(line).toContain(`HttpOnly`)
    expect(line.toLowerCase()).toContain(`samesite=lax`)
    expect(line).not.toMatch(/Domain=/i)
    expect(line).toContain(`Path=/`)
  })

  it.each([`127.0.0.1:8787`, `[::1]:8787`, `192.168.1.10:8787`, `10.1.2.3`, `172.31.1.10`, `mobi.local`])(`通过 HTTP 访问 %s 时使用普通会话 Cookie`, async (host) => {
    const response = await context.app.inject({ method: `POST`, url: `/v1/owner`, headers: { ...browserHeaders, host } })
    expect(setCookieLine(response.headers)).toMatch(/^mobi_sid=/)
    expect(setCookieLine(response.headers)).not.toContain(`Secure`)
  })

  it(`代理后的 HTTPS 使用安全 Cookie，并能读取之前的普通 Cookie`, async () => {
    const cookie = await becomeOwner(context.app)
    const headers = { ...browserHeaders, 'host': `localhost:8787`, 'x-forwarded-proto': `https, http` }
    const secure = await context.app.inject({ method: `POST`, url: `/v1/owner`, headers })
    expect(setCookieLine(secure.headers)).toMatch(/^__Host-mobi_sid=.*; Secure/)
    const previous = await context.app.inject({ url: `/v1/owner`, headers: { ...headers, cookie } })
    expect(previous.json().owner).toBeTruthy()
  })

  it(`24 小时内不重写 Cookie`, async () => {
    const cookie = await becomeOwner(context.app)
    const first = await context.app.inject({
      method: `GET`,
      url: `/v1/owner`,
      headers: { cookie },
    })
    expect(first.headers[`set-cookie`]).toBeUndefined()
    await context.db.query(`update sessions set last_refreshed_at = now() - interval '25 hours'`)
    const second = await context.app.inject({
      method: `GET`,
      url: `/v1/owner`,
      headers: { cookie },
    })
    expect(setCookieLine(second.headers)).toContain(`mobi_sid=`)
  })
})

describe(`伪造的转发地址`, () => {
  let context: AppContext
  beforeAll(async () => {
    context = await createTestApp({ IP_OWNERS_PER_HOUR: `1` })
  })
  afterAll(async () => {
    await context.app.close()
    await context.client.close()
  })

  it(`不同的 X-Forwarded-For 仍算同一个地址`, async () => {
    const first = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      remoteAddress: `203.0.113.10`,
      headers: { ...browserHeaders, 'x-forwarded-for': `198.51.100.1` },
    })
    expect(first.statusCode).toBe(200)
    const second = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      remoteAddress: `203.0.113.10`,
      headers: { ...browserHeaders, 'x-forwarded-for': `198.51.100.8` },
    })
    expect(second.statusCode).toBe(429)
  })
})

describe(`图片空间`, () => {
  const logs: string[] = []
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      logs.push(String(chunk))
      callback()
    },
  })
  let context: AppContext
  beforeAll(async () => {
    context = await createTestApp({}, { logStream: stream })
  })
  afterAll(async () => {
    await context.app.close()
    await context.client.close()
  })

  it(`第一次创建，再次带 Cookie 不新建`, async () => {
    const created = await context.app.inject({ method: `POST`, url: `/v1/owner`, headers: browserHeaders })
    const cookie = sessionCookie(created.headers)
    const again = await context.app.inject({
      method: `POST`,
      url: `/v1/owner`,
      headers: { ...browserHeaders, cookie },
    })
    expect(again.json().owner.publicSlug).toBe(created.json().owner.publicSlug)
    const counted = await context.db.query(`select count(*) as n from users`)
    expect(Number(counted.rows[0].n)).toBe(1)
  })

  it(`错误 JSON、空请求体和未知字段都是 400`, async () => {
    const cookie = await becomeOwner(context.app)
    const bad = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: `{`,
    })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.message).toBe(`请求格式不正确`)
    const empty = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: ``,
    })
    expect(empty.statusCode).toBe(400)
    const extra = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `a.png`, mime: `image/png`, size: 12, sha256: sha(`1`), extra: true },
    })
    expect(extra.statusCode).toBe(400)
  })

  it(`恢复码轮换后旧码失效，且日志里没有恢复码`, async () => {
    const cookie = await becomeOwner(context.app)
    const first = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie },
    })
    const second = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie },
    })
    const oldCode = first.json().code as string
    const code = second.json().code as string
    expect(code).toMatch(/^MOBI(?:-[0-9A-HJKMNP-TV-Z]{5}){4}$/)
    expect(logs.join(`\n`)).not.toContain(code)
    expect(logs.join(`\n`)).not.toContain(oldCode)
    const stale = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: browserHeaders,
      payload: { code: oldCode },
    })
    const unknown = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: browserHeaders,
      payload: { code: `MOBI-00000-00000-00000-00000` },
    })
    expect(stale.statusCode).toBe(400)
    expect(unknown.statusCode).toBe(400)
    expect(stale.json().error.message).toBe(unknown.json().error.message)
  })
})

describe(`上传、恢复和限额`, () => {
  it(`mock 上传、查重不跨所有者、魔数不对就删除`, async () => {
    const context = await createTestApp()
    const cookie = await becomeOwner(context.app)
    const created = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `封面.png`, mime: `image/png`, size: png.length, sha256: sha(`png`), width: 8, height: 8 },
    })
    expect(created.statusCode).toBe(200)
    const body = created.json()
    const boundary = `----mobi`
    const head = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="key"\r\n\r\n${body.upload.fields.key}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="Content-Type"\r\n\r\nimage/png\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="policy"\r\n\r\n${body.upload.fields.policy}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="x-oss-signature"\r\n\r\n${body.upload.fields[`x-oss-signature`]}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
    )
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
    const posted = await context.app.inject({
      method: `POST`,
      url: `/v1/oss-mock`,
      headers: {
        'origin': `http://localhost:5173`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: Buffer.concat([head, png, tail]),
    })
    expect(posted.statusCode).toBe(201)
    const done = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${body.assetId}/complete`,
      headers: { ...browserHeaders, cookie },
    })
    expect(done.statusCode).toBe(200)
    expect(done.json().url).toContain(`/u/`)
    const duplicate = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `封面.png`, mime: `image/png`, size: png.length, sha256: sha(`png`), width: 8, height: 8 },
    })
    expect(duplicate.json().duplicate).toBe(true)

    const other = await becomeOwner(context.app)
    const cross = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: other },
      payload: { fileName: `封面.png`, mime: `image/png`, size: png.length, sha256: sha(`png`), width: 8, height: 8 },
    })
    expect(cross.json().duplicate).toBe(false)

    const badKey = cross.json().upload.fields.key as string
    context.storage.put(badKey, { size: png.length, mime: `image/png`, body: Buffer.from(`GIF89a not really png`) })
    const rejected = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${cross.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie: other },
    })
    expect(rejected.statusCode).toBe(400)
    expect(await context.storage.head(badKey)).toBeNull()
    await context.app.close()
    await context.client.close()
  })

  it(`合并会搬走图片，切换不会`, async () => {
    const context = await createTestApp()
    const cookieA = await becomeOwner(context.app)
    const reserved = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { fileName: `a.png`, mime: `image/png`, size: png.length, sha256: sha(`merge`), width: 4, height: 4 },
    })
    context.storage.put(reserved.json().upload.fields.key, { size: png.length, mime: `image/png`, body: png })
    await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${reserved.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie: cookieA },
    })
    const cookieB = await becomeOwner(context.app)
    const code = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: cookieB },
    })).json().code as string
    const choice = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { code },
    })
    expect(choice.json().needsChoice).toBe(true)
    expect(choice.json().currentAssets).toBe(1)
    expect(choice.json().currentHasRecoveryCode).toBe(false)
    const switched = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { code, mode: `switch` },
    })
    expect(switched.statusCode).toBe(200)
    const stillA = await context.app.inject({
      method: `GET`,
      url: `/v1/assets`,
      headers: { cookie: cookieA },
    })
    expect(stillA.json().assets).toHaveLength(1)
    const merged = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { code, mode: `merge` },
    })
    expect(merged.statusCode).toBe(200)
    const listed = await context.app.inject({
      method: `GET`,
      url: `/v1/assets`,
      headers: { cookie: sessionCookie(merged.headers) },
    })
    expect(listed.json().assets).toHaveLength(1)
    await context.app.close()
    await context.client.close()
  })

  it(`恢复选择会报告当前空间已有恢复码`, async () => {
    const context = await createTestApp()
    const currentCookie = await becomeOwner(context.app)
    await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: currentCookie },
    })
    const targetCookie = await becomeOwner(context.app)
    const targetCode = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: targetCookie },
    })).json().code as string

    const choice = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: currentCookie },
      payload: { code: targetCode },
    })

    expect(choice.statusCode).toBe(200)
    expect(choice.json()).toMatchObject({
      needsChoice: true,
      currentAssets: 0,
      currentHasRecoveryCode: true,
    })
    await context.app.close()
    await context.client.close()
  })

  it(`合并重复图片后仍保留两个对象和两条可见记录`, async () => {
    const context = await createTestApp()
    const duplicateSha = sha(`merge-duplicate`)
    const cookieA = await becomeOwner(context.app)
    const assetA = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { fileName: `a.png`, mime: `image/png`, size: png.length, sha256: duplicateSha, width: 4, height: 4 },
    })
    const keyA = assetA.json().upload.fields.key as string
    context.storage.put(keyA, { size: png.length, mime: `image/png`, body: png })
    await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${assetA.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie: cookieA },
    })

    const cookieB = await becomeOwner(context.app)
    const assetB = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: cookieB },
      payload: { fileName: `b.png`, mime: `image/png`, size: png.length, sha256: duplicateSha, width: 4, height: 4 },
    })
    const keyB = assetB.json().upload.fields.key as string
    context.storage.put(keyB, { size: png.length, mime: `image/png`, body: png })
    await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${assetB.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie: cookieB },
    })
    const code = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: cookieB },
    })).json().code as string

    const merged = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: cookieA },
      payload: { code, mode: `merge` },
    })
    expect(merged.statusCode).toBe(200)
    expect(merged.json().owner.storageBytes).toBe(png.length * 2)

    const rows = await context.db.query<{ public_id: string, sha256: string | null, status: string }>(
      `select public_id, sha256, status from assets where public_id in ($1, $2) order by public_id`,
      [assetA.json().assetId, assetB.json().assetId],
    )
    expect(rows.rows.map(row => row.status)).toEqual([`ready`, `ready`])
    expect(rows.rows.map(row => row.sha256).sort()).toEqual([duplicateSha, null].sort())

    const purged = await purgeOnce(context.db, context.storage, new NoopCdnRefresher())
    expect(purged.purged).toBe(0)
    expect(await context.storage.head(keyA)).not.toBeNull()
    expect(await context.storage.head(keyB)).not.toBeNull()

    const listed = await context.app.inject({
      method: `GET`,
      url: `/v1/assets`,
      headers: { cookie: sessionCookie(merged.headers) },
    })
    expect(listed.json().assets.map((asset: { id: string }) => asset.id).sort()).toEqual([
      assetA.json().assetId,
      assetB.json().assetId,
    ].sort())
    await context.app.close()
    await context.client.close()
  })

  it(`合并加锁前目标恢复码轮换会安全中止`, async () => {
    const context = await createTestApp()
    const sourceCookie = await becomeOwner(context.app)
    const source = await readSession(context.db, tokenFromCookie(sourceCookie))
    const targetCookie = await becomeOwner(context.app)
    const target = await readSession(context.db, tokenFromCookie(targetCookie))
    const code = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: targetCookie },
    })).json().code as string
    let raced = false
    const racedDb = {
      query: context.db.query,
      exec: context.db.exec,
      async transaction<T>(fn: (tx: typeof context.db) => Promise<T>) {
        if (!raced) {
          raced = true
          await context.db.query(`update users set recovery_hash = null where id = $1`, [target!.id])
        }
        return context.db.transaction(fn)
      },
    }

    await expect(restoreOwner(racedDb, {
      code,
      mode: `merge`,
      current: source,
      ipHash: `restore-target-race`,
      userAgent: `vitest`,
      now: new Date(),
      limits: restoreLimits,
    })).rejects.toMatchObject({ code: `BAD_CODE` })
    const sourceUser = await context.db.query(`select id from users where id = $1 and status = 'active'`, [source!.id])
    expect(sourceUser.rows).toHaveLength(1)
    await context.app.close()
    await context.client.close()
  })

  it(`合并加锁前当前会话失效会安全中止`, async () => {
    const context = await createTestApp()
    const sourceCookie = await becomeOwner(context.app)
    const source = await readSession(context.db, tokenFromCookie(sourceCookie))
    const targetCookie = await becomeOwner(context.app)
    const code = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: targetCookie },
    })).json().code as string
    let raced = false
    const racedDb = {
      query: context.db.query,
      exec: context.db.exec,
      async transaction<T>(fn: (tx: typeof context.db) => Promise<T>) {
        if (!raced) {
          raced = true
          await context.db.query(`delete from sessions where id = $1`, [source!.sessionId])
        }
        return context.db.transaction(fn)
      },
    }

    await expect(restoreOwner(racedDb, {
      code,
      mode: `merge`,
      current: source,
      ipHash: `restore-session-race`,
      userAgent: `vitest`,
      now: new Date(),
      limits: restoreLimits,
    })).rejects.toMatchObject({ code: `BAD_STATE` })
    const sourceUser = await context.db.query(`select id from users where id = $1 and status = 'active'`, [source!.id])
    expect(sourceUser.rows).toHaveLength(1)
    await context.app.close()
    await context.client.close()
  })

  it(`合并计入待清除对象并在清除后保持准确容量`, async () => {
    const context = await createTestApp()
    const sourceCookie = await becomeOwner(context.app)
    const sourceAssets: Array<{ id: string, key: string }> = []
    for (const seed of [`merge-ready`, `merge-deleted`]) {
      const created = await context.app.inject({
        method: `POST`,
        url: `/v1/assets/uploads`,
        headers: { ...browserHeaders, cookie: sourceCookie },
        payload: { fileName: `${seed}.png`, mime: `image/png`, size: png.length, sha256: sha(seed), width: 4, height: 4 },
      })
      const id = created.json().assetId as string
      const key = created.json().upload.fields.key as string
      context.storage.put(key, { size: png.length, mime: `image/png`, body: png })
      await context.app.inject({
        method: `POST`,
        url: `/v1/assets/${id}/complete`,
        headers: { ...browserHeaders, cookie: sourceCookie },
      })
      sourceAssets.push({ id, key })
    }
    await context.app.inject({
      method: `DELETE`,
      url: `/v1/assets/${sourceAssets[1].id}`,
      headers: { ...browserHeaders, cookie: sourceCookie },
    })

    const targetCookie = await becomeOwner(context.app)
    const targetAsset = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie: targetCookie },
      payload: { fileName: `target.png`, mime: `image/png`, size: png.length, sha256: sha(`target-ready`), width: 4, height: 4 },
    })
    const targetKey = targetAsset.json().upload.fields.key as string
    context.storage.put(targetKey, { size: png.length, mime: `image/png`, body: png })
    await context.app.inject({
      method: `POST`,
      url: `/v1/assets/${targetAsset.json().assetId}/complete`,
      headers: { ...browserHeaders, cookie: targetCookie },
    })
    const code = (await context.app.inject({
      method: `POST`,
      url: `/v1/owner/recovery-code`,
      headers: { ...browserHeaders, cookie: targetCookie },
    })).json().code as string

    const merged = await context.app.inject({
      method: `POST`,
      url: `/v1/owner/restore`,
      headers: { ...browserHeaders, cookie: sourceCookie },
      payload: { code, mode: `merge` },
    })
    expect(merged.json().owner.storageBytes).toBe(png.length * 3)
    await context.db.query(
      `update assets set purge_after = now() - interval '1 minute' where public_id = $1`,
      [sourceAssets[1].id],
    )
    const purged = await purgeOnce(context.db, context.storage, new NoopCdnRefresher())
    expect(purged.purged).toBe(1)
    const owner = await context.app.inject({
      method: `GET`,
      url: `/v1/owner`,
      headers: { cookie: sessionCookie(merged.headers) },
    })
    expect(owner.json().owner.storageBytes).toBe(png.length * 2)
    expect(await context.storage.head(sourceAssets[0].key)).not.toBeNull()
    expect(await context.storage.head(targetKey)).not.toBeNull()
    await context.app.close()
    await context.client.close()
  })

  it(`全局上限到了第二天会重新开放，暂停不用重启`, async () => {
    let clock = new Date(`2026-09-27T04:00:00.000Z`)
    const context = await createTestApp({ GLOBAL_DAILY_UPLOADS: `1` }, { now: () => clock })
    const cookie = await becomeOwner(context.app)
    const payload = { fileName: `a.png`, mime: `image/png`, size: png.length, sha256: sha(`day`), width: 2, height: 2 }
    const first = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload,
    })
    expect(first.statusCode).toBe(200)
    const second = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { ...payload, sha256: sha(`day2`) },
    })
    expect(second.statusCode).toBe(503)
    expect(second.json().error.message).toBe(`今天的上传额度用完了，可以先用链接插入`)
    clock = new Date(`2026-09-28T04:00:00.000Z`)
    const third = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { ...payload, sha256: sha(`day3`) },
    })
    expect(third.statusCode).toBe(200)
    await context.db.query(
      `insert into settings (key, value) values ('uploads_paused', '{"paused":true,"reason":"检修"}'::jsonb)`,
    )
    const paused = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { ...payload, sha256: sha(`day4`) },
    })
    expect(paused.statusCode).toBe(503)
    expect(paused.json().error.code).toBe(`UPLOADS_PAUSED`)
    await context.app.close()
    await context.client.close()
  })

  it(`环境变量也可以暂停上传`, async () => {
    const context = await createTestApp({ UPLOADS_PAUSED: `true` })
    const cookie = await becomeOwner(context.app)
    const paused = await context.app.inject({
      method: `POST`,
      url: `/v1/assets/uploads`,
      headers: { ...browserHeaders, cookie },
      payload: { fileName: `a.png`, mime: `image/png`, size: 12, sha256: sha(`pause`), width: 2, height: 2 },
    })
    expect(paused.statusCode).toBe(503)
    expect(paused.json().error.code).toBe(`UPLOADS_PAUSED`)
    await context.app.close()
    await context.client.close()
  })
})
