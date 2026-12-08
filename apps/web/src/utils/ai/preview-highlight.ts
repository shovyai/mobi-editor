import { stripInline } from './segment'

export const AI_REVISION_HIGHLIGHT = `mobi-ai-revision`

const LINE_MARK = /^\s{0,3}(?:#{1,6}[ \t]+|[-+*][ \t]+|\d+[.)][ \t]+|>[ \t]?)/u

function stripLineMarks(line: string) {
  let current = line
  let previous = ``
  while (current !== previous) {
    previous = current
    current = current.replace(LINE_MARK, ``)
  }
  return current
}

/** AI 写的 Markdown 句子 → 预览里看得到的文字：去掉行首标记、行内标记和所有空白 */
export function previewNeedle(markdown: string): string {
  return stripInline(markdown.split(`\n`).map(stripLineMarks).join(``)).replace(/\s+/gu, ``)
}

/** 把根节点下的文字压成不含空白的一串，并记下每个字符所在的文本节点和偏移 */
function indexText(root: HTMLElement) {
  let compact = ``
  const points: Array<[Text, number]> = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (node.parentElement?.closest(`style, script`))
      continue
    for (let offset = 0; offset < node.data.length; offset += 1) {
      if (/\s/u.test(node.data[offset]))
        continue
      compact += node.data[offset]
      points.push([node, offset])
    }
  }
  return { compact, points }
}

export interface PreviewEntry {
  id: number
  range: Range
}

/** 每一处在预览里唯一出现时给出它的 Range；找不到或出现多次就跳过 */
export function locatePreviewRanges(root: HTMLElement, items: Array<{ id: number, text: string }>): PreviewEntry[] {
  const { compact, points } = indexText(root)
  const result: PreviewEntry[] = []
  for (const item of items) {
    const needle = previewNeedle(item.text)
    if (!needle)
      continue
    const at = compact.indexOf(needle)
    if (at < 0 || compact.includes(needle, at + 1))
      continue
    const [startNode, startOffset] = points[at]
    const [endNode, endOffset] = points[at + needle.length - 1]
    const range = document.createRange()
    range.setStart(startNode, startOffset)
    range.setEnd(endNode, endOffset + 1)
    result.push({ id: item.id, range })
  }
  return result
}

export function supportsHighlights() {
  return typeof CSS !== `undefined` && `highlights` in CSS && typeof Highlight === `function`
}

/** 登记或清除预览高亮。只登记 Range，不改动预览 DOM，复制出去的 HTML 不受影响 */
export function paintHighlights(ranges: Range[]) {
  if (!supportsHighlights())
    return false
  if (ranges.length)
    CSS.highlights.set(AI_REVISION_HIGHLIGHT, new Highlight(...ranges))
  else
    CSS.highlights.delete(AI_REVISION_HIGHLIGHT)
  return true
}

export function hitTest(entries: PreviewEntry[], x: number, y: number): { id: number, rect: DOMRect } | null {
  for (const entry of entries) {
    for (const rect of Array.from(entry.range.getClientRects())) {
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)
        return { id: entry.id, rect }
    }
  }
  return null
}
