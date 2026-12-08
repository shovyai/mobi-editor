import { parseBlockEntries } from '@/utils/blocks/registry'

export type UnitKind = `heading` | `paragraph` | `list` | `quote` | `protected`

export interface TextUnit {
  index: number
  kind: UnitKind
  from: number
  to: number
  /** 原文 Markdown（content.slice(from, to)） */
  raw: string
  /** 去掉行内标记后的纯文本；列表是各条用换行连起来；受保护单元为空串 */
  text: string
  /** 仅列表：各条的纯文本 */
  items?: string[]
  /** 仅受保护的一级标题：AI 改写会改它，AI 排版不碰 */
  title?: boolean
}

interface Line {
  text: string
  from: number
  to: number
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/u
const HEADING = /^ {0,3}(#{1,6})[ \t]+(\S.*)$/u
const LIST_ITEM = /^ ?(?:[-+*]|\d+[.)])[ \t]+(\S.*)$/u
const QUOTE_LINE = /^ {0,3}>[ \t]?(.*)$/u
const TABLE_ROW = /^\s*\|.*\|\s*$/u
const THEMATIC = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u
/** 图片、链接、行内 HTML、字符实体，以及墨笔扩展语法和反斜杠转义：进了板块字段会丢样式或变形，一律不碰 */
const RISKY_INLINE = /!\[|\]\(|<[a-z/!]|&[a-z#0-9]+;|==|\+\+|(?<!~)~(?!~)|\[\^|\]\{|\]\^\(|\$|\\|\[!|\[TOC\]/iu
const CONTAINER_LINE = /^\s*:::/u
const TABLE_DELIMITER = /^\s*(?:\|\s*)?:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)+(?:\s*\|)?\s*$/u
const INDENTED_CODE = /^(?: {4,}|\t)/u
const BLOCK_MARKER_INSIDE_QUOTE = /^\s*(?:#{1,6}\s|[-+*]\s|\d+[.)]\s|>)/u

/** 文本里有没有墨笔会特殊处理、进了板块字段就会变形的标记 */
export function hasRiskyMarkup(text: string) {
  return RISKY_INLINE.test(text) || text.split(`\n`).some(line => CONTAINER_LINE.test(line))
}

export function stripInline(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/gu, `$1`)
    .replace(/__(.+?)__/gu, `$1`)
    .replace(/~~(.+?)~~/gu, `$1`)
    .replace(/(?<![*\w])\*(?=\S)(.+?)(?<=\S)\*(?!\*)/gu, `$1`)
    .replace(/`([^`\n]+)`/gu, `$1`)
}

/** 去掉标题末尾的闭合 #（`## 小节 ##`）；`C#` 这种 # 前面不是空白的不动 */
function stripClosingHashes(text: string) {
  let end = text.length
  while (end > 0 && text[end - 1] === `#`)
    end -= 1
  if (end < text.length && end > 0 && /\s/u.test(text[end - 1]))
    return text.slice(0, end).trimEnd()
  return text
}

function splitLines(content: string): Line[] {
  const lines: Line[] = []
  let from = 0
  for (const rawLine of content.split(`\n`)) {
    const text = rawLine.endsWith(`\r`) ? rawLine.slice(0, -1) : rawLine
    lines.push({ text, from, to: from + text.length })
    from += rawLine.length + 1
  }
  return lines
}

function classify(index: number, content: string, chunk: Line[], blockRanges: Array<{ from: number, to: number }>): TextUnit {
  const from = chunk[0].from
  const to = chunk[chunk.length - 1].to
  const raw = content.slice(from, to)
  const base = { index, from, to, raw }
  const guarded: TextUnit = { ...base, kind: `protected`, text: `` }
  const texts = chunk.map(line => line.text)

  const overlapsBlock = blockRanges.some(range => from < range.to && to > range.from)
  if (overlapsBlock || hasRiskyMarkup(raw) || texts.some(text => FENCE.test(text) || TABLE_ROW.test(text) || TABLE_DELIMITER.test(text) || THEMATIC.test(text)))
    return guarded

  if (texts.length === 1) {
    const heading = texts[0].match(HEADING)
    if (heading) {
      // 一级标题是文章标题，稿子标题跟随它，不交给板块
      return heading[1].length === 1 ? { ...guarded, title: true } : { ...base, kind: `heading`, text: stripInline(stripClosingHashes(heading[2].trim())) }
    }
  }

  if (texts.every(text => QUOTE_LINE.test(text))) {
    const inner = texts.map(text => text.match(QUOTE_LINE)![1])
    if (inner.some(line => BLOCK_MARKER_INSIDE_QUOTE.test(line)))
      return guarded
    return { ...base, kind: `quote`, text: stripInline(inner.join(`\n`).trim()) }
  }

  if (texts.every(text => LIST_ITEM.test(text))) {
    const items = texts.map(text => stripInline(text.match(LIST_ITEM)![1].trim()))
    return { ...base, kind: `list`, text: items.join(`\n`), items }
  }

  if (texts.some(text => LIST_ITEM.test(text) || HEADING.test(text) || QUOTE_LINE.test(text) || INDENTED_CODE.test(text)))
    return guarded

  return { ...base, kind: `paragraph`, text: stripInline(texts.map(text => text.trim()).join(`\n`)) }
}

/** 把正文切成标题、段落、列表、引用四类可用单元，其余一律标为受保护 */
export function segmentContent(content: string): TextUnit[] {
  const blockRanges = parseBlockEntries(content).map(({ from, to }) => ({ from, to }))
  const insideBlock = (line: Line) => blockRanges.some(range => line.from >= range.from && line.from < range.to)
  const units: TextUnit[] = []
  let chunk: Line[] = []
  let fence: string | null = null

  const flush = () => {
    if (!chunk.length)
      return
    units.push(classify(units.length, content, chunk, blockRanges))
    chunk = []
  }

  for (const line of splitLines(content)) {
    if (fence) {
      chunk.push(line)
      const marker = line.text.match(FENCE)?.[1]
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null
        flush()
      }
      continue
    }
    const inside = insideBlock(line)
    const opening = inside ? undefined : line.text.match(FENCE)?.[1]
    if (opening) {
      flush()
      fence = opening
      chunk.push(line)
      continue
    }
    if (!inside && !line.text.trim()) {
      flush()
      continue
    }
    if (!inside && HEADING.test(line.text)) {
      flush()
      chunk.push(line)
      flush()
      continue
    }
    chunk.push(line)
  }
  flush()
  return units
}
