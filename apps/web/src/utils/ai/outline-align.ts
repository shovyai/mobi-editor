/**
 * AI 改写期间左侧目录的「原标题 / 改后标题」两列：把两篇文章的标题按顺序配对。
 * 复用 paragraph-align 的有序对齐（把每个标题当成一个段落）；
 * 只有一对一、把握够的才配成「改」，对不上的一律拆成一删一增，不硬配。
 */
import type { OutlineItem } from '@/utils/outline'
import { parseOutline } from '@/utils/outline'
import { alignParagraphs } from './paragraph-align'

export interface OutlinePair {
  key: string
  kind: `same` | `changed` | `added` | `removed`
  original: OutlineItem | null
  revised: OutlineItem | null
}

function headingLines(items: OutlineItem[]): string {
  return items.map(item => `${`#`.repeat(item.level)} ${item.title}`).join(`\n`)
}

/** 一行里有几个标题（每个标题占一行，行与行之间没有空行） */
function lineCount(text: string): number {
  return text ? text.split(`\n`).length : 0
}

export function alignOutlines(originalMarkdown: string, revisedMarkdown: string): OutlinePair[] {
  const original = parseOutline(originalMarkdown)
  const revised = parseOutline(revisedMarkdown)
  if (!original.length && !revised.length)
    return []

  const pairs: OutlinePair[] = []
  let oi = 0
  let ri = 0
  function push(kind: OutlinePair[`kind`], o: OutlineItem | null, r: OutlineItem | null) {
    pairs.push({ key: `o${pairs.length}`, kind, original: o, revised: r })
  }

  for (const row of alignParagraphs(headingLines(original), headingLines(revised))) {
    const n = lineCount(row.original)
    const m = lineCount(row.revised)
    const paired = n === 1 && m === 1 && (row.kind === `same` || (row.kind === `changed` && row.confidence !== `low`))
    if (paired) {
      push(row.kind, original[oi], revised[ri])
      oi += 1
      ri += 1
      continue
    }
    for (let k = 0; k < n; k++)
      push(`removed`, original[oi + k], null)
    for (let k = 0; k < m; k++)
      push(`added`, null, revised[ri + k])
    oi += n
    ri += m
  }
  return pairs
}

interface HeadingRow {
  id: string
  kind: `same` | `changed` | `added` | `removed`
  original: string
  revised: string
}

/** 目录里的一行对应对照栏的哪一行：新增、改写、没动的按改后标题找，删掉的按原标题找；找不到返回 null */
export function rowForHeading(rows: readonly HeadingRow[], pair: OutlinePair): string | null {
  const useOriginal = pair.kind === `removed`
  const title = (useOriginal ? pair.original : pair.revised)?.title
  if (!title)
    return null
  const found = rows.find(row => parseOutline(useOriginal ? row.original : row.revised).some(item => item.title === title))
  return found?.id ?? null
}
