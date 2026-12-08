export function codePointLength(value: string) {
  return Array.from(value).length
}

export type BlockReason = `pending` | `local-path` | `empty`

function clipSrc(src: string) {
  const value = src.trim()
  const chars = Array.from(value)
  if (chars.length <= 40)
    return value
  return `${chars.slice(0, 40).join(``)}…`
}

export function blockReason(src: string): BlockReason | null {
  const value = src.trim()
  if (!value)
    return `empty`
  if (/^data:/i.test(value) || /^blob:/i.test(value))
    return `pending`
  if (/^file:/i.test(value) || !/^[a-z][a-z0-9+.-]*:/i.test(value))
    return `local-path`
  return null
}

function blockedNote(src: string, reason: BlockReason) {
  if (reason === `pending`)
    return `还在上传，或上传失败：等几秒；一直不变就删掉这张图重新插入`
  if (reason === `local-path`)
    return `本地路径 ${clipSrc(src)}，不会自动上传：删掉这张图，或重新插入`
  return `这张图没有地址：删掉后重新插入`
}

function decodeHtmlAttribute(value: string) {
  return value
    .replace(/&quot;/gi, `"`)
    .replace(/&#39;/g, `'`)
    .replace(/&lt;/gi, `<`)
    .replace(/&gt;/gi, `>`)
    .replace(/&#38;/g, `&`)
    .replace(/&amp;/gi, `&`)
}

function imageSrcs(html: string) {
  return [...html.matchAll(/<img\s[^>]*src="([^"]*)"/gi)].map(match => decodeHtmlAttribute(match[1] ?? ``))
}

export type DraftImageKind = `space` | `mmbiz` | `external` | `blocked`

export interface DraftImageRow {
  src: string
  kind: DraftImageKind
  label: string
  note: string
  reason?: BlockReason
  unavailable?: boolean
}

function imageUrl(src: string) {
  const decoded = decodeHtmlAttribute(src)
  try {
    const url = new URL(decoded)
    if (url.protocol !== `http:` && url.protocol !== `https:`)
      return null
    return url
  }
  catch {
    return null
  }
}

function isOwn(url: URL, imgOrigin: string) {
  if (!imgOrigin)
    return false
  try {
    return url.origin === new URL(imgOrigin).origin
  }
  catch {
    return false
  }
}

export function describeImage(src: string, imgOrigin = ``): DraftImageRow {
  const reason = blockReason(src)
  if (reason)
    return { src, kind: `blocked`, label: `未上传`, note: blockedNote(src, reason), reason }
  const url = imageUrl(src)
  if (!url)
    return { src, kind: `blocked`, label: `未上传`, note: blockedNote(src, `local-path`), reason: `local-path` }
  const last = decodeURIComponentSafe(url.pathname.split(`/`).filter(Boolean).pop() || url.hostname)
  const gif = /\.gif$/i.test(last)
  const notes: string[] = []
  if (gif)
    notes.push(`动图会变成静图`)
  if (url.hostname === `mmbiz.qpic.cn` || url.hostname === `mmbiz.qlogo.cn`)
    return { src, kind: `mmbiz`, label: `${url.hostname}/${last}`, note: notes.join(`；`) }
  if (isOwn(url, imgOrigin))
    return { src, kind: `space`, label: last, note: notes.join(`；`) }
  notes.push(`外部图片由服务器下载`)
  return { src, kind: `external`, label: `${url.hostname}/${last}`, note: notes.join(`；`) }
}

function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

export function listDraftImages(html: string, imgOrigin = ``) {
  const unique = [...new Set(imageSrcs(html))]
  return unique.map(src => describeImage(src, imgOrigin))
}

export function chooseDefaultCover(rows: Array<{ src: string, kind: string, unavailable?: boolean }>) {
  const usable = rows.filter(row => !row.unavailable)
  const preferred = usable.find(row => row.kind === `space` || row.kind === `mmbiz`)
  if (preferred)
    return preferred.src
  const external = usable.filter(row => row.kind === `external`)
  if (external.length === 1)
    return external[0]?.src ?? ``
  return ``
}

export function inspectDraftImages(html: string) {
  const unique = [...new Set(imageSrcs(html))]
  const blocked = unique.filter(src => blockReason(src))
  const first = blocked[0] ?? ``
  const reason = first ? blockReason(first) : null
  return {
    imageCount: unique.length,
    blockedCount: blocked.length,
    blockedMessage: blocked.length && reason
      ? `有 ${blocked.length} 张图还没上传到图片空间：${clipSrc(first)}。${blockedNote(first, reason)}`
      : ``,
    svgWarning: /<svg\b/i.test(html) ? `图表（SVG）在公众号草稿里可能不显示` : ``,
    httpSrcs: unique.filter(src => /^https?:\/\//i.test(src)),
  }
}

export function dropBlockedImages(html: string, extraSrcs: readonly string[] = []) {
  const extra = new Set(extraSrcs)
  let dropped = 0
  const next = html.replace(/<img\s[^>]*src="([^"]*)"/gi, (tag, src: string) => {
    const decoded = decodeHtmlAttribute(src)
    if (!blockReason(decoded) && !extra.has(decoded))
      return tag
    dropped += 1
    return ``
  })
  return { html: next, dropped }
}

export function spaceMissingPreviewMessage(rows: Array<{ kind: string, label: string, unavailable?: boolean }>) {
  const parts: string[] = []
  rows.forEach((row, offset) => {
    if (row.unavailable && row.kind === `space`)
      parts.push(`第 ${offset + 1} 张图（${row.label}）在图片空间里已不存在：删掉它或重新上传后再推`)
  })
  return parts.join(`；`)
}

export function rowsBlockMessage(rows: Array<{ kind: string, src: string, note: string, label: string, unavailable?: boolean }>) {
  const blocked = rows.filter(row => row.kind === `blocked`)
  if (!blocked.length)
    return ``
  return `有 ${blocked.length} 张图还没上传到图片空间：${clipSrc(blocked[0]?.src ?? ``)}。${blocked[0]?.note ?? ``}`
}

export const PREVIEW_RETRY_NOTE = `预览打不开，服务器会再试；失败可跳过`

export function canStartPush(rows: Array<{ src: string, kind?: string }>, failedPreviewSrcs: Iterable<string> = []) {
  const failed = new Set(failedPreviewSrcs)
  return rows.every((row) => {
    if (failed.has(row.src) && !blockReason(row.src) && row.kind !== `blocked`)
      return true
    return !blockReason(row.src) && row.kind !== `blocked`
  })
}

export function coverCandidates<T extends { src: string, kind?: string, unavailable?: boolean }>(rows: readonly T[], failed: Iterable<string> = []) {
  const failedSet = new Set(failed)
  return rows.filter(row => row.kind !== `blocked` && !row.unavailable && !failedSet.has(row.src))
}

export function noteBodyPreviewFailure<T extends { src: string, note: string, unavailable?: boolean }, C>(rows: readonly T[], cover: C, src: string) {
  return {
    rows: rows.map(row => row.src === src ? { ...row, unavailable: true, note: PREVIEW_RETRY_NOTE } : row),
    cover,
  }
}

function imageSrcForms(src: string) {
  const decoded = src.replace(/&amp;/gi, `&`).replace(/&#38;/g, `&`)
  return new Set([src, decoded, decoded.replace(/&/g, `&amp;`)])
}

function srcMatches(found: string, targets: Set<string>) {
  const decoded = found.replace(/&amp;/gi, `&`).replace(/&#38;/g, `&`)
  return targets.has(found) || targets.has(decoded) || targets.has(decoded.replace(/&/g, `&amp;`))
}

export function removeImageFromMarkdown(markdown: string, src: string) {
  const targets = imageSrcForms(src)
  const withoutMarkdown = markdown.replace(/!\[[^\]]*\]\((<[^>\n]+>|[^)\n]+)\)/g, (whole, raw: string) => {
    const body = raw.startsWith(`<`) && raw.endsWith(`>`) ? raw.slice(1, -1) : raw
    const url = body.trim().split(/\s+/)[0] ?? ``
    return srcMatches(url, targets) ? `` : whole
  })
  return withoutMarkdown.replace(/<img\b[^>]*>/gi, (tag) => {
    const match = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const found = match?.[1] ?? match?.[2] ?? match?.[3] ?? ``
    return srcMatches(found, targets) ? `` : tag
  })
}

export function imageRemovalSnapshot(markdown: string, src: string) {
  return { before: markdown, after: removeImageFromMarkdown(markdown, src) }
}

export function removableImageCount(rows: Array<{ kind: string, unavailable?: boolean }>) {
  return rows.filter(row => row.kind === `blocked` || (row.unavailable && row.kind === `space`)).length
}

export function readPreviewHtml(fallback = ``) {
  if (typeof document === `undefined`)
    return fallback
  const html = document.getElementById(`output`)?.innerHTML ?? ``
  return html || fallback
}

export function planDraftHtml(capturedHtml: string, options: { dropBlocked?: boolean, dropSrcs?: string[] }) {
  if (options.dropBlocked) {
    const dropped = dropBlockedImages(capturedHtml, options.dropSrcs)
    const warning = dropped.dropped
      ? (options.dropSrcs?.length ? `已去掉 ${dropped.dropped} 张图` : `已去掉 ${dropped.dropped} 张没上传的图`)
      : ``
    return {
      html: dropped.html,
      warning,
      message: ``,
    }
  }
  const inspected = inspectDraftImages(capturedHtml)
  if (inspected.blockedCount)
    return { html: capturedHtml, warning: ``, message: inspected.blockedMessage }
  return { html: capturedHtml, warning: inspected.svgWarning, message: `` }
}

export function markUnavailable<T extends { src: string, unavailable?: boolean }>(rows: T[], src: string) {
  return rows.map(row => row.src === src ? { ...row, unavailable: true } : row)
}

export function nextCoverAfterFailure(_choices: Array<{ src: string }>, failedSrc: string, currentSrc: string) {
  if (currentSrc !== failedSrc)
    return { src: currentSrc, message: `` }
  return { src: ``, message: `这张图打不开，请换一张或上传本地图片` }
}

export function coverEmptyState(choices: Array<{ kind?: string, unavailable?: boolean }>, file: unknown) {
  if (file)
    return ``
  const usable = choices.filter(row => !row.unavailable && row.kind !== `blocked`)
  if (usable.length)
    return ``
  return `正文里没有能用的封面图，请上传一张本地图片（JPG/PNG）`
}

export function reconcileCoverSrc(prev: string, choices: Array<{ src: string, unavailable?: boolean }>) {
  if (choices.some(row => row.src === prev && !row.unavailable))
    return prev
  return ``
}

export function validateDraftFields(input: {
  title: string
  author: string
  digest: string
  appid: string
  secret: string
  consent: boolean
  hasCover: boolean
}) {
  if (!input.consent)
    return `请先阅读并同意推送说明`
  if (!/^wx[0-9a-f]{16}$/i.test(input.appid.trim()))
    return `AppID 格式不对`
  if (input.secret.length < 16 || input.secret.length > 64)
    return `AppSecret 长度需要在 16 到 64 之间`
  const title = input.title.trim()
  if (!title)
    return `请填写标题`
  if (codePointLength(title) > 32)
    return `标题超过 32 个字`
  if (codePointLength(input.author) > 16)
    return `作者超过 16 个字`
  if (codePointLength(input.digest) > 120)
    return `摘要超过 120 个字`
  if (!input.hasCover)
    return `请选择一张封面`
  return ``
}
