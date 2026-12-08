import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

describe(`素材入口和左栏`, () => {
  const header = read(`apps/web/src/components/shell/AppHeader.vue`)
  const ui = read(`apps/web/src/stores/ui.ts`)
  const drafts = read(`apps/web/src/views/DraftsView.vue`)
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`顶栏「素材」直达素材管理页，不再弹侧栏（桌面）`, () => {
    expect(header).toContain(`uiStore.openAssetsPage()`)
    expect(header).not.toContain(`uiStore.openAssetsDrawer()`)
    expect(header).toContain(`<AssetsDrawer v-if="isMobile" />`)
    expect(ui).toContain(`function openAssetsPage`)
    expect(ui).toContain("step.value = `drafts`")
  })

  it(`素材管理页按我的图片、组件库、主题分区`, () => {
    // 桌面导航（DraftsNav）和手机分类条都按这三个分区挑；左栏条目随之搬进了 DraftsNav
    const nav = read(`apps/web/src/components/drafts/DraftsNav.vue`)
    for (const section of [`images`, `components`, `themes`]) {
      expect(nav).toContain(`sectionItem(\`${section}\``)
      expect(drafts).toContain(`pickSection(\`${section}\`)`)
    }
    expect(drafts).toContain(`<MyImagesPage v-if="section === 'images'" />`)
  })

  it(`写页不再有主题、组件列；排版页左栏有主题/组件切换`, () => {
    // 窄桌面档的排版页改用细栏 + 抽屉（LayoutNarrow），不占左栏
    expect(editor).toContain("(step.value === `layout` && !layoutNarrow.value) || (step.value === `write` && !isLibraryCollapsed.value && WRITE_ONLY_PAGES.includes(libraryPage.value))")
    for (const page of [`ThemeLibraryPage`, `BlockLibraryPage`, `ImageLibraryPage`])
      expect(read(`apps/web/src/components/library/${page}.vue`)).toContain(`<LayoutLeftSwitch />`)
    const sw = read(`apps/web/src/components/library/LayoutLeftSwitch.vue`)
    expect(sw).toContain(`openLibraryPage('theme')`)
    expect(sw).toContain(`openLibraryPage(lastComponentPage)`)
  })

  it(`写页插图对话框有「我的图片」页签`, () => {
    const dialog = read(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    expect(dialog).toContain("id: `mine` as const, label: `我的图片`")
  })
})

describe(`「更多」拆开后的位置`, () => {
  it(`桌面顶栏没有「更多」菜单，只有深浅外观和帮助两个独立按钮`, () => {
    const header = read(`apps/web/src/components/shell/AppHeader.vue`)
    expect(header.split(`<MoreMenu`).length - 1).toBe(1) // 只剩手机顶栏那一处
    expect(header).toContain(`<HeaderUtilities v-if="!isMobile" />`)
    const util = read(`apps/web/src/components/shell/HeaderUtilities.vue`)
    for (const text of [`Markdown 语法课`, `反馈`, `关于`, `toggleDark`])
      expect(util).toContain(text)
  })

  it(`编辑类动作在写页稿名下，导出和复制格式在发布页，导入在稿子库`, () => {
    const tools = read(`apps/web/src/components/editor/EditorTools.vue`)
    for (const label of [`撤销`, `重做`, `查找`, `替换`, `目录`])
      expect(tools).toContain(`aria-label="${label}"`)
    const publish = read(`apps/web/src/views/PublishView.vue`)
    for (const text of [`PDF 文档`, `网页（无样式）`, `复制成其他格式`])
      expect(publish).toContain(text)
    const drafts = read(`apps/web/src/views/DraftsView.vue`)
    expect(drafts).toContain(`导入 Markdown`)
    expect(drafts).toContain(`打开文件夹`)
  })
})

describe(`稿子库和素材管理页能返回`, () => {
  it(`顶栏有返回按钮，回到进来之前的那一步，Esc 也行`, () => {
    const header = read(`apps/web/src/components/shell/AppHeader.vue`)
    expect(header).toContain(`uiStore.leaveDrafts()`)
    expect(header).toContain(`aria-label="返回"`)
    expect(header).toContain("event.key === `Escape` && step.value === `drafts`")
    const ui = read(`apps/web/src/stores/ui.ts`)
    expect(ui).toContain(`function leaveDrafts`)
    expect(ui).toContain(`returnStep.value = previous`)
  })

  it(`推送表单展开时复制和导出挪到左边清单下面`, () => {
    const publish = read(`apps/web/src/views/PublishView.vue`)
    expect(publish).toContain(`:class="{ 'is-composing': composing }"`)
    expect(publish).toContain(`.is-composing .pg-copy`)
    expect(publish).toContain(`grid-row: 1 / span 4`)
  })
})
