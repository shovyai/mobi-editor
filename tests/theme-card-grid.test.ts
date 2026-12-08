import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { THEME_CARD_REF_WIDTH, THEME_TINTS, themeCardGrid, themeTint } from '@/utils/theme-card'

describe(`主题卡的色块：同一个主题永远是同一种色块`, () => {
  it(`只在五种色块里取，且同 id 结果稳定`, () => {
    for (const id of [`default`, `ink`, `minimalist`, `my-theme-1`, ``]) {
      expect(THEME_TINTS).toContain(themeTint(id))
      expect(themeTint(id)).toBe(themeTint(id))
    }
  })

  it(`24 个内置主题大致均匀地分到五种色块，没有哪一种缺席`, async () => {
    const { themeOptionsMap } = await import(`@mobi/shared/configs`)
    const ids = Object.keys(themeOptionsMap)
    expect(ids.length).toBeGreaterThanOrEqual(20)
    const counts = new Map<string, number>()
    for (const id of ids)
      counts.set(themeTint(id), (counts.get(themeTint(id)) ?? 0) + 1)
    expect(counts.size).toBe(THEME_TINTS.length)
    for (const count of counts.values())
      expect(count).toBeGreaterThanOrEqual(Math.floor(ids.length / THEME_TINTS.length / 2))
  })
})

describe(`主题卡色块：相邻的内置主题不同色`, () => {
  it(`按内置列表顺序，相邻两个主题永远不同色，且五种色块依次轮流`, async () => {
    const { themeOptions } = await import(`@mobi/shared/configs`)
    const tints = themeOptions.map((option: { value: string }) => themeTint(option.value))
    for (let i = 1; i < tints.length; i++)
      expect(tints[i]).not.toBe(tints[i - 1])
    expect(tints.slice(0, 5)).toEqual([...THEME_TINTS])
  })
})

describe(`主题卡网格：列数随可用宽度自动增减，卡片等比放大`, () => {
  it(`主设计档 1536（左栏 399，内宽 367）两列，卡宽约 176`, () => {
    const grid = themeCardGrid(367, `main`)
    expect(grid.columns).toBe(2)
    expect(grid.cardWidth).toBeCloseTo((367 - 14) / 2, 1)
  })

  it(`笔记本档左栏落在下限 296（内宽 264）仍是两列，卡宽约 127`, () => {
    const grid = themeCardGrid(264, `laptop`)
    expect(grid.columns).toBe(2)
    expect(grid.cardWidth).toBeGreaterThan(120)
  })

  it(`宽屏档 1920（左栏 422，内宽 390）三列，卡宽不小于 112`, () => {
    const grid = themeCardGrid(390, `wide`)
    expect(grid.columns).toBe(3)
    expect(grid.cardWidth).toBeGreaterThanOrEqual(112)
  })

  it(`超宽档 2560（左栏 717，内宽 685）四列`, () => {
    expect(themeCardGrid(685, `ultra`).columns).toBe(4)
  })

  it(`窄到放不下一列时也至少一列；还没量到宽度时退回两列的默认缩放`, () => {
    expect(themeCardGrid(80, `main`).columns).toBe(1)
    expect(themeCardGrid(0, `main`).columns).toBe(2)
    expect(themeCardGrid(Number.NaN, `main`).scale).toBeGreaterThan(0)
  })

  it(`缩略图缩放比 = 卡内宽 / 参照宽，随卡宽等比放大，并夹在 0.3 到 0.8 之间`, () => {
    const small = themeCardGrid(264, `laptop`)
    const big = themeCardGrid(685, `ultra`)
    expect(big.scale).toBeGreaterThanOrEqual(small.scale)
    for (const grid of [small, big, themeCardGrid(2000, `main`), themeCardGrid(80, `main`)]) {
      expect(grid.scale).toBeGreaterThanOrEqual(0.3)
      expect(grid.scale).toBeLessThanOrEqual(0.8)
    }
    expect(THEME_CARD_REF_WIDTH).toBeGreaterThan(0)
  })
})

describe(`主题卡样式（排版页桌面）`, () => {
  const css = readFileSync(resolve(process.cwd(), `apps/web/src/components/library/ThemeLibraryPage.vue`), `utf8`)

  it(`网格是 auto-fill 的 minmax 列，不写死列数`, () => {
    expect(css).toMatch(/grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(var\(--theme-card-min\),\s*1fr\)\)/)
  })

  it(`色块托着缩略图：圆角 --mobi-radius-card，色块取 --mobi-tint-*`, () => {
    expect(css).toMatch(/\.theme-library--tiles \.theme-library__tile \{[^}]*border-radius: var\(--mobi-radius-card\)/)
    expect(css).toMatch(/var\(--mobi-tint-\$\{|--theme-tint|data-tint/)
  })

  it(`选中：朱砂描边加弹出的对勾，对勾用 seal 曲线`, () => {
    expect(css).toMatch(/\[data-active='true'\] \.theme-library__tile \{[^}]*box-shadow:[^}]*--mobi-primary/)
    expect(css).toMatch(/\.theme-library__badge \{[^}]*transform: scale\(0\)/)
    expect(css).toMatch(/\[data-active='true'\] \.theme-library__badge \{[^}]*transform: scale\(1\)/)
    expect(css).toContain(`var(--mobi-ease-seal)`)
  })

  it(`手机仍用原来的行布局（贴底主题条归第 6 批）`, () => {
    expect(css).toContain(`theme-library--rows`)
  })
})
