import { describe, expect, it } from 'vitest'
import { PANEL_WIDTH_LIMITS, rememberPanelWidth, resizeByDelta, sanitizePanelWidths, withSavedTarget } from '@/utils/panel-widths'
import {
  DUAL_PHONE_PX,
  dualPhonePx,
  layoutRailPercents,
  layoutRailSpecs,
  outlinePanelPx,
  railPercentSizes,
  STYLE_RAIL_PX,
  writePreviewPx,
} from '@/utils/workspace-layout'

function pxOf(percent: number, container: number) {
  return (percent / 100) * container
}

describe(`记住用户拉过的板块宽度`, () => {
  it(`读出来的数据只留下合理的像素宽度，坏数据当没存过`, () => {
    expect(sanitizePanelWidths(null)).toEqual({})
    expect(sanitizePanelWidths(`abc`)).toEqual({})
    expect(sanitizePanelWidths({ library: 420, style: `300`, post: Number.NaN, folder: -5, preview: 99999, extra: 10 })).toEqual({ library: 420 })
  })

  it(`保存时取整，并且丢掉无效的值`, () => {
    expect(rememberPanelWidth({}, `library`, 412.6)).toEqual({ library: 413 })
    expect(rememberPanelWidth({ library: 400 }, `style`, 300)).toEqual({ library: 400, style: 300 })
    const before = { library: 400 }
    expect(rememberPanelWidth(before, `library`, Number.NaN)).toBe(before)
    expect(rememberPanelWidth(before, `library`, 0)).toBe(before)
    expect(before).toEqual({ library: 400 })
  })

  it(`每种板块都有合理的上下限`, () => {
    for (const limit of Object.values(PANEL_WIDTH_LIMITS)) {
      expect(limit.min).toBeGreaterThan(0)
      expect(limit.max).toBeGreaterThan(limit.min)
    }
  })

  it(`存过的宽度当作目标宽度，仍夹在这个窗口下允许的范围里`, () => {
    expect(withSavedTarget(STYLE_RAIL_PX, undefined)).toBe(STYLE_RAIL_PX)
    expect(withSavedTarget(STYLE_RAIL_PX, 400).target).toBe(400)
    expect(withSavedTarget(STYLE_RAIL_PX, 100).target).toBe(STYLE_RAIL_PX.min)
    expect(withSavedTarget(STYLE_RAIL_PX, 900).target).toBe(STYLE_RAIL_PX.max)
  })

  it(`排版页左右栏：存过宽度就用存过的，没存过照公式`, () => {
    const formula = layoutRailPercents(1536)
    expect(layoutRailPercents(1536, {})).toEqual(formula)
    const saved = layoutRailPercents(1536, { library: 480, style: 320 })
    const outerFree = 1536 - 32 - 16
    expect(pxOf(saved.left.default, outerFree)).toBeCloseTo(480, 0)
    const innerFree = outerFree - pxOf(saved.left.default, outerFree) - 16
    expect(pxOf(saved.right.default, innerFree)).toBeCloseTo(320, 0)
    expect(saved.left.default).toBeGreaterThan(formula.left.default)
  })

  it(`换到小窗口时，存过的宽度夹到该窗口的范围内，而不是原样撑出去`, () => {
    const { left } = layoutRailSpecs(1280)
    const percents = layoutRailPercents(1280, { library: 5000 })
    const outerFree = 1280 - 32 - 16
    expect(pxOf(percents.left.default, outerFree)).toBeLessThanOrEqual(left.max + 1)
  })

  it(`写页预览宽度：没存过用默认 440，存过按存的，不会窄到不能看或宽过一半`, () => {
    expect(writePreviewPx(undefined)).toBe(440)
    expect(writePreviewPx(520)).toBe(520)
    expect(writePreviewPx(50)).toBe(PANEL_WIDTH_LIMITS.preview.min)
    expect(writePreviewPx(5000)).toBe(PANEL_WIDTH_LIMITS.preview.max)
  })

  it(`railPercentSizes 仍然保持 min <= default <= max`, () => {
    const sizes = railPercentSizes(withSavedTarget(STYLE_RAIL_PX, 440), 1280)
    expect(sizes.min).toBeLessThanOrEqual(sizes.default)
    expect(sizes.default).toBeLessThanOrEqual(sizes.max)
  })
})

describe(`拖手柄时的宽度换算`, () => {
  it(`按拖动的距离加减，夹在上下限之间`, () => {
    expect(resizeByDelta(248, 30, 200, 420)).toBe(278)
    expect(resizeByDelta(248, -100, 200, 420)).toBe(200)
    expect(resizeByDelta(248, 500, 200, 420)).toBe(420)
  })

  it(`结果取整，不会出现小数像素`, () => {
    expect(resizeByDelta(248, 10.6, 200, 420)).toBe(259)
  })

  it(`距离不是数字时保持原宽度`, () => {
    expect(resizeByDelta(248, Number.NaN, 200, 420)).toBe(248)
  })
})

describe(`写页目录宽度`, () => {
  it(`没拖过是 232；拖过的用拖过的，夹在 160–420 之间`, () => {
    expect(outlinePanelPx(1200, undefined)).toBe(232)
    expect(outlinePanelPx(1200, 300)).toBe(300)
    expect(outlinePanelPx(1200, 100)).toBe(160)
    expect(outlinePanelPx(1600, 900)).toBe(420)
  })

  it(`编辑栏变窄时目录让出来，正文卡片至少留 640 + 16 的间隙`, () => {
    expect(outlinePanelPx(900, 400)).toBe(900 - 16 - 640)
    expect(outlinePanelPx(700, 400)).toBe(160)
  })

  it(`aI 并排对照时目录固定加宽，不跟着拖的宽度走`, () => {
    expect(outlinePanelPx(1400, 300, true)).toBe(380)
  })

  it(`还没量到宽度时不按编辑栏宽度压缩`, () => {
    expect(outlinePanelPx(0, 300)).toBe(300)
  })
})

describe(`排版页双屏：手机那一块的宽度`, () => {
  it(`默认 392；拖过的夹在 340–480 之间`, () => {
    expect(dualPhonePx(undefined)).toBe(DUAL_PHONE_PX)
    expect(dualPhonePx(420)).toBe(420)
    expect(dualPhonePx(100)).toBe(340)
    expect(dualPhonePx(900)).toBe(480)
  })
})
