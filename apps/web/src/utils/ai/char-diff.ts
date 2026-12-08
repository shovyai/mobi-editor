/**
 * 对照栏和行内标注用的逐字 diff：纯函数，不依赖编辑器。
 * 按码点做最长公共子序列，再把「夹在两处改动之间、太短的相同片段」并进改动里，
 * 免得两句话碰巧都有的「的」「了」把一处改写切成一地碎片。
 */

export type DiffOp = `same` | `del` | `ins`

export interface DiffPiece {
  op: DiffOp
  text: string
}

/** 夹在两处改动之间的相同片段短于它（按码点）就并进改动 */
export const MIN_SAME_RUN = 3

/** 动态规划表的格数上限（原文码点数 × 改后码点数）。超过就只认相同的头尾，中间整段替换 */
const MAX_CELLS = 1_000_000

/**
 * 改动占比超过它，行内不再逐字标注，整段显示改后文字并给「看原文」。
 * 暂定值：只拿手写的改写样例量过（tests/ai-char-diff-samples.test.ts），没有用真实模型的结果验证
 */
export const INLINE_MARK_MAX_RATIO = 0.5

type Run = { kind: `same`, text: string } | { kind: `chg`, del: string, ins: string }

function lcsRuns(a: string[], b: string[]): Run[] {
  const n = a.length
  const m = b.length
  const width = m + 1
  const table = new Uint16Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }
  const runs: Run[] = []
  let same = ``
  let del = ``
  let ins = ``
  function flushChange() {
    if (del || ins)
      runs.push({ kind: `chg`, del, ins })
    del = ``
    ins = ``
  }
  function flushSame() {
    if (same)
      runs.push({ kind: `same`, text: same })
    same = ``
  }
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flushChange()
      same += a[i]
      i++
      j++
    }
    else if (j >= m || (i < n && table[(i + 1) * width + j] >= table[i * width + j + 1])) {
      flushSame()
      del += a[i]
      i++
    }
    else {
      flushSame()
      ins += b[j]
      j++
    }
  }
  flushChange()
  flushSame()
  return runs
}

/** 夹在两处改动之间且短于 MIN_SAME_RUN 的相同片段，连同前后两处改动合成一处 */
function absorbShortRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (let index = 0; index < runs.length; index++) {
    const run = runs[index]
    const prev = out[out.length - 1]
    const next = runs[index + 1]
    if (run.kind === `same` && prev?.kind === `chg` && next?.kind === `chg` && Array.from(run.text).length < MIN_SAME_RUN) {
      prev.del += run.text + next.del
      prev.ins += run.text + next.ins
      index++
      continue
    }
    if (run.kind === `chg` && prev?.kind === `chg`) {
      prev.del += run.del
      prev.ins += run.ins
      continue
    }
    out.push(run.kind === `chg` ? { ...run } : run)
  }
  return out
}

function commonPrefix(a: string[], b: string[]): number {
  let size = 0
  while (size < a.length && size < b.length && a[size] === b[size])
    size++
  return size
}

function commonSuffix(a: string[], b: string[], limit: number): number {
  let size = 0
  while (size < limit && a[a.length - 1 - size] === b[b.length - 1 - size])
    size++
  return size
}

export function diffChars(original: string, revised: string): DiffPiece[] {
  const a = Array.from(original)
  const b = Array.from(revised)
  const head = commonPrefix(a, b)
  const tail = commonSuffix(a, b, Math.min(a.length, b.length) - head)
  const midA = a.slice(head, a.length - tail)
  const midB = b.slice(head, b.length - tail)

  const runs: Run[] = []
  if (head)
    runs.push({ kind: `same`, text: a.slice(0, head).join(``) })
  if (midA.length && midB.length && midA.length * midB.length <= MAX_CELLS)
    runs.push(...lcsRuns(midA, midB))
  else if (midA.length || midB.length)
    runs.push({ kind: `chg`, del: midA.join(``), ins: midB.join(``) })
  if (tail)
    runs.push({ kind: `same`, text: a.slice(a.length - tail).join(``) })

  // 头和尾也参与合并：LCS 里同样可能出现首尾紧挨着改动的短相同段，但首尾本身不会被吞掉
  const pieces: DiffPiece[] = []
  for (const run of absorbShortRuns(mergeSame(runs))) {
    if (run.kind === `same`) {
      pieces.push({ op: `same`, text: run.text })
      continue
    }
    if (run.del)
      pieces.push({ op: `del`, text: run.del })
    if (run.ins)
      pieces.push({ op: `ins`, text: run.ins })
  }
  return pieces
}

/** 公共头和 LCS 的第一段都是「相同」时合成一段 */
function mergeSame(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const run of runs) {
    const prev = out[out.length - 1]
    if (run.kind === `same` && prev?.kind === `same`)
      prev.text += run.text
    else
      out.push(run.kind === `same` ? { ...run } : run)
  }
  return out
}

/** 改动占比：（删掉的字 + 新增的字）/（原文字数 + 改后字数），0 表示没改，1 表示一个字都没留 */
export function changeRatio(pieces: DiffPiece[]): number {
  let changed = 0
  let total = 0
  for (const piece of pieces) {
    const size = Array.from(piece.text).length
    if (piece.op === `same`) {
      total += size * 2
    }
    else {
      changed += size
      total += size
    }
  }
  return total === 0 ? 0 : changed / total
}

export interface InlineMarkPlan {
  /** chars：逐字标注；whole：整段显示改后文字，另给「看原文」 */
  mode: `chars` | `whole`
  ratio: number
  pieces: DiffPiece[]
}

export function planInlineMarks(original: string, revised: string, maxRatio = INLINE_MARK_MAX_RATIO): InlineMarkPlan {
  const pieces = diffChars(original, revised)
  const ratio = changeRatio(pieces)
  // 新增或删除的整段本来就没有「改前改后」可对照
  const whole = !original || !revised || ratio > maxRatio
  return { mode: whole ? `whole` : `chars`, ratio, pieces }
}

export interface SidePiece {
  text: string
  /** 这一段是被删掉的字（原文一侧）或新增的字（改后一侧） */
  mark: boolean
}

/** 并排对照一侧要显示的片段：原文一侧不含新增的字，改后一侧不含删掉的字；相同的字原样保留，改动的字带标记 */
export function sidePieces(pieces: DiffPiece[], side: `original` | `revised`): SidePiece[] {
  const skip: DiffOp = side === `original` ? `ins` : `del`
  return pieces.filter(piece => piece.op !== skip).map(piece => ({ text: piece.text, mark: piece.op !== `same` }))
}

/** 改动处数：先删后加连着的算一处 */
export function countChanges(pieces: DiffPiece[]): number {
  let changes = 0
  let previous: DiffOp | null = null
  for (const piece of pieces) {
    if (piece.op !== `same` && (previous === null || previous === `same`))
      changes += 1
    previous = piece.op
  }
  return changes
}
