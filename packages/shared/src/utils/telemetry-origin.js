/** 匿名统计排除本机与局域网来源；只判断来源，不保存 URL。 */
export function isLocalTelemetryOrigin(origin) {
  if (!origin)
    return false
  if (origin === `null`)
    return true
  try {
    const url = new URL(origin)
    if (url.protocol === `file:`)
      return true
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, ``)
    if (host === `localhost` || host.endsWith(`.localhost`) || host.endsWith(`.local`) || host.endsWith(`.internal`))
      return true
    if (host === `::1` || host === `::` || /^(?:fc|fd)[\da-f]{2}:|^fe[89ab][\da-f]:/u.test(host))
      return true
    const parts = host.split(`.`).map(Number)
    if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255))
      return false
    const [a, b] = parts
    return a === 0 || a === 127 || a === 10
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 169 && b === 254)
  }
  catch {
    return false
  }
}

/** 来源恰好是 http://127.0.0.1:<端口>（Obsidian 离线版的回环服务）；不接受 localhost、其他回环地址或带路径的写法 */
export function isLoopbackHttpOrigin(origin) {
  return typeof origin === `string` && /^http:\/\/127\.0\.0\.1:\d{1,5}$/u.test(origin)
}
