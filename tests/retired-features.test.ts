// @vitest-environment-options {"url":"https://editor.example.com/"}
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, renderMarkdown } from '@mobi/core'
import { applyTheme } from '@mobi/core/theme/themeApplicator'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { themeCategoryOptions, themeOptions, themeOptionsMap } from '@mobi/shared/configs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canOpenCustomHostSettings,
  canOpenImageHostSettings,
  canOpenMobileImageSpaceDialog,
  filterVisibleBlockPresets,
  isBlockPresetRetired,
  isCopyModeRetired,
  isExportFormatRetired,
  isFeatureRetired,
  librarySearchPlaceholder,
  RETIRED_BLOCK_PRESET_IDS,
  RETIRED_THEME_IDS,
  retiredFeatures,
  shouldStartThemeTrial,
} from '@/config/retired-features'
import { readThemeRecommendationConfig } from '@/config/theme-recommendation'
import { canShowFloatingBar } from '@/utils/blocks/floating-bar'
import { blockCategories, buildBlockMarkup, getBlockPreset, parseBlockEntries, parseBlockMarkup } from '@/utils/blocks/registry'
import { SECONDARY_COPY_FORMATS, visibleSecondaryCopyFormats } from '@/utils/copy-formats'
import {
  canOpenLooksLibrary,
  collectRecentActivities,
  countBlocksByCategory,
  countThemesByCategory,
  filterBlockLibrary,
  filterRetiredRecentActivities,
  filterThemeLibrary,
  resolveLibraryPage,
  resolveLooksLibraryOpen,
  resolvePreviewLibraryFocus,
} from '@/utils/library'
import { buildMoreThemeSamples, buildThemeLibrarySamples } from '@/utils/theme-sample'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

const allPresetIds = new Set(blockCategories.flatMap(category => category.presets.map(preset => preset.id)))

describe(`退场清单`, () => {
  it(`54 个板块预设 id 都存在、无重复，主题 3 个都存在`, () => {
    expect(RETIRED_BLOCK_PRESET_IDS).toHaveLength(54)
    expect(new Set(RETIRED_BLOCK_PRESET_IDS).size).toBe(54)
    for (const id of RETIRED_BLOCK_PRESET_IDS)
      expect(allPresetIds.has(id), `${id} 应存在于板块定义`).toBe(true)
    expect(RETIRED_THEME_IDS).toEqual([`blueprint`, `terminal`, `neon`])
    for (const id of RETIRED_THEME_IDS)
      expect(themeOptions.some(option => option.value === id)).toBe(true)
  })

  it(`十项构建默认值兼容外部补丁`, () => {
    expect(retiredFeatures).toEqual({
      aiRewrite: true,
      imageLayout: true,
      copyOtherFormats: true,
      extraExports: true,
      themeHoverTrial: true,
      librarySearch: true,
      postsPanel: true,
      folderPanel: true,
      uploadImgDialog: true,
      extraThemesAndBlocks: true,
    })
    expect(isFeatureRetired(`aiRewrite`)).toBe(true)
  })

  it(`定义没被删：packages/shared 里主题仍是 24 套，板块仍是 144 个`, () => {
    expect(themeOptions).toHaveLength(24)
    expect(blockCategories.reduce((sum, category) => sum + category.presets.length, 0)).toBe(144)
  })
})

describe(`主题选择器隐藏退场主题`, () => {
  it(`主题库列表、搜索、分类计数里都没有 blueprint / terminal / neon`, () => {
    const ids = filterThemeLibrary({}).map(option => option.value)
    expect(ids).toHaveLength(21)
    for (const id of RETIRED_THEME_IDS)
      expect(ids).not.toContain(id)
    expect(filterThemeLibrary({ query: `蓝图` })).toEqual([])
    expect(filterThemeLibrary({ category: `科技` }).map(option => option.value)).toEqual([`cyber`])

    const counts = countThemesByCategory()
    expect(counts.find(item => item.id === `all`)?.count).toBe(21)
    expect(counts.find(item => item.id === `科技`)?.count).toBe(1)
    expect(counts.find(item => item.id === `活力`)?.count).toBe(3)
    expect(counts.filter(item => item.id !== `all`).reduce((sum, item) => sum + item.count, 0)).toBe(21)
  })

  it(`收藏、最近里残留的退场主题也不显示`, () => {
    expect(filterThemeLibrary({ sub: `favorite`, favorites: [`neon`, `ink`] }).map(option => option.value)).toEqual([`ink`])
    expect(filterThemeLibrary({ sub: `recent`, recent: [`terminal`, `ink`] }).map(option => option.value)).toEqual([`ink`])
    expect(filterThemeLibrary({ sub: `recommended`, recommendedIds: [`blueprint`, `ink`] }).map(option => option.value)).toEqual([`ink`])
  })

  it(`正在用的退场主题（keepIds）仍留在选择器里，不会让当前主题凭空消失`, () => {
    const ids = filterThemeLibrary({ keepIds: [`blueprint`] }).map(option => option.value)
    expect(ids).toContain(`blueprint`)
    expect(ids).not.toContain(`terminal`)
    expect(ids).toHaveLength(22)
    expect(countThemesByCategory(undefined, undefined, [`blueprint`]).find(item => item.id === `科技`)?.count).toBe(2)
  })

  it(`主题样张（库列、手机主题条、更多）不含退场主题；keep 的那套还在`, () => {
    const idsOf = (groups: ReturnType<typeof buildThemeLibrarySamples>) => groups.flatMap(group => group.themes.map(theme => theme.id))
    const library = idsOf(buildThemeLibrarySamples())
    expect(library).toHaveLength(21)
    for (const id of RETIRED_THEME_IDS)
      expect(library).not.toContain(id)
    expect(idsOf(buildMoreThemeSamples())).toHaveLength(17)
    expect(idsOf(buildThemeLibrarySamples([], [`neon`]))).toContain(`neon`)
  })

  it(`最近页不列退场主题`, () => {
    const items = collectRecentActivities({ recentThemes: [`neon`, `ink`], favoriteThemes: [`blueprint`] })
    expect(filterRetiredRecentActivities(items).map(item => item.id)).toEqual([`ink`])
    expect(filterRetiredRecentActivities(items, { themeIds: [`neon`] }).map(item => item.id).sort()).toEqual([`ink`, `neon`])
  })

  it(`三个页面都走带 keepIds 的主题列表`, () => {
    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    const strip = readSource(`apps/web/src/components/layout/MobileThemeStrip.vue`)
    for (const source of [page, strip]) {
      expect(source).toContain(`keepIds`)
      expect(source).toContain(`buildThemeLibrarySamples([], keepIds.value)`)
    }
  })
})

describe(`用着退场主题的稿子照常渲染`, () => {
  afterEach(() => {
    getThemeInjector().remove()
    document.body.innerHTML = ``
  })

  it.each(RETIRED_THEME_IDS)(`%s：主题 CSS 和定义还在，渲染含标题、列表、引用、代码、表格的稿子不报错`, async (id) => {
    expect(themeOptionsMap[id as keyof typeof themeOptionsMap]).toBeTruthy()
    expect(themeCategoryOptions.some(category => category.themes.some(theme => theme.value === id))).toBe(true)
    await applyTheme({ themeName: id as never, variables: { primaryColor: themeOptionsMap[id as keyof typeof themeOptionsMap].defaultPrimaryColor, fontFamily: `serif`, fontSize: `16px` } })
    const { html } = renderMarkdown(`# 标题\n\n## 小节\n\n- 一\n- 二\n\n> 引用\n\n\`\`\`js\nconst a = 1\n\`\`\`\n\n| a | b |\n| - | - |\n| 1 | 2 |\n`, initRenderer())
    expect(html).toContain(`<h1`)
    expect(html).toContain(`<table`)
    expect(html).toContain(`<blockquote`)
  })
})

describe(`板块库隐藏退场预设`, () => {
  it(`每个分类的列表里都没有退场预设，计数反映可见数量`, () => {
    const counts = countBlocksByCategory()
    const total = counts.reduce((sum, item) => sum + item.count, 0)
    expect(total).toBe(144 - 54)
    for (const category of blockCategories) {
      const hidden = category.presets.filter(preset => isBlockPresetRetired(preset.id)).length
      expect(counts.find(item => item.id === category.id)?.count).toBe(category.presets.length - hidden)
      const listed = filterBlockLibrary({ category: category.id, sub: `all` })
      expect(listed).toHaveLength(category.presets.length - hidden)
      expect(listed.some(preset => isBlockPresetRetired(preset.id))).toBe(false)
    }
  })

  it(`搜索、最近、收藏、推荐排序也不带出退场预设`, () => {
    const retired = RETIRED_BLOCK_PRESET_IDS
    const all = (sub: `all` | `recent` | `favorite` | `recommended`, category: string) => filterBlockLibrary({ category, sub, recent: retired, favorites: retired }).map(preset => preset.id)
    for (const category of [`data`, `divider`, `interactive`, `quote`]) {
      for (const sub of [`all`, `recent`, `favorite`, `recommended`] as const) {
        const ids = all(sub, category)
        expect(ids.filter(id => isBlockPresetRetired(id)), `${category}/${sub}`).toEqual([])
      }
    }
    expect(filterBlockLibrary({ category: `data`, query: `百分号`, sub: `all` })).toEqual([])
  })

  it(`正在编辑的那块（keepIds）哪怕退场了也留在列表里`, () => {
    const ids = filterBlockLibrary({ category: `divider`, sub: `all`, keepIds: [`divider-tidal-wave`] }).map(preset => preset.id)
    expect(ids).toContain(`divider-tidal-wave`)
    expect(ids).not.toContain(`divider-rain-dots`)
    expect(countBlocksByCategory([`divider-tidal-wave`]).find(item => item.id === `divider`)!.count)
      .toBe(countBlocksByCategory().find(item => item.id === `divider`)!.count + 1)
  })

  it(`filterVisibleBlockPresets 对任意列表生效`, () => {
    const quote = blockCategories.find(category => category.id === `quote`)!
    const visible = filterVisibleBlockPresets(quote.presets)
    expect(visible.some(preset => preset.id === `quote-margin-note`)).toBe(false)
    expect(filterVisibleBlockPresets(quote.presets, [`quote-margin-note`]).some(preset => preset.id === `quote-margin-note`)).toBe(true)
  })

  it(`含退场预设的旧稿子：解析、渲染、复制到公众号的转换都和以前一样`, () => {
    for (const id of RETIRED_BLOCK_PRESET_IDS) {
      const preset = getBlockPreset(id)!
      const category = blockCategories.find(item => item.id === preset.category)!
      const state = category.createDefaultState(preset)
      const markup = buildBlockMarkup(preset, state)
      expect(markup, id).toContain(`md-block`)
      const parsed = parseBlockMarkup(markup)
      expect(parsed?.presetId, id).toBe(id)
      const entries = parseBlockEntries(`前文\n\n${markup}\n\n后文`)
      expect(entries, id).toHaveLength(1)
      expect(entries[0].presetId).toBe(id)
    }
  })

  it(`浮条切换和板块检查器也走同一个过滤`, () => {
    const trial = readSource(`apps/web/src/stores/blockTrial.ts`)
    const workspace = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)
    const library = readSource(`apps/web/src/components/library/BlockLibraryPage.vue`)
    expect(trial).toContain(`filterVisibleBlockPresets(category.presets`)
    expect(workspace).toContain(`filterVisibleBlockPresets(category.value.presets`)
    expect(library).toContain(`keepIds`)
  })
})

describe(`复制与导出只留公众号复制和 Markdown 导出`, () => {
  it(`界面上列出的其他复制格式为空；实现里的 SECONDARY_COPY_FORMATS 没删`, () => {
    expect(SECONDARY_COPY_FORMATS.map(item => item.mode)).toEqual([`html`, `html-without-style`, `html-and-style`, `md`])
    expect(visibleSecondaryCopyFormats()).toEqual([])
    expect(isCopyModeRetired(`txt`)).toBe(false)
    for (const mode of [`md`, `html`, `html-without-style`, `html-and-style`])
      expect(isCopyModeRetired(mode)).toBe(true)
  })

  it(`导出只留 md`, () => {
    expect(isExportFormatRetired(`md`)).toBe(false)
    for (const id of [`html`, `pure-html`, `pdf`, `image`])
      expect(isExportFormatRetired(id)).toBe(true)
  })

  it(`文件菜单、发布页、右键菜单都用开关挡住额外格式；复制到公众号和 Markdown 导出还在`, () => {
    const file = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    const publish = readSource(`apps/web/src/views/PublishView.vue`)
    const context = readSource(`apps/web/src/components/editor/EditorContextMenu.vue`)
    expect(file).toContain(`v-if="copyFormats.length > 0"`)
    expect(file).toContain(`<template v-if="showExtraExports">`)
    expect(file).toContain(`Markdown 文件`)
    expect(publish).toContain(`v-if="copyFormats.length > 0"`)
    expect(publish).toContain(`allExportItems.filter(item => !isExportFormatRetired(item.id))`)
    expect(publish).toContain(`复制到公众号`)
    for (const click of [`exportEditorContent2HTML()`, `exportEditorContent2PDF()`, `downloadAsCardImage()`])
      expect(context).toContain(`v-if="showExtraExports" @click="${click}"`)
    expect(context).toContain(`@click="exportEditorContent2MD()"`)
    const copyActions = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    expect(copyActions).toContain(`copyToWeChat: () => copy(\`txt\`)`)
  })
})

describe(`ai 改写入口不渲染`, () => {
  it(`工具栏、紧凑菜单、右键菜单、手机底栏的 AI 入口都被开关挡住`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    const context = readSource(`apps/web/src/components/editor/EditorContextMenu.vue`)
    const dock = readSource(`apps/web/src/components/shell/MobileDock.vue`)
    expect(toolbar).toContain(`v-if="!compact && showAiEntry"`)
    expect(toolbar).toContain(`<template v-if="showAiEntry">`)
    expect(context).toContain(`<ContextMenuSub v-if="showAiEntry">`)
    expect(context).toContain(`<ContextMenuSeparator v-if="showAiEntry" />`)
    expect(dock).toContain(`<template v-if="showAiEntry">`)
    expect(dock).toContain(`<button v-if="showAiEntry" type="button" class="mobile-dock__hit mobile-dock__hit--ai"`)
    for (const source of [toolbar, context, dock])
      expect(source).toContain(`!isFeatureRetired(\`aiRewrite\`)`)
  })

  it(`实现还在：改写面板、审阅卡、useAiRewrite 没被删`, () => {
    for (const file of [`components/ai/AiRewritePanel.vue`, `components/ai/AiReviewCard.vue`, `composables/useAiRewrite.ts`])
      expect(readSource(`apps/web/src/${file}`).length).toBeGreaterThan(100)
  })

  it(`桌面顶栏本来就没有 AI 入口（AppHeader 只在审阅会话里显示 AI 改写标题）`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    expect(header).toContain(`v-if="aiReviewing"`)
    expect(header).not.toContain(`openAiRewrite`)
  })
})

describe(`图文排版入口不渲染`, () => {
  it(`手机「换样子」不再打开图文排版对话框，桌面仍展开组件库`, () => {
    expect(resolveLooksLibraryOpen(true)).toEqual({ action: `none` })
    expect(resolveLooksLibraryOpen(false)).toEqual({ action: `library`, page: `block` })
    expect(canOpenLooksLibrary(true)).toBe(false)
    expect(canOpenLooksLibrary(false)).toBe(true)
    // 开关关掉（恢复功能）时回到原行为
    expect(resolveLooksLibraryOpen(true, false)).toEqual({ action: `dialog` })
  })

  it(`图排版页的所有跳转落到板块页；点图片不再切库列、不再出图片浮条`, () => {
    expect(resolveLibraryPage(`image`)).toBe(`block`)
    expect(resolveLibraryPage(`theme`)).toBe(`theme`)
    expect(resolveLibraryPage(`image`, false)).toBe(`image`)
    expect(resolvePreviewLibraryFocus({ libraryCollapsed: false, kind: `image` })).toEqual({ action: `none` })
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: false, hasMediaTarget: true })).toBe(false)
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: true, hasMediaTarget: true })).toBe(true)
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: false, hasMediaTarget: true }, false)).toBe(true)
  })

  it(`组件库的「板块 / 图排版」切换、素材抽屉的图排版计数、最近页的图排版条目都被挡住`, () => {
    const kind = readSource(`apps/web/src/components/library/ComponentKindSwitch.vue`)
    const drawer = readSource(`apps/web/src/components/drawers/AssetsDrawer.vue`)
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(kind).toContain(`<div v-if="kinds.length > 1"`)
    expect(kind).toContain(`isFeatureRetired(\`imageLayout\`)`)
    expect(drawer).toContain(`isFeatureRetired(\`imageLayout\`) ? 0`)
    // 手机「更多 → 编辑 → 换样子」从写作步骤打开排版组件库。
    const edit = readSource(`apps/web/src/components/editor/editor-header/EditDropdown.vue`)
    expect(edit).toContain(`<template v-if="asSub && uiStore.step === 'write'">`)
    expect(edit).toContain(`uiStore.openBlockLibrary()`)
    expect(ui).toContain(`resolveLibraryPage(requested)`)
    expect(ui).toContain(`next.action === \`none\``)
    const items = collectRecentActivities({ recentImages: [`any-layout`], recentThemes: [`ink`] })
    expect(filterRetiredRecentActivities(items).map(item => item.kind)).toEqual([`theme`])
    expect(filterRetiredRecentActivities(items, {}, false).map(item => item.kind).sort()).toEqual([`image`, `theme`])
  })

  it(`实现还在：对话框、工作台、lazy loader 没被删，只是没有入口`, () => {
    for (const file of [`components/editor/ImageLayoutDialog.vue`, `components/editor/ImageLayoutWorkspace.vue`, `components/library/ImageLibraryPage.vue`])
      expect(readSource(`apps/web/src/${file}`).length).toBeGreaterThan(100)
    expect(readSource(`apps/web/src/views/lazy-dialogs.ts`)).toContain(`loadImageLayoutDialog`)
  })
})

describe(`ai 主题推荐默认关闭`, () => {
  it(`前端配置：开关没开、或开了但端点不对，都是关闭`, () => {
    expect(readThemeRecommendationConfig({ enabled: undefined, endpoint: `https://recommend.example.invalid` }).enabled).toBe(false)
    expect(readThemeRecommendationConfig({ enabled: `false`, endpoint: `https://recommend.example.invalid` }).enabled).toBe(false)
    expect(readThemeRecommendationConfig({ enabled: `true`, endpoint: `https://recommend.example.invalid` }).enabled).toBe(true)
  })
})

describe(`第二批：主题悬停试穿`, () => {
  it(`开关开着不开始试穿，关掉恢复`, () => {
    expect(shouldStartThemeTrial()).toBe(false)
    expect(shouldStartThemeTrial(false)).toBe(true)
  })

  it(`主题库卡片的 pointerenter / focus 经 startHoverTrial 走开关；点击和键盘仍是 commitLibraryTheme`, () => {
    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(page).toContain(`function startHoverTrial(`)
    expect(page).toContain(`shouldStartThemeTrial()`)
    expect(page).toContain(`@pointerenter="startHoverTrial(item.id)"`)
    expect(page).toContain(`@focus="startHoverTrial(item.id)"`)
    expect(page).not.toMatch(/@(?:pointerenter|focus)="[^"]*previewTheme/)
    expect(page).toContain(`@click="commitLibraryTheme(item.id)"`)
  })

  it(`previewTheme 只有主题库一个调用方，手机主题条不用`, () => {
    const strip = readSource(`apps/web/src/components/layout/MobileThemeStrip.vue`)
    expect(strip).not.toContain(`previewTheme`)
    expect(strip).toContain(`commitTheme(`)
  })

  it(`方块浮条左右切换（blockTrial）不受影响`, () => {
    expect(readSource(`apps/web/src/stores/blockTrial.ts`)).toContain(`cyclePresetId(`)
  })
})

describe(`第二批：库页搜索框`, () => {
  it(`退场时占位文案为空串，开着时原样返回`, () => {
    expect(librarySearchPlaceholder(`搜名称或用途`)).toBe(``)
    expect(librarySearchPlaceholder(`搜名称或用途`, false)).toBe(`搜名称或用途`)
  })

  it(`三个库页的 search-placeholder 都经过开关；LibraryColumn 对空串不画输入框；我的图片页不动`, () => {
    for (const file of [`ThemeLibraryPage`, `BlockLibraryPage`, `ImageLibraryPage`])
      expect(readSource(`apps/web/src/components/library/${file}.vue`)).toMatch(/librarySearchPlaceholder\(/)
    const column = readSource(`apps/web/src/components/library/LibraryColumn.vue`)
    expect(column.match(/props\.searchPlaceholder !== ``/g)).toHaveLength(2)
    expect(readSource(`apps/web/src/components/library/MyImagesPage.vue`)).toContain(`pageMode ? '搜文件名' : ''`)
  })

  it(`搜索词是页面内 ref，不落盘；开关开着时每次挂载都清空，旧词不会让列表无声过滤`, () => {
    for (const file of [`ThemeLibraryPage`, `BlockLibraryPage`, `ImageLibraryPage`]) {
      const page = readSource(`apps/web/src/components/library/${file}.vue`)
      expect(page).toContain(`const searchQuery = ref(\`\`)`)
      expect(page).not.toMatch(/searchQuery\s*=\s*store\./)
    }
    // 过滤函数本身：搜索框藏起来后，即使有残留词也不应该再用
    const themePage = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(themePage).toContain(`effectiveQuery`)
  })

  it(`没有任何库页会在搜索框隐藏时带着非空 query 去过滤`, () => {
    for (const file of [`ThemeLibraryPage`, `BlockLibraryPage`, `ImageLibraryPage`]) {
      const page = readSource(`apps/web/src/components/library/${file}.vue`)
      expect(page, file).toContain(`effectiveQuery`)
      expect(page, file).not.toMatch(/query:\s*searchQuery\.value/)
    }
  })
})

describe(`第二批：旧文章列表侧栏`, () => {
  it(`没有任何地方把 isOpenPostSlider 置为 true（只剩持久化的旧值能打开它）`, () => {
    const files = [
      `apps/web/src/stores/ui.ts`,
      `apps/web/src/views/CodemirrorEditor.vue`,
      `apps/web/src/components/editor/post-slider/index.vue`,
      `apps/web/src/components/editor/editor-header/FileDropdown.vue`,
      `apps/web/src/components/shell/AppHeader.vue`,
      `apps/web/src/views/DraftsView.vue`,
    ]
    for (const file of files)
      expect(readSource(file), file).not.toMatch(/isOpenPostSlider(?:\.value)?\s*=\s*true/)
  })

  it(`桌面栏和手机抽屉都用开关挡住，旧的持久化 true 打不开`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`const showPostRail = computed(() => !isFeatureRetired(\`postsPanel\`) && !isMobileWorkspace.value && isOpenPostSlider.value)`)
    expect(editor).toContain(`<PostSlider v-if="!isFeatureRetired('postsPanel') && isOpenPostSlider" />`)
    expect(editor).toContain(`isFeatureRetired(\`postsPanel\`)`)
  })

  it(`启动时把残留的 true 清掉，不留脏状态；稿子页没改`, () => {
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(ui).toMatch(/isFeatureRetired\(`postsPanel`\)[\s\S]{0,200}isOpenPostSlider\.value = false/)
    const drafts = readSource(`apps/web/src/views/DraftsView.vue`)
    expect(drafts).not.toContain(`postsPanel`)
  })
})

describe(`第二批：文件夹面板`, () => {
  it(`文件菜单、稿子页（桌面和手机）的「打开文件夹」都被开关挡住`, () => {
    const file = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    expect(file).toContain(`v-if="asSub && showOpenFolder"`)
    expect(file).toContain(`!isFeatureRetired(\`folderPanel\`)`)
    const drafts = readSource(`apps/web/src/views/DraftsView.vue`)
    expect(drafts.match(/v-if="showOpenFolder"[^>]*aria-label="打开文件夹"/g)).toHaveLength(2)
    expect(drafts).toContain(`const showOpenFolder = computed(() => !isFeatureRetired(\`folderPanel\`))`)
  })

  it(`桌面栏和手机全屏面板用开关挡住，残留的持久化 true 打不开`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`const showFolderRail = computed(() => !isFeatureRetired(\`folderPanel\`) && !isMobileWorkspace.value && isOpenFolderPanel.value)`)
    expect(editor).toContain(`<div v-if="!isFeatureRetired('folderPanel') && isOpenFolderPanel" class="fixed inset-0 z-55 bg-background">`)
    expect(readSource(`apps/web/src/stores/ui.ts`)).toMatch(/isFeatureRetired\(`folderPanel`\)[\s\S]{0,200}isOpenFolderPanel\.value = false/)
  })

  it(`单文件打开（导入对话框）没动：仍是 trackContentEdit('file')`, () => {
    expect(readSource(`apps/web/src/composables/useMarkdownImportActions.ts`)).toContain(`trackContentEdit(\`file\``)
    expect(readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)).toContain(`导入 Markdown`)
  })
})

describe(`第二批：图床设置对话框`, () => {
  it(`图片空间开启时默认保留桌面图片入口，静态版默认显示图床设置`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    expect(canOpenImageHostSettings({ isMobile: false, assetLibraryEnabled: true })).toBe(true)
    expect(canOpenImageHostSettings({ isMobile: true, assetLibraryEnabled: true })).toBe(false)
    expect(canOpenImageHostSettings({ isMobile: false, assetLibraryEnabled: false })).toBe(false)
    expect(canOpenImageHostSettings({ isMobile: true, assetLibraryEnabled: false })).toBe(false)
    expect(canOpenImageHostSettings({ isMobile: true, assetLibraryEnabled: false }, false)).toBe(true)
    expect(canOpenCustomHostSettings(true)).toBe(false)
    expect(canOpenCustomHostSettings(true, false)).toBe(true)
    expect(canOpenCustomHostSettings(false, false)).toBe(false)
    expect(canOpenMobileImageSpaceDialog(true)).toBe(false)
    expect(canOpenMobileImageSpaceDialog(false)).toBe(true)
    expect(canOpenMobileImageSpaceDialog(true, false)).toBe(true)
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    expect(canOpenImageHostSettings({ isMobile: true, assetLibraryEnabled: false })).toBe(true)
    vi.unstubAllEnvs()
  })

  it(`设置菜单、手机我的图片按钮、插图面板「去设置图床」按钮都经过开关`, () => {
    const settings = readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)
    expect(settings).toContain(`v-if="showImageHostEntry"`)
    expect(settings).toContain(`v-if="showCustomHostEntry"`)
    expect(settings).toContain(`canOpenImageHostSettings(`)
    expect(settings).toContain(`canOpenCustomHostSettings(`)
    const account = readSource(`apps/web/src/components/assets/AccountEntry.vue`)
    expect(account).toContain(`canOpenMobileImageSpaceDialog(`)
    const quick = readSource(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    expect(quick).toMatch(/<Button v-if="showHostSettingsButton" variant="outline" @click="uiStore\.toggleShowUploadImgDialog\(true\)">/)
  })

  it(`补救入口还在：复制失败 toast 的「去配置图床」两处，以及图片空间关着时的 handleLostImageClick`, () => {
    const copy = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    expect(copy).toContain("action: { label: `去配置图床`, onClick: () => uiStore.openUploadImgDialog(`mp`) }")
    expect(copy).toContain("action: { label: `去配置图床`, onClick: () => uiStore.toggleShowUploadImgDialog(true) }")
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    expect(header).toMatch(/assetLibraryEnabled[\s\S]{0,200}openAssetsPage[\s\S]{0,200}toggleShowUploadImgDialog\(true\)/)
  })

  it(`对话框本身和它的懒加载没删；打开动作（ui store）也没删，补救入口要用`, () => {
    expect(readSource(`apps/web/src/components/editor/UploadImgDialog.vue`).length).toBeGreaterThan(100)
    expect(readSource(`apps/web/src/views/lazy-dialogs.ts`)).toContain(`loadUploadImgDialog`)
    expect(readSource(`apps/web/src/stores/ui.ts`)).toContain(`function openUploadImgDialog`)
  })
})
