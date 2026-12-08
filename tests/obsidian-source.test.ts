import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from '../apps/obsidian/src/settings'
import { originOf, resolveDevSource, resolveOfflineSource } from '../apps/obsidian/src/source'

describe(`插件设置`, () => {
  it(`缺省与脏数据回落到默认值`, () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings({ devUrl: 5 })).toEqual(DEFAULT_SETTINGS)
  })

  it(`devUrl 去掉首尾空白`, () => {
    expect(normalizeSettings({ devUrl: ` http://127.0.0.1:5173/mobi/ ` }).devUrl).toBe(`http://127.0.0.1:5173/mobi/`)
  })
})

describe(`来源地址`, () => {
  it(`默认没有自托管地址`, () => {
    expect(resolveDevSource(DEFAULT_SETTINGS, `0.1.0`)).toBeNull()
  })

  it(`devUrl 有效时使用它，保留原有查询参数`, () => {
    const source = resolveDevSource({ ...DEFAULT_SETTINGS, devUrl: `http://127.0.0.1:5173/mobi/?a=1` }, `0.1.0`)
    expect(source?.kind).toBe(`dev`)
    expect(source?.origin).toBe(`http://127.0.0.1:5173`)
    const url = new URL(source!.url)
    expect(url.pathname).toBe(`/mobi/`)
    expect(url.searchParams.get(`a`)).toBe(`1`)
    expect(url.searchParams.get(`host`)).toBe(`obsidian`)
    expect(url.searchParams.get(`telemetry`)).toBe(`off`)
  })

  it(`允许统计时 URL 带 telemetry=on`, () => {
    const source = resolveOfflineSource(41234, `0.1.0`, true)
    expect(new URL(source.url).searchParams.get(`telemetry`)).toBe(`on`)
  })

  it(`devUrl 不是 http(s) 地址时交由本地离线服务处理`, () => {
    for (const devUrl of [`javascript:alert(1)`, `ftp://example.com/`, `不是网址`, `file:///etc/passwd`])
      expect(resolveDevSource({ ...DEFAULT_SETTINGS, devUrl }, `0.1.0`)).toBeNull()
  })

  it(`devUrl 只接受回环主机，其余交由本地离线服务处理`, () => {
    for (const devUrl of [`https://evil.example/`, `http://192.168.1.5:5173/`, `http://example.com/`])
      expect(resolveDevSource({ ...DEFAULT_SETTINGS, devUrl }, `0.1.0`)).toBeNull()
    for (const devUrl of [`http://localhost:5173/mobi/`, `http://127.0.0.1:5173/mobi/`, `http://[::1]:5173/mobi/`]) {
      const source = resolveDevSource({ ...DEFAULT_SETTINGS, devUrl }, `0.1.0`)
      expect(source?.kind).toBe(`dev`)
      expect(source?.origin).toBe(originOf(devUrl))
    }
  })

  it(`originOf 对自定义协议用正则兜底`, () => {
    expect(originOf(`https://mobi.example.test/a?b=1`)).toBe(`https://mobi.example.test`)
    expect(originOf(`app://f5a8c1/.obsidian/plugins/mobi/mobi-app/index.html?17`)).toBe(`app://f5a8c1`)
    expect(originOf(`乱码`)).toBe(``)
  })

  it(`离线来源指向回环端口，带宿主参数`, () => {
    const source = resolveOfflineSource(41234, `0.1.0`)
    expect(source.kind).toBe(`offline`)
    expect(source.origin).toBe(`http://127.0.0.1:41234`)
    expect(source.url).toBe(`http://127.0.0.1:41234/?host=obsidian&src=obsidian&pv=0.1.0&telemetry=off`)
  })
})
