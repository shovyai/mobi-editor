import type { RewriteUnit } from '@/utils/ai/rewrite-units'
import { hasRiskyMarkup, segmentContent } from '@/utils/ai/segment'
import { extractJson } from './json'

/** 取出数组；模型把数组包进对象里（只有一个数组值）时也认 */
function pickArray(value: unknown): unknown[] | null {
  if (Array.isArray(value))
    return value
  if (value && typeof value === `object`) {
    const arrays = Object.values(value as Record<string, unknown>).filter(Array.isArray)
    if (arrays.length === 1)
      return arrays[0] as unknown[]
  }
  return null
}

export function parseRewriteResult(raw: string, expected: number): string[] | null {
  const items = pickArray(extractJson(raw))
  if (!items || items.length !== expected)
    return null
  if (!items.every(item => typeof item === `string` && item.trim().length > 0))
    return null
  return items as string[]
}

const BLOCK_START = /^\s{0,3}(?:#{1,6}\s|[>|<]|[-+*]\s|\d+[.)]\s|`{3,}|~{3,})/u
const BLANK_LINE = /\n\s*\n/u
const LIST_PARTS = /^([ \t]*)([-+*]|\d+[.)])[ \t]+(?:(\[[ x]\])[ \t]+)?(\S.*)?$/iu
const QUOTE_PARTS = /^ {0,3}((?:>[ \t]?)+)([^>].*)?$/u
const HEADING_LINE = /^ {0,3}(#{1,6})[ \t]+(\S.*)$/u
const CLOSING_HASHES = /(?:^|[ \t]+)#+[ \t]*$/u

/** 去掉首尾的空行和末尾空白，但保留第一行的缩进（列表和引用的缩进是结构的一部分） */
function trimBlankEdges(text: string) {
  return text.replace(/^(?:[ \t]*\n)+/u, ``).trimEnd()
}

function sameListShape(originalLines: string[], lines: string[]) {
  return lines.length === originalLines.length && lines.every((line, i) => {
    const now = line.match(LIST_PARTS)
    const before = originalLines[i].match(LIST_PARTS)
    if (!now || !before)
      return false
    const [, indent, marker, box, body] = now
    return indent === before[1]
      && /^\d/u.test(marker) === /^\d/u.test(before[2])
      && (box ?? ``) === (before[3] ?? ``)
      && !!body?.trim()
      && !BLOCK_START.test(body)
  })
}

function sameQuoteShape(originalLines: string[], lines: string[]) {
  const depth = (prefix: string) => prefix.split(`>`).length - 1
  return lines.length === originalLines.length && lines.every((line, i) => {
    const now = line.match(QUOTE_PARTS)
    const before = originalLines[i].match(QUOTE_PARTS)
    return !!now && !!before && depth(now[1]) === depth(before[1]) && !BLOCK_START.test(now[2] ?? ``)
  })
}

/**
 * 段落、列表、引用的改写能不能用：没变化、丢了列表或引用的行首标记、行数变了，都返回 null。
 * 通过后还要重新分段，必须恰好切成一个同类型单元，不然说明模型塞进了别的块级结构
 */
export function acceptPolished(kind: `paragraph` | `list` | `quote`, original: string, polished: string): string | null {
  const next = kind === `paragraph` ? polished.trim() : trimBlankEdges(polished)
  if (!next || next.trim() === original.trim())
    return null
  const lines = next.split(`\n`)
  // 原文里含这类标记的单元不会被发送，所以输出里出现就是模型新加的
  if (hasRiskyMarkup(next) || BLANK_LINE.test(next))
    return null
  const originalLines = trimBlankEdges(original).split(`\n`)
  if (kind === `list` && !sameListShape(originalLines, lines))
    return null
  if (kind === `quote` && !sameQuoteShape(originalLines, lines))
    return null
  if (kind === `paragraph` && BLOCK_START.test(lines[0]))
    return null
  const units = segmentContent(next)
  return units.length === 1 && units[0].kind === kind ? next : null
}

export type RewriteVerdict = { kind: `changed`, text: string } | { kind: `unchanged` } | { kind: `rejected` }

/** 标题正文去掉末尾闭合的 #（`小节 ##` 变 `小节`，`C#` 不动） */
function headingBody(text: string) {
  return text.trim().replace(CLOSING_HASHES, ``).trim()
}

function headingVerdict(unit: RewriteUnit, next: string): RewriteVerdict {
  if (next.includes(`\n`) || hasRiskyMarkup(next))
    return { kind: `rejected` }
  const heading = next.match(HEADING_LINE)
  let body: string
  if (heading) {
    if (heading[1].length !== unit.level)
      return { kind: `rejected` }
    body = headingBody(heading[2])
  }
  else {
    // 模型漏了 #：只要不是别的块级标记，也不是 `##新小节` 这种残缺写法，就补回原来的级数
    if (next.startsWith(`#`) || BLOCK_START.test(next))
      return { kind: `rejected` }
    body = headingBody(next)
  }
  if (!body)
    return { kind: `rejected` }
  const text = `${`#`.repeat(unit.level)} ${body}`
  const before = unit.raw.trim().match(HEADING_LINE)
  const original = before ? `${`#`.repeat(unit.level)} ${headingBody(before[2])}` : unit.raw.trim()
  return text === original ? { kind: `unchanged` } : { kind: `changed`, text }
}

/** 判断一个单元的改写结果：改了且合格、没改、不合格 */
export function acceptRewritten(unit: RewriteUnit, output: string): RewriteVerdict {
  const raw = unit.raw.replace(/\r\n/gu, `\n`)
  const body = output.replace(/\r\n/gu, `\n`)
  const next = body.trim()
  if (!next)
    return { kind: `rejected` }
  if (next === raw.trim())
    return { kind: `unchanged` }
  // 整篇重写的单元不走这里（它的结果在请求层校验过），进来了也不收
  if (unit.kind === `whole`)
    return { kind: `rejected` }
  if (unit.kind === `heading`)
    return headingVerdict({ ...unit, raw }, next)
  // 列表和引用要看第一行的缩进，所以交给 acceptPolished 的是没裁掉前导空白的输出
  const text = acceptPolished(unit.kind, raw, body)
  return text ? { kind: `changed`, text } : { kind: `rejected` }
}
