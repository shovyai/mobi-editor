/**
 * AI 改写对照区头部用的纯函数：按种类数行、拼「AI 改了 N 处」、在有改动的行之间上一处 / 下一处。
 * 不依赖编辑器，行只需要 id 和 kind。
 */

import { countChanges, planInlineMarks } from './char-diff'

export interface ReviewRow {
  id: string
  kind: `same` | `changed` | `added` | `removed`
}

export interface RowCounts {
  changed: number
  added: number
  removed: number
  same: number
  /** 有改动的行数（改写 + 新增 + 删除），不含未改动 */
  total: number
}

export function countRows(rows: readonly ReviewRow[]): RowCounts {
  const counts: RowCounts = { changed: 0, added: 0, removed: 0, same: 0, total: 0 }
  for (const row of rows) {
    counts[row.kind] += 1
    if (row.kind !== `same`)
      counts.total += 1
  }
  return counts
}

export function formatReviewStats(counts: RowCounts): { headline: string, detail: string } {
  if (!counts.total)
    return { headline: `AI 没有改动`, detail: `` }
  const parts = [
    counts.changed ? `改写 ${counts.changed}` : ``,
    counts.added ? `新增 ${counts.added}` : ``,
    counts.removed ? `删除 ${counts.removed}` : ``,
  ].filter(Boolean)
  return { headline: `AI 改了 ${counts.total} 处`, detail: parts.join(` · `) }
}

function changedIds(rows: readonly ReviewRow[]): string[] {
  return rows.filter(row => row.kind !== `same`).map(row => row.id)
}

/**
 * 从当前行往前 / 往后走一处。没选中（或选中的行已经不在了）时，下一处是第一处、上一处是最后一处；
 * 选中的是未改动行时，从它所在的位置找最近的改动行；走到头绕回另一头。没有任何改动行返回 null
 */
export function stepRow(rows: readonly ReviewRow[], currentId: string | null, direction: 1 | -1): string | null {
  const ids = changedIds(rows)
  if (!ids.length)
    return null
  const at = currentId === null ? -1 : rows.findIndex(row => row.id === currentId)
  if (at < 0)
    return direction === 1 ? ids[0] : ids[ids.length - 1]
  if (rows[at].kind !== `same`) {
    const index = ids.indexOf(rows[at].id)
    return ids[(index + direction + ids.length) % ids.length]
  }
  if (direction === 1) {
    for (let i = at + 1; i < rows.length; i++) {
      if (rows[i].kind !== `same`)
        return rows[i].id
    }
    return ids[0]
  }
  for (let i = at - 1; i >= 0; i--) {
    if (rows[i].kind !== `same`)
      return rows[i].id
  }
  return ids[ids.length - 1]
}

/** 当前行在改动序列里是第几处（从 1 数起），没选中或选中的是未改动行时是 0 */
export function reviewPosition(rows: readonly ReviewRow[], currentId: string | null): { index: number, total: number } {
  const ids = changedIds(rows)
  return { index: currentId === null ? 0 : ids.indexOf(currentId) + 1, total: ids.length }
}

/** 审阅卡里「这一处改了什么」的一句话：改了几处词句 / 整段改写 / 新增的段 / 删除的段 */
export function describeReviewChange(change: { kind: `changed` | `added` | `removed`, original: string, revised: string }): string {
  if (change.kind === `added`)
    return `新增的段`
  if (change.kind === `removed`)
    return `删除的段`
  const plan = planInlineMarks(change.original, change.revised)
  return plan.mode === `chars` ? `改了 ${countChanges(plan.pieces)} 处词句` : `整段改写`
}
