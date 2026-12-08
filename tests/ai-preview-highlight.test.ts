import { afterEach, describe, expect, it, vi } from 'vitest'
import { AI_REVISION_HIGHLIGHT, hitTest, locatePreviewRanges, paintHighlights, previewNeedle, supportsHighlights } from '@/utils/ai/preview-highlight'
import { buildRevisionCard } from '@/utils/ai/revision-card'

function mountHtml(html: string) {
  const root = document.createElement(`div`)
  root.innerHTML = html
  document.body.append(root)
  return root
}

afterEach(() => {
  document.body.innerHTML = ``
  vi.unstubAllGlobals()
})

describe(`previewNeedle`, () => {
  it(`去掉行首标记、行内标记和空白`, () => {
    expect(previewNeedle(`## **新**标题`)).toBe(`新标题`)
    expect(previewNeedle(`- 甲好\n- 乙`)).toBe(`甲好乙`)
    expect(previewNeedle(`> 引文 一句。`)).toBe(`引文一句。`)
    expect(previewNeedle(`1. 第一条`)).toBe(`第一条`)
  })
})

describe(`locatePreviewRanges`, () => {
  it(`跨标签定位，range 的文字正好是这一处`, () => {
    const root = mountHtml(`<h2>新标题</h2><p>第一句。<strong>重点</strong>句。</p>`)
    const found = locatePreviewRanges(root, [{ id: 1, text: `第一句。**重点**句。` }, { id: 2, text: `## 新标题` }])
    expect(found.map(item => [item.id, item.range.toString()])).toEqual([[1, `第一句。重点句。`], [2, `新标题`]])
  })

  it(`出现多次或找不到的跳过`, () => {
    const root = mountHtml(`<p>重复。</p><p>重复。</p>`)
    expect(locatePreviewRanges(root, [{ id: 1, text: `重复。` }, { id: 2, text: `没有这句。` }])).toEqual([])
  })
})

describe(`paintHighlights`, () => {
  it(`浏览器不支持时返回 false`, () => {
    expect(supportsHighlights()).toBe(false)
    expect(paintHighlights([])).toBe(false)
  })

  it(`登记高亮不改动预览 DOM，复制出去的 HTML 和没开修订时一样`, () => {
    const registry = new Map<string, unknown>()
    vi.stubGlobal(`CSS`, { highlights: registry })
    vi.stubGlobal(`Highlight`, class {
      ranges: Range[]
      constructor(...ranges: Range[]) {
        this.ranges = ranges
      }
    })
    const root = mountHtml(`<p>第一句。<strong>重点</strong>句。</p>`)
    const before = root.innerHTML
    const found = locatePreviewRanges(root, [{ id: 1, text: `第一句。` }])
    expect(paintHighlights(found.map(item => item.range))).toBe(true)
    expect(registry.has(AI_REVISION_HIGHLIGHT)).toBe(true)
    expect(root.innerHTML).toBe(before)
    paintHighlights([])
    expect(registry.has(AI_REVISION_HIGHLIGHT)).toBe(false)
  })
})

describe(`hitTest`, () => {
  it(`按矩形判断鼠标落在哪一处`, () => {
    const fake = (rect: { left: number, right: number, top: number, bottom: number }) => ({ getClientRects: () => [rect] }) as unknown as Range
    const entries = [{ id: 1, range: fake({ left: 0, right: 10, top: 0, bottom: 10 }) }, { id: 2, range: fake({ left: 20, right: 30, top: 0, bottom: 10 }) }]
    expect(hitTest(entries, 25, 5)?.id).toBe(2)
    expect(hitTest(entries, 15, 5)).toBeNull()
  })
})

describe(`buildRevisionCard`, () => {
  it(`原句按纯文字显示，点「还原这一句」调回调`, () => {
    const onRevert = vi.fn()
    const card = buildRevisionCard({ original: `<b>原句</b>`, onRevert })
    expect(card.querySelector(`.ai-revision-card__text`)!.textContent).toBe(`<b>原句</b>`)
    expect(card.querySelector(`b`)).toBeNull()
    card.querySelector(`button`)!.click()
    expect(onRevert).toHaveBeenCalledOnce()
  })
})
