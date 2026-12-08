import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`编辑工作流`, () => {
  it(`弹窗内容把额外属性转发到真实内容节点`, () => {
    const dialog = readSource(`apps/web/src/components/ui/dialog/DialogContent.vue`)

    expect(dialog).toContain(`defineOptions({ inheritAttrs: false })`)
    expect(dialog).toContain(`const attrs = useAttrs()`)
    expect(dialog).toContain(`v-bind="{ ...attrs, ...forwarded }"`)
  })

  it(`编辑现有板块时字段和字号直接同步到正文`, () => {
    const source = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)

    expect(source).toContain(`function updateField(`)
    expect(source).toContain(`function persistEditingBlock(`)
    expect(source).toContain(`schedulePersist`)
    expect(source).toContain(`replaceRange`)
    expect(source).toContain(`composeHistory`)
    expect(source).toContain(`armBlockFieldEditJoin`)
    expect(source).toContain(`isOpenRightSlider`)
    const editorStore = readSource(`apps/web/src/stores/editor.ts`)
    expect(editorStore).toContain(`isolateHistory`)
    expect(editorStore).toContain(`undoAction`)
    expect(editorStore).not.toContain(`from '@codemirror/commands'`)
    expect(source).not.toContain(`更新到正文`)
  })

  it(`本地文件夹是导入源，编辑器不写回原文件`, () => {
    const panel = readSource(`apps/web/src/components/editor/FolderSourcePanel.vue`)
    const store = readSource(`apps/web/src/stores/folderSource.ts`)
    const sync = readSource(`apps/web/src/composables/useDraftFileSync.ts`)

    expect(panel).toContain(`draftFileSyncKey`)
    expect(panel).toContain(`全部写出`)
    expect(panel).toContain(`不会写回原文件`)
    expect(panel).toContain(`稿子存在浏览器里，清缓存会丢`)
    expect(panel).not.toContain(`localhost:5173/mobi/`)
    expect(panel).not.toContain(`同步`)
    expect(store).toContain("mode: `readwrite`")
    expect(store).toContain(`createWritable`)
    expect(store).toContain(`writeFile,`)
    expect(store).toContain(`typeof mostRecent.handle.queryPermission`)
    expect(store).toContain(`loadDirectoryChildren`)
    expect(store).toContain(`void saveFolderHandle({`)
    expect(store).not.toContain(`getDesktopBridge`)
    expect(store).not.toContain(`loadNativeFileTree`)
    expect(sync).toContain(`exportAllPostsToFolder`)
    expect(sync).toContain(`importedFrom`)
    expect(sync).toContain(`不写回原文件`)
    expect(sync).toContain(`unarchiveFile`)
    expect(sync).not.toContain(`writeBoundPost`)
    expect(sync).not.toContain(`watchDebounced`)
    expect(sync).not.toContain(`three-way`)
  })

  it(`插入动作位于内容工具栏，文件菜单不再单独放最近图片`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    const fileMenu = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    const settingsMenu = readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)
    const header = readSource(`apps/web/src/components/shell/MoreMenu.vue`)

    expect(toolbar).toContain(`插入图片`)
    expect(toolbar).toContain(`插入表格`)
    expect(toolbar).toContain(`公众号名片`)
    expect(toolbar).not.toContain(`批量图片`)
    expect(toolbar).not.toContain(`图片链接`)
    expect(fileMenu).not.toContain(`最近使用的图片`)
    expect(settingsMenu).toContain(`图床配置`)
    expect(settingsMenu).not.toContain(`排版样式`)
    expect(header).toContain(`<SettingsDropdown`)
    expect(header).not.toContain(`<InsertDropdown`)
  })

  it(`图床设置不再包含上传入口`, () => {
    const settings = readSource(`apps/web/src/components/editor/UploadImgDialog.vue`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

    expect(settings).toContain(`<DialogTitle>图床设置</DialogTitle>`)
    expect(settings).not.toContain(`<TabsTrigger value="upload"`)
    expect(settings).not.toContain(`点击上传`)
    expect(settings).not.toContain(`isDesktopRuntime`)
    expect(settings).not.toContain(`isDesktopApp`)
    expect(settings).not.toContain(`桌面版由本机直接转发`)
    expect(settings).toContain(`return !isPluginMode && !isCfWorkers`)
    expect(editor).not.toContain(`@upload-image="uploadImage"`)
  })

  it(`工具栏只保留一个插图入口，对话框内再切换模式`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    const quickInsert = readSource(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)

    expect(toolbar).toContain("openQuickInsert(`single`)")
    expect(toolbar).not.toContain("openQuickInsert(`batch`)")
    expect(toolbar).not.toContain("openQuickInsert(`link`)")
    expect(quickInsert).not.toContain(`<Tabs v-model="activeTab"`)
    expect(quickInsert).toContain(`activeTab === 'single'`)
    expect(quickInsert).toContain(`:multiple="activeTab === 'batch'"`)
    expect(quickInsert).toContain(`id: \`batch\``)
    expect(quickInsert).toContain(`id: \`link\``)
  })

  it(`预览中的普通图片和图文排版复用板块删除浮层`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

    expect(editor).toContain(`[data-src-kind="image"]`)
    expect(editor).toContain(`section.md-media-block`)
    expect(editor).toContain(`resolveMarkdownSourceRange(current, sourceKind, sourceOrdinal)`)
    expect(editor).toContain(`parseMediaLayoutBlocks(current)`)
  })

  it(`稿子桌面栏可以直接收起`, () => {
    const posts = readSource(`apps/web/src/components/editor/post-slider/index.vue`)

    expect(posts).toContain(`PanelLeftClose`)
    expect(posts).toContain(`收起稿子`)
    expect(posts).not.toContain(`内容` + `管理`)
    expect(posts).toContain(`@click="isOpenPostSlider = false"`)
  })

  it(`文件菜单不再展示正文模板入口`, () => {
    const fileMenu = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)

    expect(fileMenu).not.toContain(`正文模板`)
    expect(fileMenu).not.toContain(`openTemplateDialog`)
  })

  it(`内容工具栏永远一行，窄栏时把图片和表格收进「更多」，不换行也不横滑`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)

    expect(toolbar).not.toContain(`文字工具`)
    expect(toolbar).not.toContain(`先选中文字，再点格式`)
    expect(toolbar).not.toContain(`markdown-toolbar__lead`)
    expect(toolbar).toContain(`flex-wrap: nowrap`)
    expect(toolbar).not.toContain(`flex-wrap: wrap`)
    expect(toolbar).toContain(`aria-label="更多格式"`)
    // 不能给工具条自己设 container-type，否则它的宽度不再跟内容走，会塌成一条
    expect(toolbar).not.toContain(`container-type`)
    expect(toolbar).not.toContain(`overflow-x: auto`)
  })

  it(`板块库不占顶栏和第二栏，入口在预览上方`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const editMenu = readSource(`apps/web/src/components/editor/editor-header/EditDropdown.vue`)

    expect(header).not.toContain(`板块库`)
    expect(readSource(`apps/web/src/views/PublishView.vue`)).toContain(`复制到公众号`)
    expect(header).not.toContain(`简洁`)
    expect(header).not.toContain(`专业`)
    // 排版页预览头只留手机/电脑，「换样子」入口在更多 → 编辑菜单里
    expect(editor).not.toContain(`toggleLooksLibrary`)
    expect(editor).toContain(`showLibraryColumn`)
    expect(editor).not.toContain(`id="block-rail"`)
    expect(editor).not.toContain(`WorkspaceDrawer`)
    expect(editor).not.toContain(`readingTimeLabel`)
    expect(editor).not.toContain(`currentPostUpdateLabel`)
    expect(editMenu).toContain(`换样子`)
  })

  it(`编辑区、样式区和板块库顶部只保留必要信息`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const styles = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)
    const blocks = readSource(`apps/web/src/components/editor/ImageLayoutWorkspace.vue`)

    expect(editor).not.toContain(`viewModeLabel`)
    expect(styles).not.toContain(`在右侧预览里点任意文字、图片或代码`)
    expect(blocks).not.toContain(`选样式、填内容，像拼积木一样组合公众号排版。`)
    expect(blocks).not.toContain(`独立配色`)
  })

  it(`板块列表保持原位并把当前板块编辑器送到右侧检查器`, () => {
    const workspace = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)
    const styles = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)
    const uiStore = readSource(`apps/web/src/stores/ui.ts`)

    expect(workspace).toContain("mode?: `library` | `inspector`")
    expect(workspace).toContain(`v-if="mode === 'library'"`)
    expect(workspace).toContain(`uiStore.openBlockInspector()`)
    expect(styles).toContain(`当前组件`)
    expect(styles).toContain(`全局样式`)
    expect(styles).toContain(`id="block-inspector-slot"`)
    expect(styles).toContain(`mode="inspector"`)
    expect(uiStore).toContain(`function openBlockInspector()`)
    expect(uiStore).toContain(`isOpenRightSlider.value = true`)
    expect(uiStore).not.toContain(`isSimpleWorkspace.value && isOpenRightSlider.value`)
    expect(styles).toContain(`activePanel.value = \`component\``)
    expect(styles).toContain(`.block-inspector-slot`)
    expect(workspace).toContain(`font-family: inherit`)
    expect(readSource(`packages/shared/src/configs/theme-css/base.css`)).toContain(`#output section`)
    expect(readSource(`packages/shared/src/configs/theme-css/base.css`)).not.toMatch(/^section,\s*$/m)
  })

  it(`点预览组件保持选中，折叠时不弹面板`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

    expect(editor).not.toContain(`uiStore.openBlockInspector()`)
    expect(editor).toContain(`resolvePreviewLibraryFocus`)
    expect(editor).toContain(`不要取消选中`)
    expect(editor).not.toContain(`resolveStyleTarget`)
    expect(editor).not.toContain(`focusStyleGroup`)
  })

  it(`打开封面是为编辑而生`, () => {
    const splash = readSource(`apps/web/index.html`)

    expect(splash).toContain(`为编辑而生`)
    expect(splash).not.toContain(`<p class="app-splash__tagline">写完就能贴进公众号</p>`)
  })

  it(`新插入同款组件使用编辑器返回的精确范围`, () => {
    const editorStore = readSource(`apps/web/src/stores/editor.ts`)
    const workspace = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)

    expect(editorStore).toContain(`return { from: from + leading.length`)
    expect(editorStore).toContain(`const insertBlockAtEnd`)
    expect(workspace).toContain(`const insertedRange = editorStore.insertBlockAtEnd(markup, { preserveBlockSelection: true })`)
    expect(workspace).not.toContain(`nextContent.indexOf(markup)`)
  })

  it(`组件实时写回时保留当前检查器选择`, () => {
    const editorStore = readSource(`apps/web/src/stores/editor.ts`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const workspace = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)

    expect(editorStore).toContain(`Annotation.define<boolean>()`)
    expect(editorStore).toContain(`preserveBlockSelection?: boolean`)
    expect(editor).toContain(`transaction.annotation(blockSelectionTransaction)`)
    expect(workspace).toContain(`preserveBlockSelection: true`)
  })

  it(`主题库可直接切主题、支持悬停预览并保留推荐入口`, () => {
    // ThemeQuickBar.vue 已删（无人引用的死组件：预览头里那条「专栏/科技/教程…+更多」快捷条
    // 连同它的页面没有任何地方渲染过）。切主题现在统一走排版页左栏：
    // LayoutLeftSwitch 切「主题/组件」，ThemeLibraryPage 承担原来快捷条 + 更多面板的职责
    const leftSwitch = readSource(`apps/web/src/components/library/LayoutLeftSwitch.vue`)
    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)

    expect(leftSwitch).toContain(`主题`)
    expect(leftSwitch).toContain(`组件`)
    expect(page).toContain(`buildThemeLibrarySamples`)
    expect(page).toContain(`theme-sample`)
    expect(page).toContain(`commitTheme`)
    expect(page).toContain(`previewTheme`)
    expect(page).toContain(`@pointerenter`)
    expect(page).toContain(`@focus`)
    expect(page).toContain(`useThemeChange`)
    expect(page).toContain(`为这篇推荐`)
  })

  it(`自动排版位于内容工具栏末位并通过单事务更新整篇`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)

    expect(toolbar).toContain(`autoFormatContent`)
    expect(toolbar).toContain(`createAutoFormatTransaction`)
    expect(toolbar).toContain(`aria-label="自动排版"`)
    expect(toolbar).toContain(`title="自动排版"`)
    expect(toolbar).toContain(`markdown-toolbar__button:focus-visible`)
    expect(toolbar.indexOf(`@click="autoFormatContent"`)).toBeGreaterThan(toolbar.indexOf(`v-for="item in blockGroup"`))
    expect(toolbar).not.toContain(`fetch(`)
  })

  it(`切回专业会打开样式面板，文件菜单写明文件夹不可用的原因`, () => {
    const uiStore = readSource(`apps/web/src/stores/ui.ts`)
    const files = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    const styles = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)
    const insert = readSource(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    const html = readSource(`apps/web/index.html`)
    const dialog = readSource(`apps/web/src/components/ui/dialog/DialogContent.vue`)
    const robots = readSource(`apps/web/public/robots.txt`)
    const sitemap = readSource(`apps/web/public/sitemap.xml`)
    const redirects = readSource(`apps/web/public/_redirects`)

    expect(uiStore).toContain(`isOpenRightSlider.value = true`)
    expect(uiStore).not.toContain(`setWorkspaceMode`)
    expect(files).toContain(`打开文件夹`)
    expect(files).toContain(`导入 Markdown`)
    expect(files).toContain(`:disabled="openFolderDisabled"`)
    expect(styles).toContain(`grid-cols-2`)
    expect(insert).toContain(`还没选图床`)
    expect(html).not.toContain(`user-scalable=no`)
    expect(dialog).toContain(`>关闭<`)
    expect(robots).not.toContain(`Sitemap:`)
    expect(sitemap).not.toContain(`<loc>`)
    expect(redirects).not.toContain(`/*`)
  })

  it(`号、历史和当前组件不再串稿`, () => {
    const settings = readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)
    const profiles = readSource(`apps/web/src/stores/accountProfile.ts`)
    const posts = readSource(`apps/web/src/components/editor/post-slider/index.vue`)
    const styles = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)

    expect(settings).toContain(`会切到新号并新建一篇「未命名」`)
    expect(settings).not.toContain(`profileStore.createProfile()`)
    expect(profiles).toContain(`if (resolved !== currentProfileId.value) {\n      return`)
    expect(posts).toContain(`belongsToCurrentProfile`)
    expect(posts).toContain(`post.profileId === currentProfileId.value`)
    expect(posts).not.toContain(`!post.profileId ||`)
    expect(posts).toContain(`没有改当前这篇`)
    expect(styles).not.toContain(`COMPONENT`)
    expect(styles).not.toContain(`从板块库选择一个组件`)
    expect(styles).toContain(`blockSelection && activePanel === 'component'`)
  })

  it(`390 关栏、文件夹标题、查找和导出按验收收口`, () => {
    const app = readSource(`apps/web/src/App.vue`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const sync = readSource(`apps/web/src/composables/useDraftFileSync.ts`)
    const search = readSource(`apps/web/src/components/ui/search-tab/SearchTab.vue`)
    const exportStore = readSource(`apps/web/src/stores/export.ts`)
    const pdf = readSource(`apps/web/src/utils/index.ts`)
    const edit = readSource(`apps/web/src/components/editor/editor-header/EditDropdown.vue`)
    const templates = readSource(`apps/web/src/components/editor/TemplateDialog.vue`)
    const menu = readSource(`apps/web/src/components/editor/EditorContextMenu.vue`)
    const logo = readSource(`apps/web/src/components/editor/MpAccountConfigDialog.vue`)

    expect(app).toContain(`width: 100%`)
    expect(app).toContain(`overflow-x: hidden`)
    expect(app).not.toContain(`width: 100vw`)
    // 文章列表侧栏入口退场（config/retired-features.ts）：渲染条件多了一层开关
    expect(editor).toContain(`PostSlider v-if="!isFeatureRetired('postsPanel') && isOpenPostSlider"`)
    expect(editor).toContain(`handlePreviewContextMenu`)
    expect(sync).toContain(`titleFromImportedMarkdown`)
    expect(sync).not.toMatch(/if \(existing\)[\s\S]{0,400}renamePost/)
    expect(sync).not.toMatch(/if \(existing\)[\s\S]{0,400}renamePost/)
    expect(search).toContain(`findPlainMatches`)
    expect(search).toContain(`regexFlags`)
    expect(exportStore).toContain(`#111111`)
    expect(exportStore).toContain(`已下载 PNG`)
    expect(pdf).toContain(`afterprint`)
    expect(edit).toContain(`undoEdit`)
    expect(readSource(`apps/web/src/stores/editor.ts`)).toContain(`undoAction`)
    expect(templates).toContain(`用模板替换当前正文？`)
    expect(menu).toContain(`当前正文会被默认示例替换`)
    expect(logo).toContain(`value?.trim() ? value.trim() : undefined`)
  })

  it(`编辑器宿主晚出现或被分栏换掉时，会重新挂到当前节点`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const host = readSource(`apps/web/src/utils/editor-host.ts`)
    expect(editor).toContain(`function attachEditorToHost`)
    expect(editor).toContain(`function ensureEditorAttached`)
    expect(editor).toContain(`function resolveEditorHost`)
    expect(editor).toMatch(/watch\(\s*\[editorRef,\s*viewMode,\s*showStyleRail,\s*showPostRail,\s*showFolderRail,\s*showLibraryColumn\]/)
    // 分栏组不能再用「栏有没有开」当 key：切写页 / 排版页会把编辑器和整篇预览整个拆掉重建，这是切换卡顿的根源
    expect(editor).not.toContain(`inner-\${showStyleRail}`)
    expect(editor).not.toContain(`outer-\${showPostRail}`)
    expect(editor).toContain(`attachOrReparentEditor`)
    expect(editor).toContain(`resolveLiveEditorHost`)
    expect(editor).toContain(`markRaw(`)
    expect(editor).toContain(`shallowRef<EditorView`)
    expect(host).toContain(`instanceof HTMLDivElement`)
    expect(host).toContain(`isConnected`)
    expect(host).toContain(`host.appendChild(viewDom)`)
  })
})
