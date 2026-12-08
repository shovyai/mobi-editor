import type { FastifyInstance } from 'fastify'
import { Writable } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTestImageProcessor } from '../src/wechat-draft/images'
import { inspectDraftJob, resetDraftRuntime } from '../src/wechat-draft/jobs'
import { setDraftFetchOverridesForTests } from '../src/wechat-draft/ssrf'
import { clearTokenCache } from '../src/wechat-draft/token-cache'
import { browserHeaders, sessionCookie } from './env'
import { createTestApp } from './helpers'
import { installFixtureProcessor } from './wechat-draft-processor'
import { startWechatMock } from './wechat-mock'

const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xD9])
const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])
const SECRET = `test_secret_not_real`
const APPID = [`wx`, `01234567`, `89abcdef`].join(``)

const envKeys = [
  `WECHAT_DRAFT_ENABLED`,
  `WECHAT_API_ORIGIN`,
  `WECHAT_DRAFT_EGRESS_IP`,
  `WECHAT_DRAFT_MAX_IMAGES`,
  `WECHAT_DRAFT_PER_OWNER_HOUR`,
  `WECHAT_DRAFT_PER_OWNER_DAY`,
  `WECHAT_DRAFT_PER_APPID_DAY`,
  `WECHAT_DRAFT_CONCURRENCY`,
  `WECHAT_DRAFT_CONTENT_MAX_CHARS`,
  `WECHAT_DRAFT_CONTENT_MEASURE`,
  `WECHAT_DRAFT_THIRD_PARTY_IMAGES`,
  `WECHAT_DRAFT_JOB_TIMEOUT_MS`,
  `WECHAT_DRAFT_IMAGE_TIMEOUT_MS`,
  `WECHAT_DRAFT_IMAGE_CONCURRENCY`,
  `WECHAT_DRAFT_MAX_EDGE`,
  `WECHAT_DRAFT_GIF_MODE`,
  `WECHAT_DRAFT_HTML_FIXES`,
  `SESSION_SECRET`,
  `IMG_ORIGIN`,
  `OSS_MOCK`,
]
const savedEnv = new Map(envKeys.map(key => [key, process.env[key]]))

function applyEnv(origin: string, overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    WECHAT_DRAFT_ENABLED: `true`,
    WECHAT_API_ORIGIN: origin,
    WECHAT_DRAFT_EGRESS_IP: `203.0.113.10`,
    SESSION_SECRET: `test-session-secret-not-for-production`,
    IMG_ORIGIN: `http://127.0.0.1:8787`,
    OSS_MOCK: `true`,
    WECHAT_DRAFT_THIRD_PARTY_IMAGES: `true`,
    ...overrides,
  }
  for (const key of envKeys) {
    if (values[key] == null)
      delete process.env[key]
    else
      process.env[key] = values[key]
  }
}

const logs: string[] = []
const logStream = new Writable({
  write(chunk, _encoding, callback) {
    logs.push(Buffer.isBuffer(chunk) ? chunk.toString(`utf8`) : String(chunk))
    callback()
  },
})

async function ownerCookie(app: FastifyInstance) {
  const response = await app.inject({ method: `POST`, url: `/v1/owner`, headers: browserHeaders })
  return sessionCookie(response.headers)
}

function jobBody(overrides: Record<string, unknown> = {}) {
  return {
    appid: APPID,
    secret: SECRET,
    title: `墨笔草稿`,
    author: `墨笔`,
    digest: `摘要`,
    contentSourceUrl: `https://editor.example.com/post`,
    html: `<p>你好</p><img src="https://mmbiz.qpic.cn/keep.jpg" alt="a"><script>alert(1)</script>`,
    cover: { upload: jpeg.toString(`base64`) },
    needOpenComment: 1,
    onlyFansCanComment: 0,
    ...overrides,
  }
}

async function postJob(app: FastifyInstance, cookie: string, body: Record<string, unknown> = jobBody()) {
  return app.inject({
    method: `POST`,
    url: `/v1/wechat/draft-jobs`,
    headers: { ...browserHeaders, cookie },
    payload: body,
  })
}

async function waitJob(app: FastifyInstance, cookie: string, jobId: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await app.inject({
      method: `GET`,
      url: `/v1/wechat/draft-jobs/${jobId}`,
      headers: { ...browserHeaders, cookie },
    })
    const body = response.json()
    if (body.status === `done` || body.status === `failed` || body.status === `needs_attention` || body.status === `canceled` || response.statusCode >= 400)
      return body
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error(`任务没有结束`)
}

const mock = await startWechatMock()
applyEnv(mock.origin, {
  WECHAT_DRAFT_PER_OWNER_HOUR: `100`,
  WECHAT_DRAFT_PER_OWNER_DAY: `100`,
  WECHAT_DRAFT_PER_APPID_DAY: `100`,
})
const roomy = { IP_OWNERS_PER_HOUR: `100`, IP_OWNERS_PER_DAY: `100` }
const context = await createTestApp({ ...roomy, API_ORIGIN: `https://api.editor.example.com` }, { logStream })

describe(`推送到公众号草稿箱`, () => {
  beforeAll(() => {
    applyEnv(mock.origin)
  })

  beforeEach(() => {
    mock.reset()
    resetDraftRuntime()
    clearTokenCache()
    installFixtureProcessor()
    setDraftFetchOverridesForTests(null)
  })

  afterAll(async () => {
    useTestImageProcessor(null)
    setDraftFetchOverridesForTests(null)
    await context.app.close()
    await context.client.close()
    await mock.close()
    for (const [key, value] of savedEnv) {
      if (value == null)
        delete process.env[key]
      else
        process.env[key] = value
    }
  })

  it(`开关关闭时没有这条路由`, async () => {
    process.env.WECHAT_DRAFT_ENABLED = `false`
    const disabled = await createTestApp(roomy)
    try {
      const response = await disabled.app.inject({
        method: `POST`,
        url: `/v1/wechat/draft-jobs`,
        headers: browserHeaders,
        payload: jobBody(),
      })
      expect(response.statusCode).toBe(404)
    }
    finally {
      applyEnv(mock.origin)
      await disabled.app.close()
      await disabled.client.close()
    }
  })

  it(`没有图片空间时不能推送，别人也读不到任务`, async () => {
    const missing = await context.app.inject({
      method: `POST`,
      url: `/v1/wechat/draft-jobs`,
      headers: browserHeaders,
      payload: jobBody(),
    })
    expect(missing.statusCode).toBe(401)
    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie)
    expect(created.statusCode).toBe(200)
    const jobId = created.json().jobId as string
    const other = await ownerCookie(context.app)
    const hidden = await context.app.inject({
      method: `GET`,
      url: `/v1/wechat/draft-jobs/${jobId}`,
      headers: { ...browserHeaders, cookie: other },
    })
    expect(hidden.statusCode).toBe(404)
    const finished = await waitJob(context.app, cookie, jobId)
    expect(finished.status).toBe(`done`)
  })

  it(`拒绝过长的标题、作者、摘要和原文链接`, async () => {
    const cookie = await ownerCookie(context.app)
    const title = await postJob(context.app, cookie, jobBody({ title: `标`.repeat(33) }))
    expect(title.statusCode).toBe(400)
    expect(title.json().error.message).toContain(`32`)
    const author = await postJob(context.app, cookie, jobBody({ author: `人`.repeat(17) }))
    expect(author.statusCode).toBe(400)
    const digest = await postJob(context.app, cookie, jobBody({ digest: `摘`.repeat(121) }))
    expect(digest.statusCode).toBe(400)
    const source = await postJob(context.app, cookie, jobBody({ contentSourceUrl: `http://editor.example.com/a` }))
    expect(source.statusCode).toBe(400)
    const longUrl = await postJob(context.app, cookie, jobBody({ contentSourceUrl: `https://editor.example.com/${`a`.repeat(1100)}` }))
    expect(longUrl.statusCode).toBe(400)
    expect(mock.calls.token).toHaveLength(0)
  })

  it(`按所有者和 AppID 限制次数，并限制同时进行的任务`, async () => {
    applyEnv(mock.origin, {
      WECHAT_DRAFT_PER_OWNER_HOUR: `1`,
      WECHAT_DRAFT_PER_OWNER_DAY: `10`,
      WECHAT_DRAFT_PER_APPID_DAY: `10`,
    })
    const limited = await createTestApp(roomy)
    try {
      const cookie = await ownerCookie(limited.app)
      const first = await postJob(limited.app, cookie)
      expect(first.statusCode).toBe(200)
      await waitJob(limited.app, cookie, first.json().jobId as string)
      const again = await postJob(limited.app, cookie)
      expect(again.statusCode).toBe(429)
      expect(again.json().error.message).toContain(`频繁`)
      await waitJob(limited.app, cookie, first.json().jobId as string)
    }
    finally {
      await limited.app.close()
      await limited.client.close()
    }

    applyEnv(mock.origin, {
      WECHAT_DRAFT_PER_OWNER_HOUR: `10`,
      WECHAT_DRAFT_PER_OWNER_DAY: `10`,
      WECHAT_DRAFT_PER_APPID_DAY: `1`,
    })
    const byApp = await createTestApp(roomy)
    try {
      const cookie = await ownerCookie(byApp.app)
      const first = await postJob(byApp.app, cookie)
      expect(first.statusCode).toBe(200)
      await waitJob(byApp.app, cookie, first.json().jobId as string)
      const again = await postJob(byApp.app, cookie, jobBody({ appid: APPID }))
      expect(again.statusCode).toBe(429)
      expect(again.json().error.message).toContain(`这个公众号`)
      await waitJob(byApp.app, cookie, first.json().jobId as string)
    }
    finally {
      await byApp.app.close()
      await byApp.client.close()
    }

    applyEnv(mock.origin, { WECHAT_DRAFT_CONCURRENCY: `1` })
    mock.hold()
    const busy = await createTestApp(roomy)
    try {
      const cookie = await ownerCookie(busy.app)
      const first = await postJob(busy.app, cookie)
      expect(first.statusCode).toBe(200)
      const second = await postJob(busy.app, cookie, jobBody({ appid: [`wx`, `abcdef01`, `23456789`].join(``) }))
      expect(second.statusCode).toBe(409)
      expect(second.json().error.message).toContain(`没有结束`)
      const other = await ownerCookie(busy.app)
      const blocked = await postJob(busy.app, other, jobBody({ appid: [`wx`, `abcdef01`, `23456789`].join(``) }))
      expect(blocked.statusCode).toBe(429)
      expect(blocked.json().error.message).toContain(`正在进行`)
      mock.release()
      await waitJob(busy.app, cookie, first.json().jobId as string)
    }
    finally {
      mock.release()
      await busy.app.close()
      await busy.client.close()
      applyEnv(mock.origin)
    }
  })

  it(`用普通模式换凭证，错误密钥不能复用，结束后任务上不再留密钥`, async () => {
    const cookie = await ownerCookie(context.app)
    const html = `<p>你好</p><img src="https://mmbiz.qpic.cn/keep.jpg" alt="a"><script>alert(1)</script>`
    const created = await postJob(context.app, cookie, jobBody({ html }))
    const jobId = created.json().jobId as string
    const done = await waitJob(context.app, cookie, jobId)
    expect(done.status).toBe(`done`)
    expect(done.result.mediaId).toBe(`draft-media-id`)
    expect(JSON.stringify(done)).not.toContain(SECRET)
    expect(JSON.stringify(done)).not.toContain(`wx_test_token_value`)
    expect(inspectDraftJob(jobId)?.hasSecret).toBe(false)
    expect(mock.calls.token).toEqual([{
      grant_type: `client_credential`,
      appid: APPID,
      secret: SECRET,
    }])
    expect(JSON.stringify(mock.calls.token)).not.toContain(`force_refresh`)
    const article = (mock.calls.draft[0] as { articles: Array<Record<string, unknown>> }).articles[0]
    expect(article).toMatchObject({
      article_type: `news`,
      title: `墨笔草稿`,
      author: `墨笔`,
      digest: `摘要`,
      content: `<p>你好</p><img src="https://mmbiz.qpic.cn/keep.jpg" alt="a">`,
      content_source_url: `https://editor.example.com/post`,
      thumb_media_id: `cover-media-1`,
      need_open_comment: 1,
      only_fans_can_comment: 0,
    })
    expect(String(article?.title ?? ``).length).toBeLessThanOrEqual(32)

    mock.reset()
    const otherSecret = await postJob(context.app, cookie, jobBody({ secret: `another_secret_value` }))
    await waitJob(context.app, cookie, otherSecret.json().jobId)
    expect(mock.calls.token).toHaveLength(1)

    mock.reset()
    const reused = await postJob(context.app, cookie, jobBody({ secret: SECRET }))
    await waitJob(context.app, cookie, reused.json().jobId)
    expect(mock.calls.token).toHaveLength(0)
  })

  it(`封面的 2.35:1 和 1:1 裁剪范围原样交给草稿接口，格式不对的直接拒绝`, async () => {
    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie, jobBody({ coverCrop: { c235: `0_0.2_1_0.6`, c11: `0.1_0_0.7_1` } }))
    expect(created.statusCode).toBe(200)
    const done = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(done.status).toBe(`done`)
    const article = (mock.calls.draft[0] as { articles: Array<Record<string, unknown>> }).articles[0]
    expect(article).toMatchObject({ pic_crop_235_1: `0_0.2_1_0.6`, pic_crop_1_1: `0.1_0_0.7_1` })

    mock.reset()
    const plain = await postJob(context.app, cookie, jobBody())
    await waitJob(context.app, cookie, plain.json().jobId as string)
    const withoutCrop = (mock.calls.draft[0] as { articles: Array<Record<string, unknown>> }).articles[0]
    expect(withoutCrop).not.toHaveProperty(`pic_crop_235_1`)
    expect(withoutCrop).not.toHaveProperty(`pic_crop_1_1`)

    for (const bad of [{ c235: `0_0_0_0` }, { c235: `1_0_0_1` }, { c11: `0_0_2_1` }, { c11: `a_b_c_d` }, { c235: `0.1234567_0_1_1` }]) {
      const rejected = await postJob(context.app, cookie, jobBody({ coverCrop: bad }))
      expect(rejected.statusCode).toBe(400)
      expect(rejected.json().error?.code ?? rejected.json().code).toBe(`BAD_COVER_CROP`)
    }
  })

  it(`草稿接口因封面素材无效（40007）拒绝时：先去掉裁剪再试，再不行重新上传封面再试`, async () => {
    const cookie = await ownerCookie(context.app)
    mock.nextDraft.push({ errcode: 40007, errmsg: `invalid media_id` }, { media_id: `draft-without-crop` })
    const created = await postJob(context.app, cookie, jobBody({ coverCrop: { c235: `0_0.2_1_0.6` } }))
    const done = await waitJob(context.app, cookie, created.json().jobId as string)
    expect(done.status).toBe(`done`)
    expect(done.result.mediaId).toBe(`draft-without-crop`)
    expect(done.result.warnings.join(``)).toContain(`默认居中裁剪`)
    const drafts = mock.calls.draft as Array<{ articles: Array<Record<string, unknown>> }>
    expect(drafts).toHaveLength(2)
    expect(drafts[0].articles[0]).toHaveProperty(`pic_crop_235_1`)
    expect(drafts[1].articles[0]).not.toHaveProperty(`pic_crop_235_1`)

    mock.reset()
    mock.nextDraft.push({ errcode: 40007 }, { errcode: 40007 }, { media_id: `draft-after-reupload` })
    const second = await postJob(context.app, cookie, jobBody({ title: `再试一次`, cover: { upload: png.toString(`base64`) }, coverCrop: { c11: `0_0_1_1` } }))
    const secondDone = await waitJob(context.app, cookie, second.json().jobId as string)
    expect(secondDone.status).toBe(`done`)
    expect(secondDone.result.mediaId).toBe(`draft-after-reupload`)
    expect(mock.calls.draft).toHaveLength(3)
    expect(mock.calls.material.length).toBeGreaterThanOrEqual(1)

    mock.reset()
    mock.nextDraft.push({ errcode: 40007 }, { errcode: 40007 })
    const third = await postJob(context.app, cookie, jobBody({ title: `一直被拒`, cover: { upload: jpeg.toString(`base64`) } }))
    const thirdDone = await waitJob(context.app, cookie, third.json().jobId as string)
    expect(thirdDone.status).toBe(`failed`)
    expect(thirdDone.error.code).toBe(`BAD_COVER`)
  })

  it(`40001 会丢掉缓存并重新取一次；管理员确认和配额错误不空转`, async () => {
    const cookie = await ownerCookie(context.app)
    mock.nextDraft.push({ errcode: 40001 }, { media_id: `draft-after-refresh` })
    const refreshed = await postJob(context.app, cookie)
    const refreshedJob = await waitJob(context.app, cookie, refreshed.json().jobId)
    expect(refreshedJob.status).toBe(`done`)
    expect(mock.calls.token).toHaveLength(2)
    expect(mock.calls.draft).toHaveLength(2)
    expect(inspectDraftJob(refreshed.json().jobId)?.hasSecret).toBe(false)

    mock.reset()
    clearTokenCache()
    mock.nextDraft.push({ errcode: 89503 })
    const confirm = await waitJob(context.app, cookie, (await postJob(context.app, cookie)).json().jobId)
    expect(confirm.status).toBe(`failed`)
    expect(confirm.error.message).toContain(`确认后再点一次`)
    expect(mock.calls.token).toHaveLength(1)
    expect(mock.calls.draft).toHaveLength(1)

    mock.reset()
    clearTokenCache()
    mock.nextToken.push({ errcode: 40164 })
    const blocked = await waitJob(context.app, cookie, (await postJob(context.app, cookie)).json().jobId)
    expect(blocked.error.message).not.toMatch(/\d{1,3}(\.\d{1,3}){3}/)
    expect(blocked.error.ip).toBe(`203.0.113.10`)
    expect(blocked.error.action).toBe(`open-settings`)

    mock.reset()
    clearTokenCache()
    mock.nextDraft.push({ errcode: 48001 })
    const unauthorized = await waitJob(context.app, cookie, (await postJob(context.app, cookie)).json().jobId)
    expect(unauthorized.error.action).toBe(`copy-wechat`)
    expect(unauthorized.error.message).toContain(`复制到公众号`)

    mock.reset()
    clearTokenCache()
    mock.nextDraft.push({ errcode: 45009 })
    const quota = await waitJob(context.app, cookie, (await postJob(context.app, cookie)).json().jobId)
    expect(quota.error.message).toContain(`次数用完了`)

    mock.reset()
    clearTokenCache()
    mock.nextDraft.push({ errcode: 45002 })
    const tooLongId = (await postJob(context.app, cookie)).json().jobId as string
    const tooLong = await waitJob(context.app, cookie, tooLongId)
    expect(tooLong.error.wxErrcode).toBe(45002)
    expect(inspectDraftJob(tooLongId)?.hasSecret).toBe(false)
  })

  it(`正文超过配置的字数时不调用草稿接口`, async () => {
    applyEnv(mock.origin, { WECHAT_DRAFT_CONTENT_MAX_CHARS: `5` })
    const tiny = await createTestApp(roomy)
    try {
      const cookie = await ownerCookie(tiny.app)
      const created = await postJob(tiny.app, cookie, jobBody({ html: `<p>一二三四五六</p>` }))
      const failed = await waitJob(tiny.app, cookie, created.json().jobId as string)
      expect(failed.status).toBe(`failed`)
      expect(failed.error.wxErrcode).toBe(45002)
      expect(mock.calls.draft).toHaveLength(0)
      expect(inspectDraftJob(created.json().jobId)?.hasSecret).toBe(false)
    }
    finally {
      applyEnv(mock.origin)
      await tiny.app.close()
      await tiny.client.close()
    }
  })

  it(`图片空间的图会被压到 1MB 以内，GIF 变静图，第二次命中缓存`, async () => {
    const cookie = await ownerCookie(context.app)
    const owner = await context.app.inject({ url: `/v1/owner`, headers: { cookie } })
    const slug = owner.json().owner.publicSlug
    const large = Buffer.alloc(1_500_000, 7)
    large.set(png.subarray(0, 8), 0)
    const gif = Buffer.concat([Buffer.from(`GIF89a`), Buffer.alloc(32, 1)])
    context.storage.put(`u/${slug}/2026/09/largepng000000000000.png`, { size: large.length, mime: `image/png`, body: large })
    context.storage.put(`u/${slug}/2026/09/motiongif000000000000.gif`, { size: gif.length, mime: `image/gif`, body: gif })
    const html = [
      `<img src="https://mmbiz.qpic.cn/keep.jpg">`,
      `<img src="http://127.0.0.1:8787/u/${slug}/2026/09/largepng000000000000.png">`,
      `<img src="http://127.0.0.1:8787/u/${slug}/2026/09/motiongif000000000000.gif">`,
    ].join(``)
    const created = await postJob(context.app, cookie, jobBody({ html }))
    const done = await waitJob(context.app, cookie, created.json().jobId)
    expect(done.status).toBe(`done`)
    expect(done.result.warnings).toEqual([`第 3 张动图会变成静图`])
    expect(mock.calls.uploadimg.length).toBe(2)
    expect(mock.calls.uploadimg.every(item => item.bytes < 1_000_000)).toBe(true)
    expect(mock.calls.uploadimg.some(item => item.filename === `image.jpg`)).toBe(true)
    const content = (mock.calls.draft[0] as { articles: Array<{ content: string }> }).articles[0]?.content ?? ``
    expect(content).toContain(`https://mmbiz.qpic.cn/keep.jpg`)
    expect(content).not.toContain(`largepng`)
    expect(content).not.toContain(`<script`)

    const uploads = mock.calls.uploadimg.length
    const materials = mock.calls.material.length
    const second = await postJob(context.app, cookie, jobBody({ html }))
    const again = await waitJob(context.app, cookie, second.json().jobId)
    expect(again.status).toBe(`done`)
    expect(mock.calls.uploadimg.length).toBe(uploads)
    expect(mock.calls.material.length).toBe(materials)
  })

  it.each([`content`, `cover`])(`拒绝访问当前图片空间之外的 %s 对象`, async (kind) => {
    const cookie = await ownerCookie(context.app)
    const src = `http://127.0.0.1:8787/outside-space/photo.png`
    const read = vi.spyOn(context.storage, `head`)
    try {
      const response = await postJob(context.app, cookie, jobBody(kind === `cover` ? { cover: { src } } : { html: `<img src="${src}">` }))
      const job = await waitJob(context.app, cookie, response.json().jobId)
      expect(kind === `cover` ? job.error : job.images[0].error).toMatchObject({ code: `FETCH_BLOCKED` })
      expect(read).not.toHaveBeenCalled()
    }
    finally {
      read.mockRestore()
    }
  })

  it(`超过 40 张、本地图片地址和内网图片会被拒绝`, async () => {
    const cookie = await ownerCookie(context.app)
    const many = Array.from({ length: 41 }, (_item, index) => `<img src="https://mmbiz.qpic.cn/${index}.jpg">`).join(``)
    const tooMany = await waitJob(context.app, cookie, (await postJob(context.app, cookie, jobBody({ html: many }))).json().jobId)
    expect(tooMany.status).toBe(`failed`)
    expect(tooMany.error.message).toContain(`40`)
    expect(mock.calls.uploadimg).toHaveLength(0)

    mock.reset()
    clearTokenCache()
    const local = await waitJob(context.app, cookie, (await postJob(context.app, cookie, jobBody({
      html: `<img src="data:image/png;base64,aaaa">`,
    }))).json().jobId)
    expect(local.error.message).toContain(`还没上传到图片空间`)

    mock.reset()
    clearTokenCache()
    const loopback = await waitJob(context.app, cookie, (await postJob(context.app, cookie, jobBody({
      html: `<img src="http://127.0.0.1/secret.jpg">`,
    }))).json().jobId)
    expect(loopback.status).toBe(`needs_attention`)
    expect(loopback.images[0].error.message).toContain(`不允许下载`)
    expect(loopback.error).toBeUndefined()
    expect(mock.calls.uploadimg).toHaveLength(0)
  })

  it(`日志里没有密钥和凭证，删除账号会清掉服务端记录`, async () => {
    const text = logs.join(``)
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain(`another_secret_value`)
    expect(text).not.toContain(`wx_test_token_value`)
    expect(text).not.toContain(`access_token=`)

    const cookie = await ownerCookie(context.app)
    const created = await postJob(context.app, cookie)
    await waitJob(context.app, cookie, created.json().jobId)
    const listed = await context.app.inject({
      method: `GET`,
      url: `/v1/wechat/accounts`,
      headers: { ...browserHeaders, cookie },
    })
    expect(listed.json().egressIp).toBe(`203.0.113.10`)
    expect(listed.json().egressHint).toBe(`server`)
    expect(listed.json().accounts.some((item: { appid: string }) => item.appid === APPID)).toBe(true)
    expect(JSON.stringify(listed.json())).not.toContain(SECRET)
    const removed = await context.app.inject({
      method: `DELETE`,
      url: `/v1/wechat/accounts/${APPID}`,
      headers: { ...browserHeaders, cookie },
    })
    expect(removed.statusCode).toBe(200)
    const after = await context.app.inject({
      method: `GET`,
      url: `/v1/wechat/accounts`,
      headers: { ...browserHeaders, cookie },
    })
    expect(after.json().accounts.some((item: { appid: string }) => item.appid === APPID)).toBe(false)
  })

  it(`回环地址不返回 IP，没配出口时是空字符串而不是一句话`, async () => {
    const previous = process.env.WECHAT_DRAFT_EGRESS_IP
    const local = await createTestApp({ ...roomy, API_ORIGIN: `http://127.0.0.1:8787` }, {
      lookupPublicIp: async () => `198.51.100.20`,
    })
    delete process.env.WECHAT_DRAFT_EGRESS_IP
    const unknown = await createTestApp({ ...roomy, API_ORIGIN: `https://api.example.test` })
    process.env.WECHAT_DRAFT_EGRESS_IP = `203.0.113.10`
    const server = await createTestApp({ ...roomy, API_ORIGIN: `https://api.example.test` })
    process.env.WECHAT_DRAFT_EGRESS_IP = `请联系墨笔获取`
    const sentence = await createTestApp({ ...roomy, API_ORIGIN: `https://api.example.test` })
    try {
      const listed = await local.app.inject({
        method: `GET`,
        url: `/v1/wechat/accounts`,
        headers: { ...browserHeaders, cookie: await ownerCookie(local.app) },
      })
      expect(listed.statusCode).toBe(200)
      expect(listed.json().egressIp).toBe(``)
      expect(listed.json().egressHint).toBe(`local`)

      const hidden = await unknown.app.inject({
        method: `GET`,
        url: `/v1/wechat/accounts`,
        headers: { ...browserHeaders, cookie: await ownerCookie(unknown.app) },
      })
      expect(hidden.json().egressIp).toBe(``)
      expect(hidden.json().egressHint).toBe(`unknown`)

      const configured = await server.app.inject({
        method: `GET`,
        url: `/v1/wechat/accounts`,
        headers: { ...browserHeaders, cookie: await ownerCookie(server.app) },
      })
      expect(configured.json().egressIp).toBe(`203.0.113.10`)
      expect(configured.json().egressHint).toBe(`server`)

      const junk = await sentence.app.inject({
        method: `GET`,
        url: `/v1/wechat/accounts`,
        headers: { ...browserHeaders, cookie: await ownerCookie(sentence.app) },
      })
      expect(junk.json().egressIp).toBe(``)
      expect(junk.json().egressHint).toBe(`unknown`)
      for (const body of [listed.json(), hidden.json(), configured.json(), junk.json()]) {
        const egressIp = String(body.egressIp ?? ``)
        expect(egressIp === `` || /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(egressIp)).toBe(true)
      }
    }
    finally {
      if (previous == null)
        delete process.env.WECHAT_DRAFT_EGRESS_IP
      else
        process.env.WECHAT_DRAFT_EGRESS_IP = previous
      await local.app.close()
      await local.client.close()
      await unknown.app.close()
      await unknown.client.close()
      await server.app.close()
      await server.client.close()
      await sentence.app.close()
      await sentence.client.close()
    }
  })
})
