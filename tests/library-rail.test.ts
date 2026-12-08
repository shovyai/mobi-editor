import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { themeCategoryOptions, themeOptions } from '@mobi/shared/configs'
import { afterEach, describe, expect, it } from 'vitest'
import { RETIRED_THEME_IDS } from '@/config/retired-features'
import {
  bucketSearchLength,
  countThemesByCategory,
  filterThemeLibrary,
  LIBRARY_COEXIST_MIN_WIDTH,
  LIBRARY_COLLAPSED_KEY,
  LIBRARY_EDITOR_MIN_PX,
  LIBRARY_RIGHT_SLIDER_MAX_WIDTH,
  readLibraryCollapsed,
  RECENT_THEMES_LIMIT,
  rememberRecentTheme,
  resolveLibraryCollapse,
  resolveRecentActivityTarget,
  THEME_CHANGE_SOURCES,
  toggleFavoriteTheme,
  writeLibraryCollapsed,
} from '@/utils/library'
import { LIBRARY_ICON_PX, LIBRARY_RAIL_PX } from '@/utils/workspace-layout'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`库列折叠态`, () => {
  afterEach(() => {
    localStorage.removeItem(LIBRARY_COLLAPSED_KEY)
  })

  it(`干净存储默认折叠`, () => {
    expect(readLibraryCollapsed()).toBe(true)
  })

  it(`写入后能读回来`, () => {
    writeLibraryCollapsed(false)
    expect(readLibraryCollapsed()).toBe(false)
    expect(localStorage.getItem(LIBRARY_COLLAPSED_KEY)).toBeTruthy()
    writeLibraryCollapsed(true)
    expect(readLibraryCollapsed()).toBe(true)
  })
})

describe(`主题页筛选`, () => {
  it(`定义 24 套；可见的全部计数 21（blueprint / terminal / neon 已退场），7 类计数之和等于可见数`, () => {
    const counts = countThemesByCategory()
    const all = counts.find(item => item.id === `all`)
    expect(themeOptions).toHaveLength(24)
    expect(all?.count).toBe(21)
    expect(themeCategoryOptions).toHaveLength(7)
    const categorySum = counts
      .filter(item => item.id !== `all`)
      .reduce((sum, item) => sum + item.count, 0)
    expect(categorySum).toBe(21)
  })

  it(`分类计数与 themeOptions 去掉退场主题后的按类计数一致`, () => {
    const counts = countThemesByCategory()
    for (const category of themeCategoryOptions) {
      const row = counts.find(item => item.id === category.category)
      expect(row?.count).toBe(category.themes.filter(theme => !RETIRED_THEME_IDS.includes(theme.value)).length)
    }
  })

  it(`搜「蓝图」：退场后搜不到；正在用它时（keepIds）仍是科技 · 蓝图工程`, () => {
    expect(filterThemeLibrary({ query: `蓝图` })).toEqual([])
    const hits = filterThemeLibrary({ query: `蓝图`, keepIds: [`blueprint`] })
    expect(hits.map(item => item.value)).toEqual([`blueprint`])
    expect(hits[0]?.label).toBe(`蓝图工程`)
  })

  it(`搜「zzz」返回空`, () => {
    expect(filterThemeLibrary({ query: `zzz` })).toEqual([])
  })

  it(`按类筛选科技只剩 1 套（blueprint / terminal 已退场）`, () => {
    expect(filterThemeLibrary({ category: `科技` }).map(item => item.value)).toEqual([`cyber`])
    expect(filterThemeLibrary({ category: `科技`, keepIds: [`terminal`] })).toHaveLength(2)
  })

  it(`收藏筛选只留收藏的主题；退场的收藏项不显示，除非正在用`, () => {
    const hits = filterThemeLibrary({
      sub: `favorite`,
      favorites: [`blueprint`, `ink`],
    })
    expect(hits.map(item => item.value)).toEqual([`ink`])
    expect(filterThemeLibrary({ sub: `favorite`, favorites: [`blueprint`, `ink`], keepIds: [`blueprint`] }).map(item => item.value))
      .toEqual([`blueprint`, `ink`])
  })

  it(`最近筛选按时间倒序，且受分类约束`, () => {
    const hits = filterThemeLibrary({
      sub: `recent`,
      recent: [`ink`, `blueprint`, `cyber`],
      category: `科技`,
    })
    expect(hits.map(item => item.value)).toEqual([`cyber`])
    expect(filterThemeLibrary({ sub: `recent`, recent: [`ink`, `blueprint`, `cyber`], category: `科技`, keepIds: [`blueprint`] }).map(item => item.value))
      .toEqual([`blueprint`, `cyber`])
  })

  it(`recommendedIds 为空时返回空，不静默给全量`, () => {
    expect(filterThemeLibrary({ sub: `recommended` })).toEqual([])
    expect(filterThemeLibrary({ sub: `recommended`, recommendedIds: [] })).toEqual([])
  })

  it(`recommended 按 recommendedIds 顺序返回交集`, () => {
    const hits = filterThemeLibrary({
      sub: `recommended`,
      recommendedIds: [`ink`, `default`],
    })
    expect(hits.map(item => item.value)).toEqual([`ink`, `default`])
  })
})

describe(`最近与收藏`, () => {
  it(`recentThemes 上限 8 且去重，新项在最前`, () => {
    let list: string[] = []
    for (const id of [`a`, `b`, `c`, `d`, `e`, `f`, `g`, `h`, `i`])
      list = rememberRecentTheme(list, id)

    expect(list).toHaveLength(RECENT_THEMES_LIMIT)
    expect(list[0]).toBe(`i`)
    expect(list).not.toContain(`a`)

    list = rememberRecentTheme(list, `e`)
    expect(list[0]).toBe(`e`)
    expect(list.filter(id => id === `e`)).toHaveLength(1)
    expect(list).toHaveLength(8)
  })

  it(`favorite 切换加入和移除`, () => {
    const added = toggleFavoriteTheme([], `blueprint`)
    expect(added.on).toBe(true)
    expect(added.list).toEqual([`blueprint`])

    const removed = toggleFavoriteTheme(added.list, `blueprint`)
    expect(removed.on).toBe(false)
    expect(removed.list).toEqual([])
  })

  it(`最近条目能定位到对应主题或具体库卡片`, () => {
    expect(resolveRecentActivityTarget({ kind: `theme`, id: `blueprint`, at: 1, via: `recent` }))
      .toEqual({ action: `theme`, id: `blueprint` })
    expect(resolveRecentActivityTarget({ kind: `block`, id: `heading-editorial-rail`, at: 1, via: `recent` }))
      .toEqual({ action: `library`, page: `block`, category: `heading`, presetId: `heading-editorial-rail` })
    expect(resolveRecentActivityTarget({ kind: `image`, id: `frame-single`, at: 1, via: `favorite` }))
      .toEqual({ action: `library`, page: `image`, category: `image`, presetId: `frame-single` })
    expect(resolveRecentActivityTarget({ kind: `block`, id: `missing`, at: 1, via: `recent` })).toBeNull()
  })

  it(`最近页把板块与图片请求交给库列定位`, () => {
    const recent = readSource(`apps/web/src/components/library/RecentPage.vue`)
    const block = readSource(`apps/web/src/components/library/BlockLibraryPage.vue`)
    const image = readSource(`apps/web/src/components/library/ImageLibraryPage.vue`)

    expect(recent).toContain(`resolveRecentActivityTarget`)
    expect(recent).toContain(`uiStore.openLibraryPage(target.page, target.category, undefined, target.presetId)`)
    expect(block).toContain(`request.presetId`)
    expect(image).toContain(`request.presetId`)
  })
})

describe(`宽度规则`, () => {
  it(`≤1366 开右栏则折叠库列；≥1440 可同开`, () => {
    expect(LIBRARY_RIGHT_SLIDER_MAX_WIDTH).toBe(1366)
    expect(LIBRARY_COEXIST_MIN_WIDTH).toBe(1440)

    expect(resolveLibraryCollapse({
      windowWidth: 1366,
      rightSliderOpen: true,
      libraryOpen: true,
      editorWidth: 500,
    })).toEqual({ shouldCollapse: true, reason: `right-slider` })

    expect(resolveLibraryCollapse({
      windowWidth: 1440,
      rightSliderOpen: true,
      libraryOpen: true,
      editorWidth: 500,
    })).toEqual({ shouldCollapse: false, reason: null })
  })

  it(`1280 下编辑区小于 360 时折叠库列`, () => {
    expect(LIBRARY_EDITOR_MIN_PX).toBe(360)
    expect(resolveLibraryCollapse({
      windowWidth: 1280,
      rightSliderOpen: false,
      libraryOpen: true,
      editorWidth: 300,
    })).toEqual({ shouldCollapse: true, reason: `editor-min` })

    expect(resolveLibraryCollapse({
      windowWidth: 1280,
      rightSliderOpen: false,
      libraryOpen: true,
      editorWidth: 400,
    })).toEqual({ shouldCollapse: false, reason: null })
  })
})

describe(`theme_change source`, () => {
  it(`主题切换 source 含 library / more，推荐卡另记 recommendation`, () => {
    expect(THEME_CHANGE_SOURCES).toEqual([`library`, `quickbar`, `more`, `recommendation`])

    const libraryPage = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)

    expect(libraryPage).toContain(`commitTheme(id, \`library\`)`)
    expect(libraryPage).toContain(`commitTheme(id, \`recommendation\`)`)
  })
})

describe(`手机端不渲染`, () => {
  it(`手机端不画图标栏与库列`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).not.toContain(`<LibraryRail`)
    expect(editor).toContain(`showLibraryColumn`)
    expect(editor).toContain(`BlockLibraryPage`)
    expect(editor).not.toContain(`id="block-rail"`)
  })
})

describe(`接线`, () => {
  it(`板块分类在窄库列内换行展示完整`, () => {
    const column = readSource(`apps/web/src/components/library/LibraryColumn.vue`)

    // 排版页的主题筛选是单行横向滚动，只写在 --flat 规则里；板块等库页的分类仍换行
    const wrapped = column.split(`.library-column--flat .library-column__head`)[0]
    expect(wrapped).toContain(`flex-wrap: wrap`)
    expect(wrapped).not.toContain(`overflow-x: auto`)
  })

  it(`库列像素规格是 316 / 280–420，图标栏 56`, () => {
    expect(LIBRARY_ICON_PX).toBe(56)
    expect(LIBRARY_RAIL_PX).toEqual({ target: 316, min: 280, max: 420 })
  })

  it(`顶栏不再为图标栏留白，也不写死 68px`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(header).not.toContain(`LIBRARY_ICON_PX`)
    expect(header).not.toMatch(/(?<!\d)68px/)
    expect(editor).not.toContain(`<LibraryRail`)
  })

  it(`搜索埋点只记长度分桶，不记原文`, () => {
    expect(bucketSearchLength(1)).toBe(`1`)
    expect(bucketSearchLength(2)).toBe(`2-3`)
    expect(bucketSearchLength(3)).toBe(`2-3`)
    expect(bucketSearchLength(4)).toBe(`4-7`)
    expect(bucketSearchLength(8)).toBe(`8+`)
    expect(bucketSearchLength(20)).toBe(`8+`)

    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(page).toContain(`library_search`)
    expect(page).toContain(`bucketSearchLength`)
    expect(page).toContain(`hits: hits.length > 0 ? \`some\` : \`none\``)
  })

  it(`store 持久化折叠态、最近主题，并接收藏`, () => {
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    const theme = readSource(`apps/web/src/stores/theme.ts`)

    expect(ui).toContain(`isLibraryCollapsed`)
    expect(ui).toContain(`libraryPage`)
    expect(ui).toContain(`LIBRARY_COLLAPSED_KEY`)
    expect(theme).toContain(`recentThemes`)
    expect(theme).toContain(`rememberRecentTheme`)
    expect(theme).toContain(`RECENT_THEMES_KEY`)
    expect(theme).toContain(`toggleFavoriteTheme`)
  })

  it(`主题库默认全部，二级筛选是全部 / 最近 / 收藏`, () => {
    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)

    expect(page).toContain(`ref<LibrarySubFilter>(\`all\`)`)
    expect(page).toContain(`id: \`all\`, label: \`全部\``)
    expect(page).toContain(`id: \`recent\`, label: \`最近\``)
    expect(page).toContain(`id: \`favorite\`, label: \`收藏\``)
    expect(page).not.toContain(`id: \`recommended\`, label: \`推荐\``)
  })
})

describe(`排版页左右栏随窗口宽度重算`, () => {
  const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`左右栏拿到了可以手动 resize() 的引用，挂了 @resize 监听`, () => {
    expect(editor).toContain(`const libraryRailRef = ref<InstanceType<typeof ResizablePanel> | null>(null)`)
    expect(editor).toContain(`const styleRailRef = ref<InstanceType<typeof ResizablePanel> | null>(null)`)
    expect(editor).toMatch(/id="library-rail"\s*ref="libraryRailRef"/)
    expect(editor).toMatch(/id="style-rail"\s*ref="styleRailRef"/)
    expect(editor).toContain(`@resize="onLibraryRailResize"`)
    expect(editor).toContain(`@resize="onStyleRailResize"`)
  })

  it(`窗口宽度变化（windowWidth 在 syncEditorPreviewPanelLayout 的依赖里）会重新 resize() 左右栏`, () => {
    expect(editor).toContain(`watch([viewMode, mainAreaDefaultSize, step, windowWidth], syncEditorPreviewPanelLayout)`)
    expect(editor).toMatch(/if \(step\.value === `layout`\) \{\s*if \(showLibraryColumn\.value && !layoutRailUserSized\.left\)\s*libraryRailRef\.value\?\.resize\(layoutRails\.value\.left\.default\)\s*if \(showStyleRail\.value && !layoutRailUserSized\.right\)\s*styleRailRef\.value\?\.resize\(layoutRails\.value\.right\.default\)/)
  })

  it(`跨档位（比如 1280 → 1920）要重新铺，不带着上一档的手动拖拽记录`, () => {
    expect(editor).toContain(`const layoutTier = computed(() => viewportTier(windowWidth.value))`)
    expect(editor).toMatch(/watch\(layoutTier, \(\) => \{\s*layoutRailUserSized\.left = false\s*layoutRailUserSized\.right = false\s*\}\)/)
  })

  it(`用户手动拖过手柄后，同一档位内不再被公式覆盖（resize() 自己触发的 @resize 不算拖拽）`, () => {
    expect(editor).toContain(`const layoutRailUserSized = reactive({ left: false, right: false })`)
    expect(editor).toContain(`let applyingLayoutRailResize = false`)
    expect(editor).toMatch(/function onLibraryRailResize\(\) \{\s*if \(!applyingLayoutRailResize\)\s*layoutRailUserSized\.left = true\s*\}/)
    expect(editor).toMatch(/function onStyleRailResize\(size: number\) \{\s*styleRailCurrentSize\.value = size\s*if \(!applyingLayoutRailResize\)\s*layoutRailUserSized\.right = true\s*\}/)
    expect(editor).toContain(`applyingLayoutRailResize = true`)
  })

  it(`重新进排版页时清掉上次离开前的手动拖拽记录`, () => {
    const enterLayout = editor.split(`if (value === \`layout\`) {`)[1]?.split(`uiStore.openLibraryPage(\`theme\`)`)[0] ?? ``
    expect(enterLayout).toContain(`layoutRailUserSized.left = false`)
    expect(enterLayout).toContain(`layoutRailUserSized.right = false`)
  })

  it(`样式栏被拖过之后，编辑器/预览的重算要用拖拽后的实际份额，不能用公式值把它顶回去`, () => {
    expect(editor).toContain(`const styleRailCurrentSize = ref<number | null>(null)`)
    expect(editor).toMatch(/const rightPanelDefaultSize = computed\(\(\) => \{\s*if \(!showStyleRail\.value\)\s*return 0\s*if \(step\.value === `layout` && layoutRailUserSized\.right && styleRailCurrentSize\.value !== null\)\s*return styleRailCurrentSize\.value\s*return styleRailSizes\.value\.default\s*\}\)/)
  })

  it(`预览面板上限不再写死 75：超宽档样式栏公式占比小于 25% 时，75 会把多出的份额顶给样式栏，变成 426px 而不是公式算出的 420px`, () => {
    expect(editor).not.toContain(`{ min: 20, max: 75 }`)
    expect(editor).toMatch(/if \(mode === `preview`\) \{\s*if \(!hasSidePanel\.value\)\s*return \{ min: 100, max: 100 \}[\s\S]*?return \{ min: 20, max: 100 - styleRailSizes\.value\.min \}\s*\}/)
  })
})
