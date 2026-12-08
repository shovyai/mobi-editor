/**
 * 行内对照（整篇重写会话里切到「行内」）的标注计划：纯函数，不碰编辑器。
 * 把对照行换算成文档里的区间：改了几个字的行给出新增的字（区间）和删掉的字（插入点 + 文字），
 * 重写的行（改动超过一半、或对应不确定）整段标记，新增的行整段标成新增，删除的行在原位给出被删的文字。
 */
import { countChanges, planInlineMarks } from './char-diff'

/** 对照行里行内标注要用的字段（CompareRow 的子集） */
export interface InlineRow {
  id: string
  kind: `same` | `changed` | `added` | `removed`
  original: string
  revised: string
  confidence: `exact` | `high` | `low`
  accepted: boolean
  /** 行所在整篇段的文档起点；行的范围加上它才是文档里的位置 */
  segmentFrom: number
  revisedFrom: number
  revisedTo: number
}

export interface InlinePlan {
  id: string
  kind: `changed` | `added` | `removed`
  /** chars：逐字标注；whole：整段改写；added：新增的段；removed：删掉的段 */
  mode: `chars` | `whole` | `added` | `removed`
  /** 改后文字在文档里的区间；removed 时 from === to，是被删段的插入点 */
  from: number
  to: number
  /** 新增的字（文档区间），只有 chars 有 */
  ins: Array<{ from: number, to: number }>
  /** 删掉的字：插入点和文字，只有 chars 有 */
  dels: Array<{ pos: number, text: string }>
  /** 这一行最初的原文：「看原文」和删除行显示它 */
  original: string
  /** 改动处数（先删后加连着的算一处），只有 chars 有意义 */
  changes: number
}

export function buildInlinePlans(rows: readonly InlineRow[], doc: string): InlinePlan[] {
  const plans: InlinePlan[] = []
  for (const row of rows) {
    if (row.kind === `same` || row.accepted)
      continue
    const from = row.segmentFrom + row.revisedFrom
    const to = row.segmentFrom + row.revisedTo
    if (row.kind === `removed`) {
      if (from > doc.length)
        continue
      plans.push({ id: row.id, kind: `removed`, mode: `removed`, from, to: from, ins: [], dels: [], original: row.original, changes: 0 })
      continue
    }
    // 文档里这一段已经不是行记着的改后文字（手改过）：位置不可信，不标
    if (to > doc.length || doc.slice(from, to) !== row.revised)
      continue
    if (row.kind === `added`) {
      plans.push({ id: row.id, kind: `added`, mode: `added`, from, to, ins: [], dels: [], original: ``, changes: 0 })
      continue
    }
    const plan = row.confidence === `low` ? null : planInlineMarks(row.original, row.revised)
    if (!plan || plan.mode === `whole`) {
      plans.push({ id: row.id, kind: `changed`, mode: `whole`, from, to, ins: [], dels: [], original: row.original, changes: 0 })
      continue
    }
    const ins: InlinePlan[`ins`] = []
    const dels: InlinePlan[`dels`] = []
    let cursor = from
    for (const piece of plan.pieces) {
      if (piece.op === `del`) {
        dels.push({ pos: cursor, text: piece.text })
        continue
      }
      if (piece.op === `ins`)
        ins.push({ from: cursor, to: cursor + piece.text.length })
      cursor += piece.text.length
    }
    const changes = countChanges(plan.pieces)
    plans.push({ id: row.id, kind: `changed`, mode: `chars`, from, to, ins, dels, original: row.original, changes })
  }
  return plans.sort((a, b) => a.from - b.from)
}
