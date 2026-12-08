import { afterEach, describe, expect, it, vi } from 'vitest'
import { createJob, deleteAccount, getJob, listAccounts } from '@/services/wechat-draft/api'

const APPID = [`wx`, `01234567`, `89abcdef`].join(``)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe(`草稿推送接口客户端`, () => {
  it(`走现有的 apiRequest，不携带凭证`, async () => {
    vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ jobId: `job-1`, accounts: [], egressIp: `203.0.113.10`, status: `done`, progress: { done: 0, total: 0 } }), {
      status: 200,
      headers: { 'content-type': `application/json` },
    }))
    vi.stubGlobal(`fetch`, fetchMock)
    await createJob({
      appid: APPID,
      secret: `test_secret_not_real`,
      title: `标题`,
      html: `<p>甲</p>`,
      cover: { src: `https://mmbiz.qpic.cn/a.jpg` },
    })
    await getJob(`job-1`)
    await listAccounts()
    await deleteAccount(APPID)
    const first = fetchMock.mock.calls[0]
    expect(String(first?.[0])).toContain(`/v1/wechat/draft-jobs`)
    const init = first?.[1] as RequestInit
    expect(init.credentials).toBe(`include`)
    expect((init.headers as Record<string, string>)[`X-Mobi-Request`]).toBe(`1`)
    expect(String(init.body)).not.toContain(`access_token`)
    expect(fetchMock.mock.calls.map(call => String(call[0])).some(url => url.includes(`/v1/wechat/accounts/`))).toBe(true)
  })

  it(`html 格式的 413 说明是正文加封面超过 3MB`, async () => {
    vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(`<html>Request Entity Too Large</html>`, {
      status: 413,
      headers: { 'content-type': `text/html` },
    })))
    await expect(createJob({
      appid: APPID,
      secret: `test_secret_not_real`,
      title: `标题`,
      html: `<p>甲</p>`,
      cover: { src: `https://mmbiz.qpic.cn/a.jpg` },
    })).rejects.toThrow(`推送内容超过 3MB（正文 + 封面）`)
  })
})
