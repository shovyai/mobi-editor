import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isLayoutNarrow } from '@/utils/workspace-layout'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

describe(`窄桌面排版页（769–1279）：细栏加抽屉`, () => {
  it(`只有「排版页、非手机、窄桌面档」才用细栏`, () => {
    expect(isLayoutNarrow(`layout`, false, 1024)).toBe(true)
    expect(isLayoutNarrow(`layout`, false, 769)).toBe(true)
    expect(isLayoutNarrow(`layout`, false, 1279)).toBe(true)
    expect(isLayoutNarrow(`layout`, false, 1280)).toBe(false)
    expect(isLayoutNarrow(`layout`, true, 1024)).toBe(false)
    expect(isLayoutNarrow(`write`, false, 1024)).toBe(false)
    expect(isLayoutNarrow(`publish`, false, 1024)).toBe(false)
  })

  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`编辑器在窄桌面不再渲染左栏和样式栏，改渲染细栏`, () => {
    expect(editor).toMatch(/const layoutNarrow = computed\(\(\) => isLayoutNarrow\(step\.value, isMobile\.value, windowWidth\.value\)\)/)
    expect(editor).toMatch(/const showLibraryColumn = computed\(\(\) => !isMobile\.value && \(\(step\.value === `layout` && !layoutNarrow\.value\)/)
    expect(editor).toMatch(/const showStyleRail = computed\(\(\) => !isMobileWorkspace\.value && step\.value === `layout` && !layoutNarrow\.value\)/)
    expect(editor).toMatch(/<LayoutNarrow v-if="layoutNarrow" \/>/)
    expect(editor).toMatch(/'is-narrow': layoutNarrow/)
  })

  it(`窄桌面的画布左边留出 60px 细栏：16 + 60 + 12 = 88px`, () => {
    expect(editor).toMatch(/\.is-layout\.is-narrow \{[^}]*padding-left: 88px/)
  })

  const narrow = read(`apps/web/src/components/layout/LayoutNarrow.vue`)

  it(`细栏有主题、组件、样式三个按钮，带 aria-pressed，图标走 MobiIcon`, () => {
    for (const label of [`主题`, `组件`, `样式`])
      expect(narrow).toContain(label)
    expect(narrow).toMatch(/aria-pressed/)
    expect(narrow).toContain(`MobiIcon`)
    expect(narrow).not.toMatch(/<(?:Palette|LayoutGrid|SlidersHorizontal)\b/)
  })

  it(`抽屉：左抽屉放主题 / 组件，右抽屉放样式；Esc 和点空白处关闭`, () => {
    expect(narrow).toContain(`<ThemeLibraryPage`)
    expect(narrow).toContain(`<LayoutStylePanel`)
    expect(narrow).toMatch(/@keydown\.esc|key === `Escape`|'Escape'/)
    expect(narrow).toContain(`layout-narrow__scrim`)
  })

  it(`抽屉的动效只用动效令牌`, () => {
    expect(narrow).toMatch(/transition:[^;]*var\(--mobi-dur-emphasis\)[^;]*var\(--mobi-ease-emphasis\)/)
  })

  it(`真正换了主题（theme store 的 theme 变了）才收左抽屉；组件 / 样式栏的控件不碰 theme，不会被误收`, () => {
    expect(narrow).toContain(`useThemeStore`)
    expect(narrow).toMatch(/watch\(theme, \(\) => \{\s*if \(drawer\.value === `left` && !onComponents\.value\)\s*close\(\)\s*\}\)/)
  })

  it(`细栏 60px 宽，圆角和阴影用面板令牌`, () => {
    expect(narrow).toMatch(/\.layout-narrow__rail \{[^}]*width: 60px/)
    expect(narrow).toContain(`var(--mobi-radius-panel)`)
    expect(narrow).toContain(`var(--mobi-elev-ambient)`)
  })
})

describe(`窄桌面的顶栏：隐藏稿名和保存文字，稿子、素材只留图标，不再竖排`, () => {
  const header = read(`apps/web/src/components/shell/AppHeader.vue`)
  const save = read(`apps/web/src/components/shell/SaveState.vue`)

  it(`稿名在笔记本档（xl，1280）以上才显示，超长省略（省略交给 .doc-title 的 CSS）`, () => {
    const titleClass = /<p class="([^"]*)">\s*\{\{ title \}\}/.exec(header)?.[1] ?? ``
    for (const name of [`doc-title`, `hidden`, `xl:block`])
      expect(titleClass.split(` `)).toContain(name)
    expect(header).toMatch(/\.doc-title \{[^}]*overflow: hidden[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/)
  })

  it(`稿子、素材按钮不折行（.lib-chip 的 CSS），文字在 xl 以上才显示，图标按钮仍有可读的名字`, () => {
    const buttons = header.match(/<button[^>]*openDraftsDrawer[\s\S]*?<\/button>|<button[^>]*openAssetsPage[\s\S]*?<\/button>/g) ?? []
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button).toContain(`lib-chip`)
      expect(button).toMatch(/<span class="hidden xl:inline">/)
      expect(button).toMatch(/aria-label="/)
    }
    expect(header).toMatch(/\.lib-chip \{[^}]*white-space: nowrap/)
  })

  it(`保存状态只留圆点，文字在 xl 以上才显示`, () => {
    expect(save).toMatch(/<span class="hidden xl:inline">已存本机<\/span>/)
    expect(save).toMatch(/aria-label="已存本机/)
  })
})
