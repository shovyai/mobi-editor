import type { TextUnit } from './segment'
import { segmentContent } from './segment'

export type RewriteKind = `heading` | `paragraph` | `list` | `quote` | `whole`

export interface RewriteUnit {
  kind: RewriteKind
  /** 仅标题：# 的个数；其余为 0 */
  level: number
  from: number
  to: number
  /** 原文 Markdown */
  raw: string
}

const HEADING_MARK = /^ {0,3}(#{1,6})[ \t]/u

function toRewriteUnit(unit: TextUnit, offset: number): RewriteUnit | null {
  const base = { from: unit.from + offset, to: unit.to + offset, raw: unit.raw }
  if (unit.kind === `protected`)
    return unit.title ? { ...base, kind: `heading`, level: 1 } : null
  if (unit.kind === `heading`)
    return { ...base, kind: `heading`, level: unit.raw.match(HEADING_MARK)?.[1].length ?? 2 }
  return { ...base, kind: unit.kind, level: 0 }
}

/** AI 改写要发送的单元：标题（含一级标题）、段落、列表、引用。offset 是 text 在正文里的起点 */
export function collectRewriteUnits(text: string, offset = 0): RewriteUnit[] {
  return segmentContent(text).flatMap(unit => toRewriteUnit(unit, offset) ?? [])
}
