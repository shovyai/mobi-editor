import { segmentContent } from './segment'

/** 整篇重写时每块送给 AI 的遮罩文本字数上限 */
export const WHOLE_CHUNK_CHARS = 3500

export const DEFAULT_PREFIX = `KEEP`

const BLANK_RUN = /\n(?:[ \t\r]*\n){2,}/gu
const LEADING_BLANK_LINES = /^(?:[ \t\r]*\n)+/u
const TRAILING_WHITESPACE = /\s+$/u
const TRAILING_BLANK_LINES = /(?:\n[ \t\r]*)+$/u
const PARAGRAPH_BREAK = /\n(?:[ \t\r]*\n)+/u
const TITLE_LINE = /^ {0,3}#[ \t]/u
const KEEP_MENTION = /\[\[\s*KEEP/iu
/** 前缀只会是 KEEP 或 KEEP-x7 这一类；别的写法一律当默认前缀，免得拼进正则 */
const SAFE_PREFIX = /^[\w-]+$/u

function safePrefix(prefix: string) {
  return SAFE_PREFIX.test(prefix) ? prefix : DEFAULT_PREFIX
}

/** 按前缀生成匹配单个占位符的正则（带 g 标记，每次新建，避免共用 lastIndex） */
export function placeholderTokens(prefix = DEFAULT_PREFIX) {
  return new RegExp(`\\[\\[${safePrefix(prefix)}-\\d+\\]\\]`, `gu`)
}

/** 前缀的任何残缺写法也算：`[[ KEEP`、`[[keep` 等 */
export function placeholderMentions(prefix = DEFAULT_PREFIX) {
  return new RegExp(`\\[\\[\\s*${safePrefix(prefix)}`, `giu`)
}

export function placeholderOf(index: number, prefix = DEFAULT_PREFIX) {
  return `[[${safePrefix(prefix)}-${index}]]`
}

/** 这一行如果是单独成行的占位符，返回它的编号（从 1 起），否则返回 null；行首尾的空格、制表符和回车容忍 */
export function placeholderLineIndex(line: string, prefix = DEFAULT_PREFIX) {
  const matched = line.match(new RegExp(`^[ \\t]*\\[\\[${safePrefix(prefix)}-(\\d+)\\]\\][ \\t\\r]*$`, `u`))
  return matched ? Number(matched[1]) : null
}

/** 去掉开头的空白行和结尾的空白，首个非空行的缩进保留 */
export function trimEdges(text: string) {
  return text.replace(TRAILING_WHITESPACE, ``).replace(LEADING_BLANK_LINES, ``)
}

function countNewlines(text: string) {
  return text.split(`\n`).length - 1
}

/** 原文里已经有 `[[KEEP` 字样时换一个不会冲突的前缀（KEEP-x7、KEEP-x8……） */
function pickPrefix(source: string) {
  if (!KEEP_MENTION.test(source))
    return DEFAULT_PREFIX
  const lower = source.toLowerCase()
  for (let n = 7; ; n++) {
    const prefix = `${DEFAULT_PREFIX}-x${n}`
    if (!lower.includes(`[[${prefix}`.toLowerCase()))
      return prefix
  }
}

export interface MaskedArticle {
  masked: string
  /** blocks[n - 1] 是第 n 个占位符背后的原文 */
  blocks: string[]
  /** 范围内任何位置（包括被遮罩的受保护块里，比如带 ++、$、链接的一级标题）有没有一级标题行 */
  hasTitle: boolean
  /** 占位符前缀，默认 KEEP；原文里已有 `[[KEEP` 字样时换成 KEEP-x7 之类。还原和校验都要带上它 */
  prefix: string
}

/**
 * 把代码块、表格、图片、含链接或行内 HTML 的段落、板块、墨笔扩展语法整段换成 `[[KEEP-n]]`。
 * 一级标题（没有风险标记的）不遮罩。换行统一成 LF；开头的空白行和结尾的空白被去掉。
 */
export function maskArticle(text: string): MaskedArticle {
  const source = trimEdges(text.replace(/\r\n?/gu, `\n`))
  const prefix = pickPrefix(source)
  const blocks: string[] = []
  let masked = ``
  let cursor = 0
  let previousMasked = false
  let hasTitle = false

  for (const unit of segmentContent(source)) {
    const isMasked = unit.kind === `protected` && !unit.title
    // 带风险标记的一级标题会被当成普通受保护块遮住，但它仍然是用户的标题
    if (unit.kind === `protected` && TITLE_LINE.test(unit.raw))
      hasTitle = true
    let gap = source.slice(cursor, unit.from)
    // 占位符前后必须各有一个空行
    if (masked && (isMasked || previousMasked) && countNewlines(gap) < 2)
      gap = `\n\n`
    masked += gap
    if (isMasked) {
      blocks.push(unit.raw)
      masked += placeholderOf(blocks.length, prefix)
    }
    else {
      masked += unit.raw
    }
    cursor = unit.to
    previousMasked = isMasked
  }
  return { masked, blocks, hasTitle, prefix }
}

function tidyPiece(lines: string[]) {
  return lines
    .join(`\n`)
    .replace(BLANK_RUN, `\n\n`)
    .replace(LEADING_BLANK_LINES, ``)
    .replace(TRAILING_BLANK_LINES, ``)
}

/**
 * 把每个占位符行换回原文，前后保证一个空行；普通文字里三个以上连续换行压成两个（原文块里面的不动）。
 * 编号不存在的占位符、行内出现的占位符原样留着。开头的空白行和结尾的空白会被去掉。
 */
export function unmaskArticle(text: string, blocks: string[], prefix = DEFAULT_PREFIX): string {
  const pieces: string[] = []
  let buffer: string[] = []
  const flush = () => {
    const piece = tidyPiece(buffer)
    buffer = []
    if (piece)
      pieces.push(piece)
  }

  for (const line of text.split(`\n`)) {
    const index = placeholderLineIndex(line, prefix)
    const block = index === null ? undefined : blocks[index - 1]
    if (block === undefined) {
      buffer.push(line)
      continue
    }
    flush()
    pieces.push(block)
  }
  flush()
  return trimEdges(pieces.join(`\n\n`))
}

/** 按空行切成段落，贪心合并到每块不超过 maxChars；不拆段落，超长的单个段落独占一块 */
export function chunkMasked(masked: string, maxChars: number): string[] {
  const paragraphs = masked.split(PARAGRAPH_BREAK).filter(paragraph => paragraph.trim())
  const chunks: string[] = []
  let current = ``
  for (const paragraph of paragraphs) {
    if (!current) {
      current = paragraph
    }
    else if (current.length + 2 + paragraph.length <= maxChars) {
      current = `${current}\n\n${paragraph}`
    }
    else {
      chunks.push(current)
      current = paragraph
    }
  }
  if (current)
    chunks.push(current)
  return chunks
}
