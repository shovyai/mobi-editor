const LOOKUP_URL = `https://api.ipify.org?format=json`
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

/** 只收能加进公众号白名单的公网 IPv4：内网、回环、链路本地、保留段都不要 */
export function publicIpv4(value: unknown) {
  if (typeof value !== `string`)
    return ``
  const ip = value.trim()
  if (!IPV4.test(ip))
    return ``
  const [a, b] = ip.split(`.`).map(Number)
  if (a === 0 || a === 10 || a === 127 || a >= 224)
    return ``
  if (a === 169 && b === 254)
    return ``
  if (a === 172 && b >= 16 && b <= 31)
    return ``
  if (a === 192 && b === 168)
    return ``
  if (a === 198 && (b === 18 || b === 19))
    return ``
  return ip
}

/**
 * 本机跑 API 时，接口不知道自己的出口 IP（它只会说「在本机运行」）。
 * 这时用浏览器问一下这台电脑的公网 IP，给你一个能复制的值去加白名单。
 * 只在本机 API 的场景用；服务器部署时出口 IP 由服务器返回。
 */
export async function lookupBrowserPublicIp(fetchImpl: typeof fetch = globalThis.fetch) {
  try {
    const response = await fetchImpl(LOOKUP_URL, { signal: AbortSignal.timeout(5000), cache: `no-store` })
    if (!response.ok)
      return ``
    const body = await response.json() as { ip?: unknown }
    return publicIpv4(body.ip)
  }
  catch {
    return ``
  }
}
