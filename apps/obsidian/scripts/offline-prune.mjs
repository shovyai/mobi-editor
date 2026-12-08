/** 离线包里不需要的东西：本机才有的旧版站点，只对网站有意义的页面 */
const PRUNE_TOP_LEVEL = new Set([`guide`, `legacy`, `404.html`, `sitemap.xml`, `robots.txt`, `social-preview.png`, `_redirects`])

/**
 * 墨笔没有配置 MathJax 的 a11y / explorer，这两组组件（语音朗读、盲文数据，约 1.4 MB 原文）
 * 在页面里不会被请求；类型声明文件也不会在浏览器里加载。
 */
const PRUNE_PREFIXES = [`static/mathjax/a11y/`, `static/mathjax/sre/`]

export function isPrunable(relativePath) {
  if (PRUNE_TOP_LEVEL.has(relativePath.split(`/`)[0]))
    return true
  if (PRUNE_PREFIXES.some(prefix => relativePath.startsWith(prefix)))
    return true
  return /\.d\.m?ts$/.test(relativePath)
}

/** Keep the editor shell and remove website-only markup and navigation. */
export function pruneOfflineHtml(html) {
  return html
    .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, ``)
    .replace(/<a\b[^>]*\bhref=["'](?:\.\/|\/)?(?:guide|legacy)(?:[/?#][^"']*)?["'][^>]*>[\s\S]*?<\/a>/gi, ``)
}
