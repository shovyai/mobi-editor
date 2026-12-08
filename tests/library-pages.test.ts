import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  toggleFavoriteBlockPreset,
  toggleFavoriteImageLayout,
} from '@/utils/account-profile'
import { blockCategories } from '@/utils/blocks/registry'
import { mediaLayoutFamilyLabels, mediaLayoutPresets } from '@/utils/image-layouts'
import {
  buildRecentPageItems,
  collectRecentActivities,
  countBlocksByCategory,
  countImageLayoutsByFamily,
  discardLegacyWorkspaceMode,
  filterBlockLibrary,
  filterImageLibrary,
  RECENT_PAGE_LIMIT,
  rememberLibraryActivity,
  resolveLooksLibraryOpen,
  resolvePreviewLibraryFocus,
  WORKSPACE_MODE_STORAGE_KEYS,
} from '@/utils/library'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

function sourceExists(path: string) {
  return existsSync(resolve(process.cwd(), path))
}

describe(`板块页`, () => {
  it(`7 类页签数量之和等于可见的 90 个（定义共 144，其中 54 个已退场只藏入口）`, () => {
    const counts = countBlocksByCategory()
    expect(counts).toHaveLength(7)
    expect(blockCategories).toHaveLength(7)
    const sum = counts.reduce((total, item) => total + item.count, 0)
    expect(sum).toBe(144 - 54)
    expect(blockCategories.reduce((total, item) => total + item.presets.length, 0)).toBe(144)
  })

  it(`搜索 cue 命中「步骤」`, () => {
    const headingHits = filterBlockLibrary({ category: `heading`, query: `步骤`, sub: `all` })
    expect(headingHits.some(item => item.id === `heading-number-seal`)).toBe(true)
    expect(headingHits.every(item =>
      item.name.includes(`步骤`) || item.description.includes(`步骤`) || item.cue.includes(`步骤`),
    )).toBe(true)

    const cardHits = filterBlockLibrary({ category: `card`, query: `步骤`, sub: `all` })
    expect(cardHits.map(item => item.id)).toContain(`card-step-marker`)
  })

  it(`点卡走 blockTrial.applyPreset，source 为 library`, () => {
    const page = readSource(`apps/web/src/components/library/BlockLibraryPage.vue`)
    const trial = readSource(`apps/web/src/stores/blockTrial.ts`)

    expect(page).toContain(`blockTrialStore.applyPreset`)
    expect(page).toContain(`source: \`library\``)
    expect(trial).toContain(`function applyPreset(`)
    expect(trial).toContain(`options.source ?? \`library\``)
  })
})

describe(`图页`, () => {
  it(`32 个图排版按 family 分组，计数之和为 32`, () => {
    expect(mediaLayoutPresets).toHaveLength(32)
    const groups = countImageLayoutsByFamily()
    expect(groups.map(item => item.id)).toEqual([`quiet`, `focus`, `contrast`, `editorial`])
    expect(groups.every(item => item.label === mediaLayoutFamilyLabels[item.id])).toBe(true)
    expect(groups.reduce((total, item) => total + item.count, 0)).toBe(32)
    expect(groups.every(item => item.count > 0)).toBe(true)
  })

  it(`搜名称能筛到对应排版`, () => {
    const hits = filterImageLibrary({ query: `留白头图`, sub: `all` })
    expect(hits.map(item => item.id)).toEqual([`hero-image`])
  })
})

describe(`最近页`, () => {
  it(`混排按时间倒序，上限 24，同类去重`, () => {
    const items = [
      { kind: `theme` as const, id: `ink`, at: 1, via: `recent` as const },
      { kind: `block` as const, id: `heading-signal-banner`, at: 2, via: `recent` as const },
      { kind: `theme` as const, id: `blueprint`, at: 3, via: `recent` as const },
      { kind: `block` as const, id: `quote-paper-card`, at: 4, via: `recent` as const },
      { kind: `image` as const, id: `hero-image`, at: 5, via: `favorite` as const },
      { kind: `theme` as const, id: `ink`, at: 6, via: `favorite` as const },
    ]

    const mixed = collectRecentActivities({ activities: items })
    expect(mixed).toEqual(buildRecentPageItems(items))
    expect(mixed.map(item => `${item.kind}:${item.id}`)).toEqual([
      `theme:ink`,
      `image:hero-image`,
      `block:quote-paper-card`,
      `theme:blueprint`,
      `block:heading-signal-banner`,
    ])
    expect(mixed).toHaveLength(5)

    let many = [] as ReturnType<typeof rememberLibraryActivity>
    for (let index = 0; index < 30; index += 1)
      many = rememberLibraryActivity(many, { kind: `block`, id: `p-${index}`, via: `recent`, at: index + 1 })

    expect(buildRecentPageItems(many)).toHaveLength(RECENT_PAGE_LIMIT)
    expect(buildRecentPageItems(many)[0]?.id).toBe(`p-29`)
  })

  it(`最近页标题是最近，号页不看 showSwitcher`, () => {
    const recent = readSource(`apps/web/src/components/library/RecentPage.vue`)
    const profile = readSource(`apps/web/src/components/library/ProfilePage.vue`)
    const menu = readSource(`apps/web/src/components/editor/AccountProfileMenu.vue`)

    expect(recent).toContain(`<h2>最近</h2>`)
    expect(profile).toContain(`class="library-column profile-page"`)
    expect(profile).toContain(`<h2>我的号</h2>`)
    expect(profile).toContain(`一个号记住主题、字号、主题色、图床和外链引用。存在本机，不联网。`)
    expect(profile).not.toContain(`showSwitcher`)
    expect(menu).toContain(`管理号…`)
    expect(menu).not.toContain(`导出号配置`)
    expect(readSource(`apps/web/src/components/editor/AccountProfileImportDialog.vue`)).toContain(`data-account-profile-import-dialog`)
  })

  it(`收藏图排版写入 favoriteImageLayouts`, () => {
    const added = toggleFavoriteImageLayout([], `hero-image`)
    expect(added).toEqual([`hero-image`])
    expect(toggleFavoriteImageLayout(added, `hero-image`)).toEqual([])
    expect(toggleFavoriteBlockPreset([], `heading-signal-banner`)).toEqual([`heading-signal-banner`])
  })
})

describe(`点选联动`, () => {
  it(`库列展开则切到对应页和类，折叠则不动`, () => {
    expect(resolvePreviewLibraryFocus({
      libraryCollapsed: true,
      kind: `block`,
      category: `heading`,
    })).toEqual({ action: `none` })

    expect(resolvePreviewLibraryFocus({
      libraryCollapsed: false,
      kind: `block`,
      category: `heading`,
    })).toEqual({ action: `switch`, page: `block`, category: `heading` })

    // 图文排版入口退场（config/retired-features.ts）：点图片不再把库列切到图排版页
    expect(resolvePreviewLibraryFocus({
      libraryCollapsed: false,
      kind: `image`,
    })).toEqual({ action: `none` })

    expect(resolvePreviewLibraryFocus({
      libraryCollapsed: true,
      kind: `image`,
    })).toEqual({ action: `none` })
  })

  it(`预览点选不再自动打开检查器或抽屉`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`resolvePreviewLibraryFocus`)
    expect(editor).not.toContain(`uiStore.openBlockInspector()`)
    expect(editor).not.toContain(`WorkspaceDrawer`)
  })
})

describe(`单模式`, () => {
  it(`isMobileWorkspace 只由 isMobile 派生`, () => {
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(ui).toContain(`const isMobileWorkspace = computed(() => isMobile.value)`)
    expect(ui).not.toContain(`isSimpleWorkspace`)
    expect(ui).not.toContain(`setWorkspaceMode`)
    expect(ui).not.toContain(`setWorkspaceMode`)
    expect(ui).not.toContain(`trackEvent(\`workspace_mode\``)
  })

  it(`老 localStorage 模式值被丢弃`, () => {
    const values = new Map<string, string>([
      [WORKSPACE_MODE_STORAGE_KEYS.mode, JSON.stringify(`professional`)],
      [WORKSPACE_MODE_STORAGE_KEYS.chosen, JSON.stringify(true)],
    ])
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => {
        values.delete(key)
      },
    }

    discardLegacyWorkspaceMode(storage)
    expect(storage.getItem(WORKSPACE_MODE_STORAGE_KEYS.mode)).toBeNull()
    expect(storage.getItem(WORKSPACE_MODE_STORAGE_KEYS.chosen)).toBeNull()

    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(ui).toContain(`discardLegacyWorkspaceMode`)
  })

  it(`顶栏没有简洁 / 专业，工作区引导已删`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    expect(header).not.toContain(`简洁`)
    expect(header).not.toContain(`专业`)
    expect(header).not.toContain(`setWorkspaceMode`)
    expect(sourceExists(`apps/web/src/components/editor/WorkspaceModeGuide.vue`)).toBe(false)
    expect(sourceExists(`apps/web/src/components/editor/WorkspaceDrawer.vue`)).toBe(false)
  })
})

describe(`换样子`, () => {
  it(`桌面展开库列到板块页；手机的图文排版对话框入口已退场，恢复开关后才是对话框`, () => {
    expect(resolveLooksLibraryOpen(false)).toEqual({ action: `library`, page: `block` })
    expect(resolveLooksLibraryOpen(true)).toEqual({ action: `none` })
    expect(resolveLooksLibraryOpen(true, false)).toEqual({ action: `dialog` })

    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(editor).toContain(`ImageLayoutDialog`)
    expect(ui).toContain(`function toggleLooksLibrary`)
  })
})

describe(`库页懒加载`, () => {
  // 五个库页（主题/板块/图/最近/我的号）首屏都不渲染，只在用户展开库列或打开手机抽屉时才用到，
  // 不该再被首屏入口静态 import —— 换成 lazy-dialogs.ts 的 createAsyncPanel + load*，
  // 和 PostSlider / FolderSourcePanel 用的是同一套异步 chunk 机制。
  const LIBRARY_PAGE_FILES = [
    `ThemeLibraryPage`,
    `BlockLibraryPage`,
    `ImageLibraryPage`,
    `RecentPage`,
    `ProfilePage`,
  ]

  it(`lazy-dialogs.ts 给五个库页都定义了 loader，并进同一份空闲预取列表`, () => {
    const lazyDialogs = readSource(`apps/web/src/views/lazy-dialogs.ts`)
    for (const name of LIBRARY_PAGE_FILES) {
      expect(lazyDialogs).toContain(`import('@/components/library/${name}.vue')`)
    }
    expect(lazyDialogs).toContain(`loadThemeLibraryPage`)
    expect(lazyDialogs).toContain(`loadBlockLibraryPage`)
    expect(lazyDialogs).toContain(`loadImageLibraryPage`)
    expect(lazyDialogs).toContain(`loadRecentPage`)
    expect(lazyDialogs).toContain(`loadProfilePage`)
  })

  it(`主入口（CodemirrorEditor.vue）不再静态 import 库页组件，改用 createAsyncPanel`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    for (const name of LIBRARY_PAGE_FILES) {
      expect(editor).not.toContain(`import ${name} from '@/components/library/${name}.vue'`)
    }
    expect(editor).toContain(`createAsyncPanel`)
    expect(editor).toContain(`loadThemeLibraryPage`)
    expect(editor).toContain(`loadBlockLibraryPage`)
    expect(editor).toContain(`loadImageLibraryPage`)
    expect(editor).toContain(`loadRecentPage`)
    expect(editor).toContain(`loadProfilePage`)
    // 用法本身不变：还是同一条 v-if / v-else-if 链，只是标签指向异步组件
    expect(editor).toContain(`<ThemeLibraryPage v-if=`)
    expect(editor).toContain(`<BlockLibraryPage v-else-if=`)
  })

  it(`窄桌面布局（LayoutNarrow.vue）的主题/板块/图三个库页也改成异步`, () => {
    const narrow = readSource(`apps/web/src/components/layout/LayoutNarrow.vue`)
    expect(narrow).not.toContain(`import ThemeLibraryPage from '@/components/library/ThemeLibraryPage.vue'`)
    expect(narrow).not.toContain(`import BlockLibraryPage from '@/components/library/BlockLibraryPage.vue'`)
    expect(narrow).not.toContain(`import ImageLibraryPage from '@/components/library/ImageLibraryPage.vue'`)
    expect(narrow).toContain(`createAsyncPanel`)
    expect(narrow).toContain(`loadThemeLibraryPage`)
    expect(narrow).toContain(`loadBlockLibraryPage`)
    expect(narrow).toContain(`loadImageLibraryPage`)
  })
})
