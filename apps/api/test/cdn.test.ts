import { describe, expect, it, vi } from 'vitest'
import { AliyunCdnRefresher, createCdnRefresher, NoopCdnRefresher } from '../src/cdn'
import { loadConfig } from '../src/config'
import { testEnv } from './env'

describe(`cdn 刷新适配器`, () => {
  it(`每 1000 个 URL 分批，并以换行连接文件地址`, async () => {
    const refreshObjectCaches = vi.fn().mockResolvedValue({})
    const refresher = new AliyunCdnRefresher({ refreshObjectCaches })
    const urls = Array.from({ length: 1001 }, (_, index) => `https://img.example.com/${index}.png`)

    await refresher.refresh(urls)

    expect(refreshObjectCaches).toHaveBeenCalledTimes(2)
    expect(refreshObjectCaches.mock.calls[0]?.[0]).toMatchObject({
      objectType: `File`,
      objectPath: urls.slice(0, 1000).join(`\n`),
    })
    expect(refreshObjectCaches.mock.calls[1]?.[0]).toMatchObject({
      objectType: `File`,
      objectPath: urls[1000],
    })
  })

  it(`单批最多包含 10 个域名`, async () => {
    const refreshObjectCaches = vi.fn().mockResolvedValue({})
    const refresher = new AliyunCdnRefresher({ refreshObjectCaches })
    const urls = Array.from({ length: 11 }, (_, index) => `https://img-${index}.example.com/a.png`)

    await refresher.refresh(urls)

    expect(refreshObjectCaches).toHaveBeenCalledTimes(2)
    expect(refreshObjectCaches.mock.calls[0]?.[0].objectPath.split(`\n`)).toHaveLength(10)
  })

  it(`关闭时工厂返回 Noop 并只记录开关状态`, () => {
    const info = vi.fn()
    const config = loadConfig(testEnv())
    const refresher = createCdnRefresher(config, { info })
    expect(refresher).toBeInstanceOf(NoopCdnRefresher)
    expect(info).toHaveBeenCalledWith({ enabled: false }, `cdn refresh configured`)
  })

  it(`开启时工厂返回阿里云实现且不发出请求`, () => {
    const config = loadConfig(testEnv({
      CDN_REFRESH_ENABLED: `true`,
      CDN_ACCESS_KEY_ID: `cdn-test-key`,
      CDN_ACCESS_KEY_SECRET: `cdn-test-secret`,
    }))
    expect(createCdnRefresher(config)).toBeInstanceOf(AliyunCdnRefresher)
  })
})
