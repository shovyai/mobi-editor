export interface Sentence {
  text: string
  from: number
  to: number
}

export interface SentenceHunk {
  /** 最初原文里对应的句子（可能是连着的几句） */
  originalText: string
  /** AI 写的句子；位置相对于传入的新文本 */
  revisedText: string
  revisedFrom: number
  revisedTo: number
}

const SENTENCE_END = /[。！？!?；;…]/u
/** 句末标点后面紧跟的这些字符仍属于前一句：引号、括号、行内标记 */
const CLOSERS = /[”’」』）)》】"'*_~`]/u

/** 按句末标点和换行断句；每句去掉首尾空白，位置能切回原文 */
export function splitSentences(text: string): Sentence[] {
  const sentences: Sentence[] = []
  let start = 0
  const push = (end: number) => {
    let from = start
    let to = end
    while (from < to && /\s/u.test(text[from]))
      from += 1
    while (to > from && /\s/u.test(text[to - 1]))
      to -= 1
    if (to > from)
      sentences.push({ text: text.slice(from, to), from, to })
  }
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (char === `\n`) {
      push(index)
      index += 1
      start = index
      continue
    }
    const englishStop = char === `.` && (index + 1 >= text.length || /\s/u.test(text[index + 1]))
    if (SENTENCE_END.test(char) || englishStop) {
      let end = index + 1
      while (end < text.length && (SENTENCE_END.test(text[end]) || CLOSERS.test(text[end])))
        end += 1
      push(end)
      index = end
      start = end
      continue
    }
    index += 1
  }
  push(text.length)
  return sentences
}

interface Run {
  a0: number
  a1: number
  b0: number
  b1: number
}

/** 相同句子的配对（最长公共子序列），末尾加一个哨兵 */
function matchPairs(a: Sentence[], b: Sentence[]): Array<[number, number]> {
  const lcs = Array.from({ length: a.length + 1 }, () => Array.from<number>({ length: b.length + 1 }).fill(0))
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1)
      lcs[i][j] = a[i].text === b[j].text ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  }
  const pairs: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i].text === b[j].text) {
      pairs.push([i, j])
      i += 1
      j += 1
    }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i += 1
    }
    else {
      j += 1
    }
  }
  pairs.push([a.length, b.length])
  return pairs
}

/**
 * 只删或只加句子时，这一处在某一边是空的：并上前一个相同的句子（没有就并后一个），
 * 这样还原时总有原句可放，也总有字可以高亮。
 */
function widen(run: Run, aLength: number, bLength: number): Run {
  if (run.a0 < run.a1 && run.b0 < run.b1)
    return run
  if (run.a0 > 0 && run.b0 > 0)
    return { ...run, a0: run.a0 - 1, b0: run.b0 - 1 }
  if (run.a1 < aLength && run.b1 < bLength)
    return { ...run, a1: run.a1 + 1, b1: run.b1 + 1 }
  return run
}

/**
 * 前置条件：revised 至少含一句。新文本为空或全是空白时返回 []，调用方（改写结果检查）保证不会传入这种输入。
 * 用每处的 originalText 替换 [revisedFrom, revisedTo) 能还原最初原文，
 * 但句与句之间的空白、换行不保证逐字节一致，只保证去掉空白后的文字一致。
 */
export function diffSentences(original: string, revised: string): SentenceHunk[] {
  const a = splitSentences(original)
  const b = splitSentences(revised)
  const runs: Run[] = []
  let pa = 0
  let pb = 0
  for (const [ia, ib] of matchPairs(a, b)) {
    if (ia > pa || ib > pb)
      runs.push(widen({ a0: pa, a1: ia, b0: pb, b1: ib }, a.length, b.length))
    pa = ia + 1
    pb = ib + 1
  }
  // 扩展后首尾相接的合成一处
  const merged: Run[] = []
  for (const run of runs) {
    const last = merged[merged.length - 1]
    if (last && last.a1 >= run.a0 && last.b1 >= run.b0)
      merged[merged.length - 1] = { a0: last.a0, a1: Math.max(last.a1, run.a1), b0: last.b0, b1: Math.max(last.b1, run.b1) }
    else
      merged.push(run)
  }
  return merged.filter(run => run.b0 < run.b1).map(run => ({
    originalText: run.a0 < run.a1 ? original.slice(a[run.a0].from, a[run.a1 - 1].to) : ``,
    revisedText: revised.slice(b[run.b0].from, b[run.b1 - 1].to),
    revisedFrom: b[run.b0].from,
    revisedTo: b[run.b1 - 1].to,
  }))
}
