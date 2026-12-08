import { describe, expect, it } from 'vitest'
import { resolveTelemetryChannel } from '@/utils/telemetry-channel'

const SITE_URL = `https://editor.example.com/app/`
const PARAMS = `?host=obsidian&src=obsidian&pv=0.1.0`

describe(`统计渠道`, () => {
  it(`在线版嵌入：obsidian`, () => {
    expect(resolveTelemetryChannel(`https://editor.example.com/${PARAMS}`, false, SITE_URL)).toBe(`obsidian`)
  })

  it(`离线构建的回环来源：obsidian-offline`, () => {
    expect(resolveTelemetryChannel(`http://127.0.0.1:41234/${PARAMS}`, true, SITE_URL)).toBe(`obsidian-offline`)
  })

  it(`在线构建里的回环来源（开发服务）仍是 web`, () => {
    expect(resolveTelemetryChannel(`http://127.0.0.1:5174/mobi/${PARAMS}`, false, SITE_URL)).toBe(`web`)
  })

  it(`只认 127.0.0.1，localhost 和局域网地址不算`, () => {
    expect(resolveTelemetryChannel(`http://localhost:41234/${PARAMS}`, true, SITE_URL)).toBe(`web`)
    expect(resolveTelemetryChannel(`http://192.168.1.5:41234/${PARAMS}`, true, SITE_URL)).toBe(`web`)
  })

  it(`缺任何一个参数都是 web`, () => {
    expect(resolveTelemetryChannel(`https://editor.example.com/?host=obsidian`, false, SITE_URL)).toBe(`web`)
    expect(resolveTelemetryChannel(`https://editor.example.com/?src=obsidian`, false, SITE_URL)).toBe(`web`)
    expect(resolveTelemetryChannel(`https://editor.example.com/`, false, SITE_URL)).toBe(`web`)
  })

  it(`其他域名带参数也是 web`, () => {
    expect(resolveTelemetryChannel(`https://www.editor.example.com/${PARAMS}`, false, SITE_URL)).toBe(`web`)
    expect(resolveTelemetryChannel(`https://example.com/${PARAMS}`, false, SITE_URL)).toBe(`web`)
  })

  it(`地址解析失败回落 web`, () => {
    expect(resolveTelemetryChannel(`乱码`, true, SITE_URL)).toBe(`web`)
  })
})
