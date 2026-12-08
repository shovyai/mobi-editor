import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { layoutRailSpecs, styleMoreDefaultOpen, TIER_MIN_WIDTH, viewportTier } from '@/utils/workspace-layout'

describe(`窗口宽度分档`, () => {
  it(`六档边界：手机沿用现有的 768，窄桌面 769–1279，笔记本 1280–1439，主设计 1440–1919，宽屏 1920–2559，超宽 2560 起`, () => {
    const at = (width: number) => viewportTier(width)
    expect([375, 767, 768].map(at)).toEqual([`mobile`, `mobile`, `mobile`])
    expect([769, 1024, 1279].map(at)).toEqual([`narrow`, `narrow`, `narrow`])
    expect([1280, 1366, 1439].map(at)).toEqual([`laptop`, `laptop`, `laptop`])
    expect([1440, 1536, 1919].map(at)).toEqual([`main`, `main`, `main`])
    expect([1920, 2400, 2559].map(at)).toEqual([`wide`, `wide`, `wide`])
    expect([2560, 3840].map(at)).toEqual([`ultra`, `ultra`])
  })

  it(`还没量到宽度时按主设计档处理`, () => {
    expect(viewportTier(0)).toBe(`main`)
    expect(viewportTier(Number.NaN)).toBe(`main`)
  })

  it(`tIER_MIN_WIDTH 给出每档的起点，CSS 媒体查询用同一组数`, () => {
    expect(TIER_MIN_WIDTH).toEqual({ narrow: 769, laptop: 1280, main: 1440, wide: 1920, ultra: 2560 })
  })
})

describe(`排版页左右栏宽度：左右同宽，预览才在窗口正中`, () => {
  it(`1536：左右栏都是 24%`, () => {
    const { left, right } = layoutRailSpecs(1536)
    expect(left.target).toBeCloseTo(1536 * 0.24, 0)
    expect(right.target).toBe(left.target)
  })

  it(`1280：窗口窄到按比例算会低于下限时，两栏都取下限 300`, () => {
    const { left, right } = layoutRailSpecs(1280)
    expect(left.target).toBeCloseTo(1280 * 0.24, 0)
    expect(left.target).toBeGreaterThanOrEqual(300)
    expect(right.target).toBe(left.target)
  })

  it(`1920 宽屏档：两栏 20%，封顶 400，宽度让给双屏里的电脑窗口`, () => {
    const { left, right } = layoutRailSpecs(1920)
    expect(left.target).toBeCloseTo(1920 * 0.2, 0)
    expect(right.target).toBe(left.target)
    expect(layoutRailSpecs(2400).left.target).toBe(400)
  })

  it(`2560 超宽档：两栏 20%，封顶 520，可拖到 720`, () => {
    const { left, right } = layoutRailSpecs(2560)
    expect(left.target).toBeCloseTo(2560 * 0.2, 0)
    expect(right.target).toBe(left.target)
    expect(left.max).toBe(720)
    expect(layoutRailSpecs(3840).left.target).toBe(520)
  })

  it(`每档都满足 min <= target <= max，而且左右栏的目标宽度相等`, () => {
    for (const width of [769, 1024, 1280, 1366, 1440, 1536, 1680, 1920, 2400, 2560, 3840]) {
      const { left, right } = layoutRailSpecs(width)
      for (const spec of [left, right]) {
        expect(spec.min).toBeLessThanOrEqual(spec.target)
        expect(spec.target).toBeLessThanOrEqual(spec.max)
      }
      expect(right.target).toBe(left.target)
      expect(left.min).toBeGreaterThanOrEqual(280)
    }
  })
})

describe(`2560 档整体放大 10%`, () => {
  const css = readFileSync(resolve(process.cwd(), `apps/web/src/assets/tokens.css`), `utf8`)

  it(`根字号在 2560 起设为 110%，rem 写的字号和 Tailwind 间距一起放大`, () => {
    expect(css).toMatch(new RegExp(`@media \\(min-width: ${TIER_MIN_WIDTH.ultra}px\\) \\{\\s*html \\{\\s*font-size: 110%;`))
  })

  it(`只改根字号，不用 zoom：zoom 会连手机预览宽度和正文排版宽度一起放大`, () => {
    expect(css).not.toMatch(/zoom\s*:/)
  })
})

describe(`样式栏「更多样式」默认展开（宽屏档起）`, () => {
  it(`1920 和 2560 档默认展开，更窄的档默认收起`, () => {
    expect(styleMoreDefaultOpen(`wide`)).toBe(true)
    expect(styleMoreDefaultOpen(`ultra`)).toBe(true)
    for (const tier of [`mobile`, `narrow`, `laptop`, `main`] as const)
      expect(styleMoreDefaultOpen(tier)).toBe(false)
  })

  it(`layoutStylePanel 用它定初始状态，而不是写死 false`, () => {
    const panel = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/LayoutStylePanel.vue`), `utf8`)
    expect(panel).toMatch(/const moreOpen = ref\(styleMoreDefaultOpen\(/)
  })
})
