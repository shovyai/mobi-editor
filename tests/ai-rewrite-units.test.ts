import { describe, expect, it } from 'vitest'
import { collectRewriteUnits } from '@/utils/ai/rewrite-units'
import { segmentContent } from '@/utils/ai/segment'

describe(`collectRewriteUnits`, () => {
  it(`一级标题、小标题、段落、列表、引用都发送，标题带级数；受保护内容不发送`, () => {
    const units = collectRewriteUnits(`# 文章标题\n\n第一段。\n\n## 小节\n\n![图](https://x.com/a.png)\n\n- 甲\n- 乙\n\n> 引文`)
    expect(units.map(unit => [unit.kind, unit.level, unit.raw])).toEqual([
      [`heading`, 1, `# 文章标题`],
      [`paragraph`, 0, `第一段。`],
      [`heading`, 2, `## 小节`],
      [`list`, 0, `- 甲\n- 乙`],
      [`quote`, 0, `> 引文`],
    ])
  })

  it(`位置加上偏移，切出来的原文和正文对得上`, () => {
    const doc = `前面的字\n\n## 小节\n\n正文。`
    const offset = doc.indexOf(`## 小节`)
    const units = collectRewriteUnits(doc.slice(offset), offset)
    for (const unit of units)
      expect(doc.slice(unit.from, unit.to)).toBe(unit.raw)
    expect(units[0]).toMatchObject({ kind: `heading`, level: 2, from: offset })
  })

  it(`含链接等风险标记的一级标题不发送`, () => {
    expect(collectRewriteUnits(`# 看[链接](https://x.com)`)).toEqual([])
  })

  it(`segmentContent 里一级标题仍是受保护单元，AI 排版不受影响`, () => {
    expect(segmentContent(`# 标题`)[0]).toMatchObject({ kind: `protected`, title: true, text: `` })
    expect(segmentContent(`# 看[链接](https://x.com)`)[0].title).toBeUndefined()
  })
})
