import type { Ref } from 'vue'
import type { FeedbackPreset } from '@/utils/feedback'
import type { LibraryPage } from '@/utils/library'
import type { PreviewDevice, PreviewDual } from '@/utils/preview-device'
import type { AppStep } from '@/utils/route'
import { nextTick } from 'vue'
import { isFeatureRetired } from '@/config/retired-features'
import { addPrefix } from '@/utils'
import {
  discardLegacyWorkspaceMode,
  LIBRARY_COLLAPSED_KEY,
  resolveLibraryPage,
  resolveLooksLibraryOpen,
  resolvePreviewLibraryFocus,
} from '@/utils/library'
import { DEFAULT_PREVIEW_DEVICE, nextPreviewDevice, normalizePreviewDevice, normalizePreviewDual } from '@/utils/preview-device'
import { store } from '@/utils/storage'
import { trackEvent } from '@/utils/telemetry'
import { collapseSplitForNarrow } from '@/utils/view-mode-memory'

/** 稿子 / 文件夹 / 样式这些辅助面板 */
export type AuxPanel = 'posts' | 'folder' | 'style'
export type AssetsSection = 'images' | 'components' | 'themes'
export type DraftsSection = 'all' | 'favorite' | 'trash' | AssetsSection

/**
 * UI 状态 Store
 * 负责管理全局 UI 状态，包括深色模式、侧边栏、对话框等
 */
export const useUIStore = defineStore(`ui`, () => {
  discardLegacyWorkspaceMode()

  // ==================== 全局 UI 状态 ====================
  const mobileKeyboardInset = ref(0)
  const isMobileKeyboardOpen = computed(() => mobileKeyboardInset.value > 0)
  const hasFocusedEditable = ref(false)
  const mobileViewportBaselineHeight = ref(0)

  // 是否开启深色模式
  const isDark = useDark()
  const toggleDark = useToggle(isDark)

  // 是否在左侧编辑
  const isEditOnLeft = store.reactive(`isEditOnLeft`, true)
  const toggleEditOnLeft = useToggle(isEditOnLeft)

  // 是否打开右侧滑块
  const isOpenRightSlider = store.reactive(addPrefix(`is_open_right_slider`), false)

  // 是否打开文章列表滑块
  const isOpenPostSlider = store.reactive(addPrefix(`is_open_post_slider`), false)

  // 是否打开本地文件夹面板
  const isOpenFolderPanel = store.reactive(addPrefix(`is_open_folder_panel`), false)

  watch(() => isFeatureRetired(`postsPanel`), (retired) => {
    if (retired)
      isOpenPostSlider.value = false
  }, { immediate: true })
  watch(() => isFeatureRetired(`folderPanel`), (retired) => {
    if (retired)
      isOpenFolderPanel.value = false
  }, { immediate: true })
  const isShowFeatureSettingsDialog = ref(false)

  // 是否为移动端
  const isMobile = ref(false)
  if (typeof window !== `undefined`)
    isMobile.value = window.innerWidth <= 768

  // 写 / 排版 / 发布 / 稿子库。不进本地存储：没哈希时每次打开都是写。
  const step = ref<AppStep>(`write`)
  const draftsDrawerOpen = ref(false)
  const assetsDrawerOpen = ref(false)
  // 稿子库页：搜索词（顶栏的搜索框写它）和当前分区
  const draftsQuery = ref(``)
  const draftsSection = ref<DraftsSection>(`all`)

  // 进稿子库 / 素材管理页之前在哪一步，返回时回到那里
  const returnStep = ref<AppStep>(`write`)
  watch(step, (value, previous) => {
    if (value === `drafts` && previous && previous !== `drafts`)
      returnStep.value = previous
  })

  function leaveDrafts() {
    step.value = returnStep.value === `drafts` ? `write` : returnStep.value
  }

  // 素材入口：直接进素材管理页（稿子库那一页的素材分区），不再弹侧栏
  function openAssetsPage(section: AssetsSection = `images`) {
    closeDrawers()
    draftsSection.value = section
    step.value = `drafts`
  }

  function openDraftsDrawer() {
    assetsDrawerOpen.value = false
    draftsDrawerOpen.value = !draftsDrawerOpen.value
  }

  function openAssetsDrawer() {
    draftsDrawerOpen.value = false
    assetsDrawerOpen.value = !assetsDrawerOpen.value
  }

  function showDraftsDrawer() {
    assetsDrawerOpen.value = false
    draftsDrawerOpen.value = true
  }

  function showAssetsDrawer() {
    draftsDrawerOpen.value = false
    assetsDrawerOpen.value = true
  }

  function closeDrawers() {
    draftsDrawerOpen.value = false
    assetsDrawerOpen.value = false
  }

  function toggleMobileLibrary() {
    if (draftsDrawerOpen.value || assetsDrawerOpen.value)
      closeDrawers()
    else
      showDraftsDrawer()
  }

  // 视图模式（用户偏好，落盘）：edit（纯编辑）| split（双屏）| preview（纯预览）
  const viewModePreference = store.reactive<'edit' | 'split' | 'preview'>(`viewMode`, `split`)
  // 纯编辑是窗口太窄时自动收的（不是用户点的）：窗口再变宽时据此把双屏还回去
  const viewModeAutoCollapsed = store.reactive<boolean>(`viewModeAutoCollapsed`, false)
  // AI 整篇改写并排对照期间临时收起预览：只影响界面显示，不落盘，关掉对照或刷新页面都不会带着它
  const viewModeCompareOverride = ref<'edit' | null>(null)
  // 界面实际该显示的模式：对照顶在上面时看它，否则看用户偏好
  const viewMode = computed(() => viewModeCompareOverride.value ?? viewModePreference.value)

  /** 程序切换（进出排版页等）：不动「窗口收的」记号 */
  function setViewMode(mode: `edit` | `split` | `preview`) {
    viewModePreference.value = mode
  }

  /** 用户自己点的收起 / 展开：从此是用户的选择，窗口变宽不再替他改 */
  function setViewModeByUser(mode: `edit` | `split` | `preview`) {
    viewModePreference.value = mode
    viewModeAutoCollapsed.value = false
  }

  /** 窗口自动改预览模式（按宽度收起 / 恢复） */
  function applyAutoViewMode(next: { mode: `edit` | `split` | `preview`, autoCollapsed: boolean }) {
    viewModePreference.value = next.mode
    viewModeAutoCollapsed.value = next.autoCollapsed
  }

  /** AI 并排对照收起预览 / 还给用户：传 'edit' 顶住显示，传 null 还原成用户偏好 */
  function setViewModeCompareOverride(mode: `edit` | null) {
    viewModeCompareOverride.value = mode
  }

  // 预览设备：plain（普通，无外壳）| mobile（手机外壳）| desktop（电脑窗口）
  const previewDevice = store.reactive<PreviewDevice>(`previewDevice`, DEFAULT_PREVIEW_DEVICE)
  previewDevice.value = normalizePreviewDevice(previewDevice.value)

  // 宽屏档（1920 起）的双屏预览：用户没选过时自动双屏，点了普通 / 手机 / 电脑就关掉，点「双屏」再打开
  const previewDual = store.reactive<PreviewDual>(`previewDual`, `auto`)
  previewDual.value = normalizePreviewDual(previewDual.value)

  function setPreviewDevice(device: PreviewDevice) {
    previewDevice.value = normalizePreviewDevice(device)
    previewDual.value = `off`
  }

  function setPreviewDual(mode: PreviewDual) {
    previewDual.value = normalizePreviewDual(mode)
  }

  function togglePreviewDevice() {
    previewDevice.value = nextPreviewDevice(previewDevice.value)
    previewDual.value = `off`
  }

  // 是否固定显示浮动目录
  const isPinFloatingToc = store.reactive(addPrefix(`isPinFloatingToc`), false)
  const togglePinFloatingToc = useToggle(isPinFloatingToc)

  // 目录显示偏好（用户设置，落盘，存储键是原来的 isShowFloatingToc）：
  // 编辑栏够宽时表现为左侧目录面板，不够宽时表现为悬浮目录按钮；工具栏/设置菜单「目录」按钮切换的就是它
  const isOutlineShown = store.reactive(addPrefix(`isShowFloatingToc`), true)
  const toggleOutlineShown = useToggle(isOutlineShown)

  // 目录浮层是否展开：窄桌面工具栏按钮、手机悬浮圆按钮共用，只控制悬浮浮层本身的开合，不落盘（从未发布过）
  const isFloatingTocOpen = ref(false)
  const toggleFloatingTocOpen = useToggle(isFloatingTocOpen)

  // ==================== 对话框状态 ====================
  // 是否展示插入表格对话框
  const isShowInsertFormDialog = ref(false)
  const toggleShowInsertFormDialog = useToggle(isShowInsertFormDialog)

  // 是否展示插入公众号名片对话框
  const isShowInsertMpCardDialog = ref(false)
  const toggleShowInsertMpCardDialog = useToggle(isShowInsertMpCardDialog)

  // 是否展示上传图片对话框
  const isShowUploadImgDialog = ref(false)
  const toggleShowUploadImgDialog = useToggle(isShowUploadImgDialog)

  /** 打开插入图片对话框时希望直接定位到的页签（如 'mp' 公众号图床），用完即清 */
  const uploadImgDialogInitialTab = ref<string | null>(null)

  /**
   * 图片空间模式下这个对话框默认是「图片」面板；从设置里的「高级：自定义图床」进来时置位，
   * 改为显示图床设置。关闭时复位，下次从「我的图片」进入仍是图片面板
   */
  const uploadImgDialogHostSettings = ref(false)

  function openUploadImgDialog(tab?: string, options?: { hostSettings?: boolean }) {
    uploadImgDialogInitialTab.value = tab ?? null
    uploadImgDialogHostSettings.value = options?.hostSettings === true
    isShowUploadImgDialog.value = true
  }

  watch(isShowUploadImgDialog, (open) => {
    if (!open)
      uploadImgDialogHostSettings.value = false
  })

  // 是否展示图片排版对话框
  const isShowImageLayoutDialog = ref(false)
  const toggleShowImageLayoutDialog = useToggle(isShowImageLayoutDialog)

  // 是否展示导入 Markdown 对话框
  const isShowImportMdDialog = ref(false)
  const toggleShowImportMdDialog = useToggle(isShowImportMdDialog)
  /** 通过 URL 参数 open 打开时传入的待导入链接，对话框打开后会据此自动执行导入 */
  const importMdOpenUrl = ref<string | null>(null)

  // 是否展示模板管理对话框
  const isShowTemplateDialog = ref(false)
  const toggleShowTemplateDialog = useToggle(isShowTemplateDialog)
  // 模板弹窗下次打开时先看哪个页签；打开后由弹窗复位为内置模板
  const templateDialogTab = ref<'builtin' | 'mine'>(`builtin`)

  // 是否打开重置样式确认对话框
  const isOpenConfirmDialog = ref(false)

  // ==================== 应用内反馈 ====================
  /**
   * 反馈弹窗由顶栏渲染，但复制后的微提示、出错提示也要能把它叫出来，
   * 所以状态放在这里。preset 决定跳过第一步直接进正文。
   */
  const isShowFeedbackDialog = ref(false)
  const feedbackPreset = ref<FeedbackPreset>({ source: `button` })

  function openFeedback(preset: FeedbackPreset = { source: `button` }) {
    feedbackPreset.value = preset
    isShowFeedbackDialog.value = true
  }

  // 左侧库侧栏：图标导航常驻，库列默认为折叠。
  const libraryPage = ref<LibraryPage>(`theme`)
  watch(() => isFeatureRetired(`imageLayout`), (retired) => {
    if (retired && libraryPage.value === `image`)
      libraryPage.value = `block`
  })
  const isLibraryCollapsed = store.reactive<boolean>(LIBRARY_COLLAPSED_KEY, true)

  const hasSeenPreviewBlockPickHint = store.reactive(addPrefix(`preview_block_pick_hint_seen`), false)
  const showPreviewBlockPickHint = ref(false)

  function dismissPreviewBlockPickHint() {
    hasSeenPreviewBlockPickHint.value = true
    showPreviewBlockPickHint.value = false
  }

  // 手机单栏；桌面不再分简洁 / 专业
  const isMobileWorkspace = computed(() => isMobile.value)

  const panelFlags: Array<[string, Ref<boolean>]> = [
    [`style`, isOpenRightSlider],
    [`posts`, isOpenPostSlider],
    [`folder`, isOpenFolderPanel],
    [`upload_img`, isShowUploadImgDialog],
    [`image_layout`, isShowImageLayoutDialog],
  ]
  for (const [panel, flag] of panelFlags) {
    watch(flag, (open) => {
      if (open)
        trackEvent(`panel_open`, { panel })
    })
  }

  const auxPanelFlags = {
    posts: isOpenPostSlider,
    folder: isOpenFolderPanel,
    style: isOpenRightSlider,
  }

  function closeAuxPanels(except?: AuxPanel) {
    for (const [name, flag] of Object.entries(auxPanelFlags)) {
      if (name !== except)
        flag.value = false
    }
  }

  function closeAuxPanel(name: AuxPanel) {
    auxPanelFlags[name].value = false
  }

  const blockLibraryCategoryRequest = ref<{ category: string, mediaBlockIndex?: number, presetId?: string, seq: number } | null>(null)
  let blockLibrarySeq = 0

  function openLibraryPage(requested: LibraryPage, category?: string, mediaBlockIndex?: number, presetId?: string) {
    // 图排版页退场（config/retired-features.ts）：指向它的跳转一律落到板块页
    const page = resolveLibraryPage(requested)
    if (page !== requested && category === `image`) {
      category = undefined
      mediaBlockIndex = undefined
      presetId = undefined
    }
    if (isMobile.value) {
      // 手机没有侧栏：只有排版页的「主题 / 组件」底部面板要知道当前是哪一页
      if (step.value === `layout`)
        libraryPage.value = page
      return
    }

    const alreadyOpen = !isLibraryCollapsed.value && libraryPage.value === page
    libraryPage.value = page
    isLibraryCollapsed.value = false
    if (category) {
      blockLibrarySeq += 1
      blockLibraryCategoryRequest.value = { category, mediaBlockIndex, presetId, seq: blockLibrarySeq }
    }
    if (!alreadyOpen)
      trackEvent(`library_page`, { page })
  }

  const mobileThemeSheet = ref(false)
  watch(step, (value) => {
    if (value !== `layout`)
      mobileThemeSheet.value = false
  })

  async function openLayoutLibrary(page: `block` | `theme`) {
    if (step.value !== `layout`) {
      step.value = `layout`
      // 等排版页进入时选好默认主题，再打开用户选择的页面。
      await nextTick()
    }
    if (step.value !== `layout`)
      return
    openLibraryPage(page)
    if (isMobile.value)
      mobileThemeSheet.value = true
  }

  function openBlockLibrary() {
    return openLayoutLibrary(`block`)
  }

  function toggleLibraryPage(page: LibraryPage) {
    if (isMobile.value)
      return

    if (!isLibraryCollapsed.value && libraryPage.value === page) {
      isLibraryCollapsed.value = true
      return
    }

    openLibraryPage(page)
  }

  function toggleThemeLibrary() {
    toggleLibraryPage(`theme`)
  }

  function toggleLooksLibrary() {
    const next = resolveLooksLibraryOpen(isMobile.value)
    if (next.action === `none`)
      return
    if (next.action === `dialog`) {
      toggleShowImageLayoutDialog()
      return
    }
    if (step.value === `write`)
      void openBlockLibrary()
    else
      toggleLibraryPage(`block`)
  }

  function collapseLibrary() {
    isLibraryCollapsed.value = true
  }

  // 同时开三栏会把编辑区和预览压到不能用。库列不计入。
  const MAX_OPEN_RAILS = 2
  const railOpenOrder = ref<AuxPanel[]>([])

  for (const [key, flag] of Object.entries(auxPanelFlags)) {
    const name = key as AuxPanel
    watch(flag, (open) => {
      if (!open) {
        railOpenOrder.value = railOpenOrder.value.filter(item => item !== name)
        return
      }

      if (isMobileWorkspace.value) {
        closeAuxPanels(name)
        railOpenOrder.value = [name]
        return
      }

      const next = [...railOpenOrder.value.filter(item => item !== name), name]
      const overflow = next.splice(0, Math.max(0, next.length - MAX_OPEN_RAILS))
      railOpenOrder.value = next
      overflow.forEach((item) => {
        auxPanelFlags[item].value = false
      })
    })
  }

  const activeAuxPanel = computed(() => {
    const names = Object.keys(auxPanelFlags) as AuxPanel[]
    return names.find(name => auxPanelFlags[name].value) ?? null
  })

  // 搜索面板状态
  const searchTabRequest = ref<{ word: string, showReplace: boolean } | null>(null)

  function openSearchTab(searchWord: string = ``, showReplace: boolean = false) {
    searchTabRequest.value = { word: searchWord, showReplace }
  }

  function clearSearchTabRequest() {
    searchTabRequest.value = null
  }

  // ==================== 当前组件检查器 ====================
  const blockInspectorRequest = ref<{ seq: number } | null>(null)
  let blockInspectorSeq = 0

  function openBlockInspector() {
    blockInspectorSeq += 1
    blockInspectorRequest.value = { seq: blockInspectorSeq }
    isOpenRightSlider.value = true
  }

  function toggleBlockLibrary() {
    toggleLooksLibrary()
  }

  function focusBlockLibrary(category?: string, mediaBlockIndex?: number) {
    if (isMobile.value)
      return

    const kind = category === `image` ? `image` : `block`
    const next = resolvePreviewLibraryFocus({
      libraryCollapsed: isLibraryCollapsed.value,
      kind,
      category,
    })
    if (next.action === `none`)
      return

    libraryPage.value = next.page
    if (category) {
      blockLibrarySeq += 1
      blockLibraryCategoryRequest.value = { category, mediaBlockIndex, seq: blockLibrarySeq }
    }
  }

  // ==================== 工具函数 ====================
  // 处理窗口大小变化
  function handleResize() {
    isMobile.value = window.innerWidth <= 768
    if (isMobile.value) {
      applyAutoViewMode(collapseSplitForNarrow({ mode: viewModePreference.value, autoCollapsed: viewModeAutoCollapsed.value }))
    }
    if (!isMobile.value) {
      mobileViewportBaselineHeight.value = 0
    }
    updateMobileKeyboardInset()
  }

  function isEditableTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement))
      return false

    if (target.isContentEditable)
      return true

    if (target.closest(`.cm-editor`))
      return true

    if (target instanceof HTMLTextAreaElement)
      return true

    if (target instanceof HTMLInputElement) {
      return ![`button`, `checkbox`, `color`, `file`, `hidden`, `radio`, `range`, `reset`, `submit`].includes(target.type)
    }

    return false
  }

  function updateFocusedEditableState() {
    hasFocusedEditable.value = isEditableTarget(document.activeElement)
  }

  function updateMobileKeyboardInset() {
    const viewport = window.visualViewport
    if (!viewport || !isMobile.value) {
      mobileKeyboardInset.value = 0
      return
    }

    const viewportHeight = Math.round(viewport.height)
    if (mobileViewportBaselineHeight.value === 0) {
      mobileViewportBaselineHeight.value = viewportHeight
    }

    if (!hasFocusedEditable.value) {
      mobileViewportBaselineHeight.value = Math.max(mobileViewportBaselineHeight.value, viewportHeight)
    }

    const baselineHeight = Math.max(mobileViewportBaselineHeight.value, viewportHeight)
    const heightLoss = Math.max(0, baselineHeight - viewportHeight)
    const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)

    // iPhone Safari 的地址栏/工具栏变化不应被视为软键盘。
    // 只有当可编辑元素聚焦且可视高度明显少于“无输入时基准高度”时，才认定键盘打开。
    const isLikelyKeyboard = hasFocusedEditable.value && heightLoss > 220
    mobileKeyboardInset.value = isLikelyKeyboard ? Math.round(Math.max(inset, heightLoss)) : 0
  }

  onMounted(() => {
    handleResize()
    updateFocusedEditableState()
    window.addEventListener(`resize`, handleResize)
    window.visualViewport?.addEventListener(`resize`, updateMobileKeyboardInset)
    window.visualViewport?.addEventListener(`scroll`, updateMobileKeyboardInset)
    document.addEventListener(`focusin`, updateFocusedEditableState, true)
    document.addEventListener(`focusout`, updateFocusedEditableState, true)
  })

  onBeforeUnmount(() => {
    window.removeEventListener(`resize`, handleResize)
    window.visualViewport?.removeEventListener(`resize`, updateMobileKeyboardInset)
    window.visualViewport?.removeEventListener(`scroll`, updateMobileKeyboardInset)
    document.removeEventListener(`focusin`, updateFocusedEditableState, true)
    document.removeEventListener(`focusout`, updateFocusedEditableState, true)
  })

  // Agent A: image space

  return {
    // ==================== 全局 UI 状态 ====================
    mobileKeyboardInset,
    isMobileKeyboardOpen,
    isDark,
    isEditOnLeft,
    isOpenRightSlider,
    isOpenPostSlider,
    isMobile,
    step,
    draftsDrawerOpen,
    draftsQuery,
    draftsSection,
    assetsDrawerOpen,
    openDraftsDrawer,
    openAssetsDrawer,
    openAssetsPage,
    leaveDrafts,
    showDraftsDrawer,
    showAssetsDrawer,
    closeDrawers,
    toggleMobileLibrary,
    viewMode,
    viewModeAutoCollapsed,
    previewDevice,
    previewDual,
    isPinFloatingToc,
    isOutlineShown,
    isFloatingTocOpen,
    isOpenFolderPanel,

    hasSeenPreviewBlockPickHint,
    showPreviewBlockPickHint,
    dismissPreviewBlockPickHint,
    isMobileWorkspace,
    libraryPage,
    isLibraryCollapsed,
    toggleThemeLibrary,
    toggleLibraryPage,
    toggleLooksLibrary,
    openLibraryPage,
    openLayoutLibrary,
    openBlockLibrary,
    mobileThemeSheet,
    collapseLibrary,
    activeAuxPanel,
    closeAuxPanels,
    closeAuxPanel,

    // ==================== 对话框状态 ====================
    isShowFeatureSettingsDialog,
    isShowInsertFormDialog,
    toggleShowInsertFormDialog,
    isShowInsertMpCardDialog,
    toggleShowInsertMpCardDialog,
    isShowUploadImgDialog,
    toggleShowUploadImgDialog,
    uploadImgDialogInitialTab,
    uploadImgDialogHostSettings,
    openUploadImgDialog,
    isShowImageLayoutDialog,
    toggleShowImageLayoutDialog,
    isShowImportMdDialog,
    toggleShowImportMdDialog,
    importMdOpenUrl,
    isShowTemplateDialog,
    toggleShowTemplateDialog,
    templateDialogTab,
    isOpenConfirmDialog,
    isShowFeedbackDialog,
    feedbackPreset,
    openFeedback,

    // ==================== 搜索面板 ====================
    searchTabRequest,
    openSearchTab,
    clearSearchTabRequest,

    // ==================== 当前组件检查器 ====================
    blockInspectorRequest,
    openBlockInspector,
    toggleBlockLibrary,
    focusBlockLibrary,
    blockLibraryCategoryRequest,

    // ==================== Actions ====================
    toggleDark,
    toggleEditOnLeft,
    togglePinFloatingToc,
    toggleOutlineShown,
    toggleFloatingTocOpen,
    setViewMode,
    setViewModeByUser,
    applyAutoViewMode,
    setViewModeCompareOverride,
    setPreviewDevice,
    setPreviewDual,
    togglePreviewDevice,

  }
})
