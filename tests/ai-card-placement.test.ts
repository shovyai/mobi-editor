import type { CardPlacementInput } from '@/utils/ai/card-placement'
import { describe, expect, it } from 'vitest'
import { placeRevisionCard } from '@/utils/ai/card-placement'

// 桌面双屏：预览区在右半边，右边的空白不够放卡片，左边（编辑区右侧）够
const base: CardPlacementInput = {
  anchorTop: 300,
  anchorBottom: 322,
  anchorLeft: 900,
  stageLeft: 600,
  stageRight: 1000,
  cardWidth: 320,
  cardHeight: 120,
  viewportWidth: 1100,
  viewportHeight: 800,
}

describe(`placeRevisionCard`, () => {
  it(`右边放得下：贴在预览区右边缘之外，顶部和第一行对齐`, () => {
    const result = placeRevisionCard({ ...base, stageRight: 600, stageLeft: 100, viewportWidth: 1100 })
    expect(result).toEqual({ left: 608, top: 300, side: `right` })
  })

  it(`右边刚好放得下（视口宽度 - 预览右边缘 = 卡片宽度 + 16）`, () => {
    const result = placeRevisionCard({ ...base, stageRight: 764, viewportWidth: 1100 })
    expect(result.side).toBe(`right`)
    const tooTight = placeRevisionCard({ ...base, stageRight: 765, viewportWidth: 1100 })
    expect(tooTight.side).toBe(`left`)
  })

  it(`右边放不下、左边放得下：卡片右边缘 = 预览区左边缘 - 8`, () => {
    const result = placeRevisionCard(base)
    expect(result).toEqual({ left: 600 - 8 - 320, top: 300, side: `left` })
    expect(result.left + base.cardWidth).toBe(base.stageLeft - 8)
  })

  it(`左边刚好放得下（预览左边缘 = 卡片宽度 + 16）`, () => {
    expect(placeRevisionCard({ ...base, stageLeft: 336 }).side).toBe(`left`)
    expect(placeRevisionCard({ ...base, stageLeft: 335 }).side).not.toBe(`left`)
  })

  it(`两边都放不下：退回句子上方，顶部取句子顶部（样式负责抬到上方）`, () => {
    const result = placeRevisionCard({ ...base, stageLeft: 0, stageRight: 1100, viewportWidth: 1100, anchorLeft: 200 })
    expect(result).toEqual({ left: 200, top: 300, side: `above` })
  })

  it(`退回上方时左边夹进视口：右侧不溢出，视口过窄时下限优先`, () => {
    const narrow = { ...base, stageLeft: 0, stageRight: 375, viewportWidth: 375, anchorLeft: 300 }
    expect(placeRevisionCard(narrow).left).toBe(375 - 320 - 8)
    expect(placeRevisionCard({ ...narrow, anchorLeft: -20 }).left).toBe(8)
    expect(placeRevisionCard({ ...narrow, viewportWidth: 300, stageRight: 300, anchorLeft: 100 }).left).toBe(8)
  })

  it(`离顶部太近、上方放不下：退回句子下方`, () => {
    const result = placeRevisionCard({ ...base, stageLeft: 0, stageRight: 1100, anchorTop: 100, anchorBottom: 122 })
    expect(result.side).toBe(`below`)
    expect(result.top).toBe(122 + 6)
    // 上方刚好放得下：anchorTop = 卡片高度 + 6 + 8
    expect(placeRevisionCard({ ...base, stageLeft: 0, stageRight: 1100, anchorTop: 134 }).side).toBe(`above`)
    expect(placeRevisionCard({ ...base, stageLeft: 0, stageRight: 1100, anchorTop: 133 }).side).toBe(`below`)
  })

  it(`底边超出视口：左右两种都上提到底边留 8`, () => {
    const left = placeRevisionCard({ ...base, anchorTop: 760 })
    expect(left.side).toBe(`left`)
    expect(left.top).toBe(800 - 8 - 120)
    const right = placeRevisionCard({ ...base, stageLeft: 100, stageRight: 600, anchorTop: 790 })
    expect(right.side).toBe(`right`)
    expect(right.top).toBe(800 - 8 - 120)
  })

  it(`顶部下限：句子在视口上方或贴顶时，左右两种顶部不小于 8`, () => {
    expect(placeRevisionCard({ ...base, anchorTop: -40 }).top).toBe(8)
    expect(placeRevisionCard({ ...base, anchorTop: 3 }).top).toBe(8)
    expect(placeRevisionCard({ ...base, stageLeft: 100, stageRight: 600, anchorTop: 0 }).top).toBe(8)
  })

  it(`视口比卡片还矮：顶部下限优先于底边`, () => {
    expect(placeRevisionCard({ ...base, anchorTop: 50, viewportHeight: 100 }).top).toBe(8)
  })
})
