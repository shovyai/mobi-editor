import type { ContentMeasure } from './config'

const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script>/gi
const SCRIPT_EMPTY = /<script\b[^>]*\/>/gi
const IMG_TAG = /<img(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi
const SRC_ATTR = /(\s+src\s*=\s*)(?:"([^"]*)"|'([^']*)')|"[^"]*"|'[^']*'/gi

function imageSrc(tag: string) {
  for (const match of tag.matchAll(SRC_ATTR)) {
    if (match[1])
      return match
  }
}

export function codePointLength(value: string) {
  return Array.from(value).length
}

export function rewriteDraftHtml(html: string, replacements: Map<string, string>) {
  const stripped = html.replace(SCRIPT_BLOCK, ``).replace(SCRIPT_EMPTY, ``)
  return stripped.replace(IMG_TAG, (tag) => {
    const match = imageSrc(tag)
    if (!match)
      return tag
    const [attribute, prefix, doubleQuoted, singleQuoted] = match
    const next = replacements.get(doubleQuoted ?? singleQuoted)
    const quote = doubleQuoted === undefined ? `'` : `"`
    if (next == null || next.includes(quote))
      return tag
    return tag.slice(0, match.index) + prefix + quote + next + quote + tag.slice(match.index + attribute.length)
  })
}

function visibleText(html: string) {
  const withoutScripts = html.replace(SCRIPT_BLOCK, ``).replace(SCRIPT_EMPTY, ``)
  const text = withoutScripts
    .replace(/<br\s*\/?>/gi, `\n`)
    .replace(/<\/(p|div|section|h[1-6]|li|tr|blockquote)>/gi, `\n`)
    .replace(/<[^>]+>/g, ``)
    .replace(/&nbsp;/gi, ` `)
    .replace(/&amp;/gi, `&`)
    .replace(/&lt;/gi, `<`)
    .replace(/&gt;/gi, `>`)
    .replace(/\u00A0/g, ` `)
  return text
    .split(`\n`)
    .map(line => line.replace(/[ \t]+/g, ` `).trim())
    .join(`\n`)
    .replace(/\n{3,}/g, `\n\n`)
    .trim()
}

export function measureContent(html: string, measure: ContentMeasure) {
  if (measure === `text`)
    return codePointLength(visibleText(html))
  return codePointLength(html)
}

export function listImageSrcs(html: string) {
  const srcs: string[] = []
  const seen = new Set<string>()
  for (const [tag] of html.matchAll(IMG_TAG)) {
    const match = imageSrc(tag)
    const src = match?.[2] ?? match?.[3]
    if (src === undefined || seen.has(src))
      continue
    seen.add(src)
    srcs.push(src)
  }
  return srcs
}

export function decodeHtmlAttribute(value: string) {
  return value
    .replace(/&quot;/gi, `"`)
    .replace(/&#34;/g, `"`)
    .replace(/&apos;/gi, `'`)
    .replace(/&#39;/g, `'`)
    .replace(/&#38;/g, `&`)
    .replace(/&amp;/gi, `&`)
}

export function imageRequestUrl(src: string) {
  return decodeHtmlAttribute(src)
}

export function stripImageTags(html: string, srcs: Set<string>) {
  return html.replace(IMG_TAG, (tag) => {
    const match = imageSrc(tag)
    const src = match?.[2] ?? match?.[3]
    if (src === undefined || !srcs.has(src))
      return tag
    return ``
  })
}
