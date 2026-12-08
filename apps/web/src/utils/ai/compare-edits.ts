/**
 * 对照栏「还原这一段」的坐标计算：只算范围和文字，不碰编辑器，便于单测。
 */
import type { AlignRow } from './paragraph-align'

export interface RowEdit {
  from: number
  to: number
  insert: string
}

function leadingSpace(text: string): number {
  return text.length - text.trimStart().length
}

function trailingSpace(text: string): number {
  return text.length - text.trimEnd().length
}

export function restoreRowEdit(row: AlignRow, revisedText: string): RowEdit {
  if (row.kind === `same` || row.kind === `changed`)
    return { from: row.revisedFrom, to: row.revisedTo, insert: row.original }

  if (row.kind === `added`) {
    const after = revisedText.slice(row.revisedTo)
    // 后面还有内容：连同段间空行一起删，前后两段自然接上
    if (after.trim())
      return { from: row.revisedFrom, to: row.revisedTo + leadingSpace(after), insert: `` }
    // 这是最后一段：改为吃掉前面的空白，免得末尾留下空行
    const before = revisedText.slice(0, row.revisedFrom)
    return { from: row.revisedFrom - trailingSpace(before), to: row.revisedTo, insert: `` }
  }

  // removed：插入点是前一个改后段的终点，后面已有的空白本身就是段间空行
  const before = revisedText.slice(0, row.revisedFrom)
  const after = revisedText.slice(row.revisedFrom)
  const prefix = before.trim() ? `\n\n` : ``
  const gap = after.slice(0, leadingSpace(after))
  const needSuffix = after.trim() !== `` && !/\n[^\S\n]*\n/.test(gap)
  return {
    from: row.revisedFrom,
    to: row.revisedFrom,
    insert: `${prefix}${row.original}${needSuffix ? `\n\n` : ``}`,
  }
}

/**
 * 修订栏「对照」按钮这一次点击该做什么。
 * 对照栏在编辑区里：对照栏开着、编辑区却被折叠（纯预览模式）时，点击是「显示」而不是关闭，
 * 否则用户要点两次才看得到
 */
export function compareToggleAction(open: boolean, viewMode: `edit` | `split` | `preview`): `open` | `close` | `reveal` {
  if (!open)
    return `open`
  return viewMode === `preview` ? `reveal` : `close`
}
