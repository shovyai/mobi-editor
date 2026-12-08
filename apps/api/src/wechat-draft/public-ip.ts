const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/
const CACHE_MS = 60_000
const LOOKUP_URL = `https://api.ipify.org`

let cached: { ip: string, at: number } | null = null

export function copyablePublicIpv4(value: string) {
  const ip = value.trim()
  if (!IPV4.test(ip))
    return ``
  const [a, b] = ip.split(`.`).map(Number)
  if (a === 0 || a === 10 || a === 127)
    return ``
  if (a === 169 && b === 254)
    return ``
  if (a === 172 && b >= 16 && b <= 31)
    return ``
  if (a === 192 && b === 168)
    return ``
  if (a === 198 && (b === 18 || b === 19))
    return ``
  if (a >= 224)
    return ``
  return ip
}

export function resetPublicIpCache() {
  cached = null
}

export async function detectPublicIpv4(fetchImpl: typeof fetch = globalThis.fetch, now = Date.now) {
  if (cached && now() - cached.at < CACHE_MS)
    return cached.ip
  try {
    const response = await fetchImpl(LOOKUP_URL, { signal: AbortSignal.timeout(4_000) })
    if (!response.ok)
      return cached?.ip ?? ``
    const ip = copyablePublicIpv4(await response.text())
    if (!ip)
      return cached?.ip ?? ``
    cached = { ip, at: now() }
    return ip
  }
  catch {
    return cached?.ip ?? ``
  }
}
