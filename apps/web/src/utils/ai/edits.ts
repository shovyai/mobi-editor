export interface TextEdit {
  from: number
  to: number
  /** 写入时 doc.slice(from, to) 必须等于它，否则视为原文已被改动 */
  expected: string
  insert: string
  /** 零长度插入用：插入点前面紧挨着的原文，写入时必须还是它，否则视为过期 */
  before?: string
}

export interface EditPlan {
  applicable: TextEdit[]
  stale: TextEdit[]
}

/** 按位置排序，丢掉原文已变、越界、与前一处重叠的编辑 */
export function planEdits(doc: string, edits: TextEdit[]): EditPlan {
  const sorted = [...edits].sort((a, b) => a.from - b.from || a.to - b.to)
  const applicable: TextEdit[] = []
  const stale: TextEdit[] = []
  let cursor = 0
  for (const edit of sorted) {
    const valid = edit.from >= cursor
      && edit.to >= edit.from
      && edit.to <= doc.length
      && doc.slice(edit.from, edit.to) === edit.expected
      && (edit.before === undefined || (edit.from >= edit.before.length && doc.slice(edit.from - edit.before.length, edit.from) === edit.before))
    if (valid) {
      applicable.push(edit)
      cursor = edit.to
    }
    else {
      stale.push(edit)
    }
  }
  return { applicable, stale }
}

/** 纯函数版本，测试和预览用：从后往前替换，坐标不会错位 */
export function applyTextEdits(doc: string, edits: TextEdit[]) {
  let result = doc
  for (const edit of [...edits].sort((a, b) => b.from - a.from || b.to - a.to))
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to)
  return result
}

/**
 * 一批编辑落地后，其余编辑的位置要跟着正文长度的变化平移。
 * 只统计结束位置不晚于它起点的那些（落在同一位置的插入也算在它前面）。
 */
export function shiftEdit(edit: TextEdit, applied: TextEdit[]): TextEdit {
  const delta = applied
    .filter(item => item.to <= edit.from)
    .reduce((sum, item) => sum + item.insert.length - (item.to - item.from), 0)
  return delta === 0 ? edit : { ...edit, from: edit.from + delta, to: edit.to + delta }
}

/** 一批编辑（按位置排好、互不重叠）写入后，各自插入的内容在新正文里的位置 */
export function insertedRanges(applied: TextEdit[]): Array<{ from: number, to: number }> {
  let delta = 0
  return applied.map((edit) => {
    const from = edit.from + delta
    delta += edit.insert.length - (edit.to - edit.from)
    return { from, to: from + edit.insert.length }
  })
}
