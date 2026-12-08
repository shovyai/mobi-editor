import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const path = (p: string) => resolve(process.cwd(), p)
const read = (p: string) => readFileSync(path(p), `utf8`)
const stripPath = `apps/web/src/components/layout/MobileThemeStrip.vue`
const strip = existsSync(path(stripPath)) ? read(stripPath) : ``
const dock = read(`apps/web/src/components/shell/MobileDock.vue`)
const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
const sheet = read(`apps/web/src/components/drawers/BottomSheet.vue`)
const tokens = read(`apps/web/src/assets/tokens.css`)

function rule(source: string, selector: string) {
  const start = source.indexOf(`${selector} {`)
  expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf(`}`, start))
}

describe(`手机排版页：贴底主题条`, () => {
  it(`有 MobileThemeStrip 组件`, () => {
    expect(existsSync(path(stripPath))).toBe(true)
  })

  it(`结构：抓手、「主题」标题、「全部 N ›」、主题卡横滑、样式 / 组件 / 下一步 · 发布`, () => {
    expect(strip).toContain(`mobile-strip__grab`)
    // 标题行不撑高：全部按钮最小高 36
    expect(rule(strip, `.mobile-strip__all`)).toMatch(/min-height: 36px/u)
    expect(strip).toMatch(/<b[^>]*>\s*主题\s*<\/b>/u)
    expect(strip).toMatch(/全部 \{\{ total \}\} ›/u)
    expect(strip).toContain(`<ThemeSampleFrame`)
    expect(strip).toMatch(/>\s*样式\s*</u)
    expect(strip).toMatch(/>\s*组件\s*</u)
    expect(strip).toMatch(/下一步 · 发布/u)
  })

  it(`主题卡：点一下就换主题（commitTheme），换完在头部行显示「已换成…撤销」，选中的卡片带 aria-pressed`, () => {
    expect(strip).toContain(`commitTheme(`)
    expect(strip).toContain(`useThemeUndo()`)
    expect(strip).toMatch(/已换成「\{\{ themeUndo\.label \}\}」/u)
    expect(strip).toContain(`:aria-pressed="theme === item.id"`)
    // 列表和主题库「全部」是同一份，卡片缩略图是真实的主题样例
    expect(strip).toContain(`filterThemeLibrary(`)
    expect(strip).toContain(`buildThemeLibrarySamples([], keepIds.value)`)
  })

  it(`当前主题滚到可见位置，主题卡之间贴齐滚动`, () => {
    expect(strip).toContain(`scrollIntoView`)
    expect(rule(strip, `.mobile-strip__chips`)).toContain(`scroll-snap-type: x mandatory`)
    expect(rule(strip, `.mobile-strip__chips`)).toContain(`overflow-x: auto`)
  })

  it(`样式：面板圆角（上两角）、抬高阴影，主题卡 82×100 色块托缩略图，选中朱砂描边`, () => {
    expect(rule(strip, `.mobile-strip`)).toContain(`border-radius: var(--mobi-radius-panel) var(--mobi-radius-panel) 0 0`)
    expect(rule(strip, `.mobile-strip`)).toContain(`box-shadow: var(--mobi-elev-3)`)
    const tile = rule(strip, `.mobile-strip__tile`)
    expect(tile).toContain(`width: 82px`)
    expect(tile).toContain(`height: 100px`)
    expect(tile).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(strip).toMatch(/\[aria-pressed='true'\] \.mobile-strip__tile\s*\{[^}]*var\(--mobi-primary\)/u)
    expect(strip).toMatch(/\[data-tint='mint'\]\s*\{[^}]*var\(--mobi-tint-mint\)/u)
  })

  it(`样式、组件、下一步的触屏尺寸：样式 / 组件 54×48，下一步 48 高的胶囊`, () => {
    expect(rule(strip, `.mobile-strip__tool`)).toMatch(/width: 54px/u)
    expect(rule(strip, `.mobile-strip__tool`)).toMatch(/height: 48px/u)
    expect(strip).toMatch(/<Button[^>]*size="lg"[^>]*class="[^"]*mobile-strip__next/u)
  })
})

describe(`手机的主题 / 组件切换`, () => {
  const ui = read(`apps/web/src/stores/ui.ts`)

  it(`openLibraryPage 在手机的排版页也记下页面（以前手机一律直接返回，面板里的「主题 / 组件」切换和「组件」按钮都没有效果），其余手机场景仍然不动`, () => {
    const fn = ui.slice(ui.indexOf(`function openLibraryPage(`), ui.indexOf(`function toggleLibraryPage(`))
    expect(fn).toMatch(/if \(isMobile\.value\) \{\s*\/\/[^\n]*\n\s*if \(step\.value === `layout`\)\s*libraryPage\.value = page\s*return\s*\}/u)
  })
})

describe(`接线`, () => {
  it(`写页以外的底栏不再由 MobileDock 管：dock 只剩写页，排版页换成主题条`, () => {
    expect(dock).not.toContain(`emit('openTheme')`)
    expect(dock).not.toContain(`mobile-dock__sheet`)
    expect(editor).toMatch(/<MobileThemeStrip\s+v-if="isMobile && step === 'layout'"/u)
  })

  it(`「全部 N ›」打开半高的主题面板；「样式」打开样式面板；「组件」打开面板并切到组件页`, () => {
    expect(sheet).toMatch(/size\?: [`']tall[`'] \| [`']auto[`'] \| [`']half[`']/u)
    expect(sheet).toContain(`h-[50dvh]`)
    expect(editor).toMatch(/<BottomSheet[^>]*v-model:open="mobileThemeSheet"[^>]*:size="mobileThemeSheetSize"/u)
    expect(editor).toMatch(/mobileThemeSheetSize = computed\(\(\) => leftColumnPage\.value === `theme` \? `half` : `tall`\)/u)
    expect(editor).toContain(`@open-all="mobileThemeSheet = true"`)
    expect(editor).toContain(`@open-style="mobileStyleSheet = true"`)
    expect(editor).toContain(`@open-components=`)
  })

  it(`手机的主题 / 组件面板按 leftColumnPage 显示：切到组件时真的是组件库（以前永远是主题库）`, () => {
    const mobileSheet = editor.slice(editor.indexOf(`v-model:open="mobileThemeSheet"`), editor.indexOf(`v-model:open="mobileStyleSheet"`))
    expect(mobileSheet).toContain(`<BlockLibraryPage v-else-if="leftColumnPage === 'block'"`)
    expect(mobileSheet).toContain(`<ThemeLibraryPage v-if="mobileThemeSheet && leftColumnPage === 'theme'"`)
  })

  it(`预览区给主题条留位置：底部内边距取令牌 --mobi-mobile-strip-h`, () => {
    expect(tokens).toMatch(/--mobi-mobile-strip-h: \d+px/u)
    expect(editor).toContain(`var(--mobi-mobile-strip-h)`)
  })
})
