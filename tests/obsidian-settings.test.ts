import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from '../apps/obsidian/src/settings'

describe(`插件设置：writeBack`, () => {
  it(`默认关闭`, () => {
    expect(DEFAULT_SETTINGS.writeBack).toBe(false)
    expect(normalizeSettings(undefined).writeBack).toBe(false)
  })

  it(`只认布尔 true`, () => {
    expect(normalizeSettings({ writeBack: true }).writeBack).toBe(true)
    expect(normalizeSettings({ writeBack: `true` }).writeBack).toBe(false)
    expect(normalizeSettings({ writeBack: 1 }).writeBack).toBe(false)
  })

  it(`保留已有的 devUrl`, () => {
    expect(normalizeSettings({ devUrl: ` http://127.0.0.1:5173/ `, writeBack: true })).toEqual({
      devUrl: `http://127.0.0.1:5173/`,
      writeBack: true,
      source: `offline`,
      offlinePort: 0,
      allowTelemetry: false,
    })
  })
})

describe(`插件设置：匿名统计`, () => {
  it(`默认关闭`, () => {
    expect(DEFAULT_SETTINGS.allowTelemetry).toBe(false)
    expect(normalizeSettings(undefined).allowTelemetry).toBe(false)
  })

  it(`只认布尔 true`, () => {
    expect(normalizeSettings({ allowTelemetry: true }).allowTelemetry).toBe(true)
    expect(normalizeSettings({ allowTelemetry: `true` }).allowTelemetry).toBe(false)
  })
})

describe(`插件设置：离线来源`, () => {
  it(`默认离线、端口未选`, () => {
    expect(DEFAULT_SETTINGS.source).toBe(`offline`)
    expect(normalizeSettings({}).source).toBe(`offline`)
    expect(DEFAULT_SETTINGS.offlinePort).toBe(0)
  })

  it(`迁移旧的在线设置，未知值回落到离线`, () => {
    expect(normalizeSettings({ source: `online` }).source).toBe(`offline`)
    expect(normalizeSettings({ source: `whatever` }).source).toBe(`offline`)
    expect(normalizeSettings({ source: 1 }).source).toBe(`offline`)
  })

  it(`offlinePort 只认 1024 到 65535 的整数，其他回落 0`, () => {
    expect(normalizeSettings({ offlinePort: 41234 }).offlinePort).toBe(41234)
    expect(normalizeSettings({ offlinePort: 80 }).offlinePort).toBe(0)
    expect(normalizeSettings({ offlinePort: 70000 }).offlinePort).toBe(0)
    expect(normalizeSettings({ offlinePort: 4.5 }).offlinePort).toBe(0)
    expect(normalizeSettings({ offlinePort: `41234` }).offlinePort).toBe(0)
  })
})
