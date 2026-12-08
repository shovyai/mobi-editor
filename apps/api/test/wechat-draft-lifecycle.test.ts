import type { DraftRuntime } from '../src/wechat-draft/jobs'
import { afterEach, describe, expect, it } from 'vitest'
import { readWechatDraftSettings } from '../src/wechat-draft/config'
import { createDraftJob, inspectDraftJob, resetDraftRuntime, retryFailedImages, retryFailedJob, skipFailedImages } from '../src/wechat-draft/jobs'
import { clearTokenCache, readCachedToken, writeCachedToken } from '../src/wechat-draft/token-cache'

const start = 1000
const expired = start + 60 * 60 * 1000 + 1

function create(startedAt = start) {
  return createDraftJob({
    ownerId: `owner`,
    ownerSlug: `owner-slug`,
    logId: `log`,
    appid: `test-app`,
    secret: `test-secret`,
    title: `title`,
    author: ``,
    digest: ``,
    html: `<p>Draft</p>`,
    cover: { bytes: Buffer.alloc(8), mime: `image/png` },
    needOpenComment: 0,
    onlyFansCanComment: 0,
    startedAt,
    deadlineAt: startedAt + 600_000,
  })
}

afterEach(() => {
  resetDraftRuntime()
  clearTokenCache()
})

describe(`草稿任务与令牌的保留期限`, () => {
  it(`创建新任务时清理已过期且无人查询的任务`, () => {
    const old = create()
    create(expired)
    expect(inspectDraftJob(old.id)).toBeNull()
  })

  it.each([
    [retryFailedJob, `failed`],
    [retryFailedImages, `needs_attention`],
    [skipFailedImages, `needs_attention`],
  ] as const)(`%s 拒绝过期任务`, async (resume, status) => {
    const job = create()
    job.status = status
    const runtime: DraftRuntime = {
      now: () => new Date(expired),
      settings: readWechatDraftSettings({}),
      logger: { info() {}, error() {} },
      db: { query: async () => ({ rows: [], rowCount: 0 }), exec: async () => {}, transaction: async fn => fn(runtime.db) },
      storage: {} as DraftRuntime[`storage`],
    }
    const result = resume(job.id, job.ownerId, `test-secret`, runtime)
    if (result.code === `ok`)
      await result.done
    expect(result.code).toBe(`expired`)
  })

  it(`读取令牌时清理其他已过期的条目`, () => {
    writeCachedToken(`old`, `old-token`, 301, start)
    readCachedToken(`missing`, start + 1000)
    expect(readCachedToken(`old`, start)).toBeNull()
  })

  it(`写入令牌时清理其他已过期的条目`, () => {
    writeCachedToken(`old`, `old-token`, 301, start)
    writeCachedToken(`new`, `new-token`, 301, start + 1000)
    expect(readCachedToken(`old`, start)).toBeNull()
  })

  it(`缓存已满时只淘汰较早的条目`, () => {
    for (let i = 0; i <= 1000; i += 1)
      writeCachedToken(String(i), `token`, 7200, start)
    expect(readCachedToken(`0`, start)).toBeNull()
    expect(readCachedToken(`1`, start)).toBe(`token`)
    expect(readCachedToken(`1000`, start)).toBe(`token`)
  })
})
