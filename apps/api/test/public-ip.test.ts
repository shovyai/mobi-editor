import { afterEach, describe, expect, it } from 'vitest'
import { copyablePublicIpv4, detectPublicIpv4, resetPublicIpCache } from '../src/wechat-draft/public-ip'

afterEach(() => {
  resetPublicIpCache()
})

describe(`可复制的公网 IP`, () => {
  it(`收下公网 IPv4，丢掉说明文字、内网和代理假地址`, () => {
    expect(copyablePublicIpv4(`198.51.100.20`)).toBe(`198.51.100.20`)
    expect(copyablePublicIpv4(` 198.51.100.20\n`)).toBe(`198.51.100.20`)
    expect(copyablePublicIpv4(`API 在本机运行：请把这台电脑的公网 IP 加入白名单`)).toBe(``)
    expect(copyablePublicIpv4(`198.18.0.35`)).toBe(``)
    expect(copyablePublicIpv4(`127.0.0.1`)).toBe(``)
    expect(copyablePublicIpv4(`10.0.0.8`)).toBe(``)
  })

  it(`从查询结果里取出地址，并在短时间内复用`, async () => {
    let calls = 0
    const fetchImpl = (async () => {
      calls += 1
      return new Response(`198.51.100.20\n`, { status: 200 })
    }) as typeof fetch
    await expect(detectPublicIpv4(fetchImpl, () => 1_000)).resolves.toBe(`198.51.100.20`)
    await expect(detectPublicIpv4(fetchImpl, () => 2_000)).resolves.toBe(`198.51.100.20`)
    expect(calls).toBe(1)
  })
})
