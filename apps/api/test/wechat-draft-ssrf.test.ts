import { describe, expect, it, vi } from 'vitest'
import { fetchPublicImage, rejectionReason } from '../src/wechat-draft/ssrf'
import { rejectNonFixtureAddress } from './env'

const blocked: Array<[string, string]> = [
  [`10.1.2.3`, `private`],
  [`172.16.4.1`, `private`],
  [`192.168.1.9`, `private`],
  [`127.0.0.1`, `loopback`],
  [`169.254.8.8`, `link-local`],
  [`100.64.1.1`, `cgnat`],
  [`100.100.100.200`, `metadata`],
  [`224.0.0.1`, `multicast`],
  [`240.1.1.1`, `reserved`],
  [`::ffff:127.0.0.1`, `loopback`],
  [`::ffff:10.0.0.8`, `private`],
  [`fc00::1`, `ula`],
  [`fd12:3456::1`, `ula`],
  [`fe80::1`, `link-local`],
]

describe(`草稿图片的 SSRF 防护`, () => {
  it.each([`64:ff9b::1`, `64:ff9b:1::1`, `2002::1`, `2001::1`, `fec0::1`])(`拒绝保留的 IPv6 范围 %s`, (ip) => {
    expect(rejectionReason(ip)).toBe(`reserved`)
  })

  it(`直接填写保留 IPv6 地址时无需查询 DNS`, async () => {
    const lookup = vi.fn(async () => { throw new Error(`unexpected DNS lookup`) })
    const request = vi.fn()
    await expect(fetchPublicImage(`https://[2002::1]/a.jpg`, { lookup, request })).rejects.toMatchObject({ reason: `reserved` })
    expect(lookup).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it(`拒绝每一类内网和保留地址`, async () => {
    for (const [address, reason] of blocked) {
      expect(rejectionReason(address)).toBe(reason)
      const request = vi.fn()
      await expect(fetchPublicImage(`https://images.example/a.jpg`, {
        lookup: async () => [address],
        request,
      })).rejects.toMatchObject({ reason })
      expect(request).not.toHaveBeenCalled()
    }
  })

  it(`重定向后重新校验地址`, async () => {
    const request = vi.fn(async () => ({
      status: 302,
      headers: { location: `https://inside.example/a.jpg` },
      body: Buffer.alloc(0),
    }))
    await expect(fetchPublicImage(`https://images.example/start.jpg`, {
      lookup: async hostname => hostname === `inside.example` ? [`127.0.0.1`] : [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request,
    })).rejects.toMatchObject({ reason: `loopback` })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it(`超过 10MB、超时、非图片类型和错误魔数都会拒绝`, async () => {
    await expect(fetchPublicImage(`https://images.example/big.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 200, headers: { 'content-type': `image/jpeg` }, body: Buffer.alloc(10 * 1024 * 1024 + 1) }),
    })).rejects.toMatchObject({ reason: `size` })

    let rejectHang: (error: Error) => void = () => {}
    const hanging = new Promise<never>((_resolve, reject) => {
      rejectHang = reject
    })
    await expect(fetchPublicImage(`https://images.example/slow.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: () => hanging,
      timeoutMs: 20,
    })).rejects.toMatchObject({ reason: `timeout` })
    rejectHang(new Error(`stop`))

    await expect(fetchPublicImage(`https://images.example/note.txt`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 200, headers: { 'content-type': `text/plain` }, body: Buffer.from(`hello`) }),
    })).rejects.toMatchObject({ reason: `type` })

    await expect(fetchPublicImage(`https://images.example/fake.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 200, headers: { 'content-type': `image/jpeg` }, body: Buffer.from(`not-an-image`) }),
    })).rejects.toMatchObject({ reason: `magic` })

    await expect(fetchPublicImage(`ftp://images.example/a.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: vi.fn(),
    })).rejects.toMatchObject({ reason: `protocol` })

    await expect(fetchPublicImage(`https://images.example:8443/a.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: vi.fn(),
    })).rejects.toMatchObject({ reason: `protocol` })
  })

  it(`非 2xx 时带上对方的状态码`, async () => {
    await expect(fetchPublicImage(`https://images.example/a.jpg`, {
      lookup: async () => [`203.0.113.20`],
      rejection: rejectNonFixtureAddress,
      request: async () => ({ status: 403, headers: {}, body: Buffer.alloc(0) }),
    })).rejects.toMatchObject({ reason: `status`, httpStatus: 403 })
  })
})

describe(`代理假 IP 段（198.18.0.0/15）`, () => {
  const saved = { env: process.env.NODE_ENV, flag: process.env.WECHAT_DRAFT_ALLOW_FAKE_IP }
  function restore() {
    if (saved.env == null)
      delete process.env.NODE_ENV
    else
      process.env.NODE_ENV = saved.env
    if (saved.flag == null)
      delete process.env.WECHAT_DRAFT_ALLOW_FAKE_IP
    else
      process.env.WECHAT_DRAFT_ALLOW_FAKE_IP = saved.flag
  }

  it(`默认拦截；非生产且显式打开才放行，生产里设了也不放行，其他保留地址不受影响`, () => {
    try {
      delete process.env.WECHAT_DRAFT_ALLOW_FAKE_IP
      process.env.NODE_ENV = `development`
      expect(rejectionReason(`198.18.0.166`)).toBe(`reserved`)

      process.env.WECHAT_DRAFT_ALLOW_FAKE_IP = `true`
      expect(rejectionReason(`198.18.0.166`)).toBeNull()
      expect(rejectionReason(`198.19.255.1`)).toBeNull()
      expect(rejectionReason(`10.0.0.1`)).toBe(`private`)
      expect(rejectionReason(`127.0.0.1`)).toBe(`loopback`)
      expect(rejectionReason(`169.254.169.254`)).toBe(`link-local`)
      expect(rejectionReason(`100.100.100.200`)).toBe(`metadata`)

      process.env.NODE_ENV = `production`
      expect(rejectionReason(`198.18.0.166`)).toBe(`reserved`)
    }
    finally {
      restore()
    }
  })
})
