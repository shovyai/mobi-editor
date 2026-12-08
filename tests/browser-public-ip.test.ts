import { describe, expect, it } from 'vitest'
import { lookupBrowserPublicIp, publicIpv4 } from '../apps/web/src/utils/browser-public-ip'

describe(`浏览器查本机公网 IP`, () => {
  it(`只收公网 IPv4`, () => {
    expect(publicIpv4(`198.51.100.10`)).toBe(`198.51.100.10`)
    for (const bad of [`10.0.0.1`, `127.0.0.1`, `192.168.1.5`, `172.20.1.1`, `169.254.1.1`, `224.0.0.1`, `::1`, `abc`, ``, 12])
      expect(publicIpv4(bad)).toBe(``)
  })

  it(`查询成功返回 IP，失败或查到内网地址返回空`, async () => {
    const ok = (async () => new Response(JSON.stringify({ ip: `203.0.113.10` }))) as unknown as typeof fetch
    const priv = (async () => new Response(JSON.stringify({ ip: `10.1.1.1` }))) as unknown as typeof fetch
    const down = (async () => { throw new Error(`offline`) }) as unknown as typeof fetch
    const bad = (async () => new Response(`no`, { status: 500 })) as unknown as typeof fetch
    expect(await lookupBrowserPublicIp(ok)).toBe(`203.0.113.10`)
    expect(await lookupBrowserPublicIp(priv)).toBe(``)
    expect(await lookupBrowserPublicIp(down)).toBe(``)
    expect(await lookupBrowserPublicIp(bad)).toBe(``)
  })
})
