declare const __MOBI_OFFLINE_EMBED__: boolean | undefined
export const OFFLINE_EMBED_BUILD = typeof __MOBI_OFFLINE_EMBED__ !== `undefined` && __MOBI_OFFLINE_EMBED__ === true

export type TelemetryChannel = 'web' | 'obsidian' | 'obsidian-offline'

/**
 * 嵌入 Obsidian 时的统计渠道。只看初始地址里的 host=obsidian 与 src=obsidian：
 * 在线版来源须与部署配置的站点同源；离线构建且来源恰好是 http://127.0.0.1:<端口> 才算离线渠道。
 * offlineBuild 为 false 时回环来源一律算 web，开发服务不会污染统计。
 */
export function resolveTelemetryChannel(href: string, offlineBuild: boolean, siteUrl = import.meta.env.VITE_SITE_URL): TelemetryChannel {
  let url: URL
  try {
    url = new URL(href)
  }
  catch {
    return `web`
  }
  if (url.searchParams.get(`host`) !== `obsidian` || url.searchParams.get(`src`) !== `obsidian`)
    return `web`
  if (offlineBuild && url.protocol === `http:` && url.hostname === `127.0.0.1`)
    return `obsidian-offline`
  if (siteUrl && URL.canParse(siteUrl) && url.origin === new URL(siteUrl).origin)
    return `obsidian`
  return `web`
}
