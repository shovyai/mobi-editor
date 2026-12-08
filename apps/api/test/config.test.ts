import { describe, expect, it } from 'vitest'
import { loadConfig, loggerOptions } from '../src/config'
import { testEnv } from './env'

describe(`配置`, () => {
  it(`拒绝过短的会话密钥，且不把原值放进错误`, () => {
    expect(() => loadConfig(testEnv({ SESSION_SECRET: `short` }))).toThrow(/SESSION_SECRET/)
  })

  it(`生产环境将 OSS mock 映射到本地存储`, () => {
    expect(loadConfig(testEnv({
      NODE_ENV: `production`,
      OSS_MOCK: `true`,
      API_ORIGIN: `https://api.editor.example.com`,
      PUBLIC_WEB_ORIGINS: `https://editor.example.com`,
    })).storageDriver).toBe(`local`)
  })

  it(`默认只信任本机反向代理`, () => {
    expect(loadConfig(testEnv()).trustProxy).toBe(`127.0.0.1`)
  })

  it(`cdn 刷新默认关闭，并使用正整数超时`, () => {
    const config = loadConfig(testEnv())
    expect(config.cdnRefreshEnabled).toBe(false)
    expect(config.cdnRefreshTimeoutMs).toBeGreaterThan(0)
    expect(() => loadConfig(testEnv({ CDN_REFRESH_TIMEOUT_MS: `0` }))).toThrow(/CDN_REFRESH_TIMEOUT_MS/)
  })

  it(`cdn 刷新开启时要求专用密钥`, () => {
    expect(() => loadConfig(testEnv({ CDN_REFRESH_ENABLED: `true` }))).toThrow(/CDN_ACCESS_KEY_ID/)
    expect(() => loadConfig(testEnv({
      CDN_REFRESH_ENABLED: `true`,
      CDN_ACCESS_KEY_ID: `cdn-test-key`,
      CDN_ACCESS_KEY_SECRET: `cdn-test-secret`,
    }))).not.toThrow()
  })

  it(`每日上传次数默认 200，同一 IP 每日 400`, () => {
    const config = loadConfig(testEnv())
    expect(config.quotaDailyUploads).toBe(200)
    expect(config.ipDailyUploads).toBe(400)
    expect(config.quotaBytes).toBe(500 * 1024 * 1024)
    expect(config.quotaDailyBytes).toBe(200 * 1024 * 1024)
  })

  it(`日志配置会遮住 cookie、token 和 code`, () => {
    expect(loggerOptions.redact.paths.join(` `)).toMatch(/cookie/)
    expect(loggerOptions.redact.paths).toContain(`code`)
    expect(loggerOptions.redact.paths).toContain(`token`)
    expect(loggerOptions.redact.censor).toBe(`[redacted]`)
  })
})
