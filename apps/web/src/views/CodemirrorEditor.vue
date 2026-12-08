<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import type { LibraryPage } from '@/utils/library'

import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { highlightPendingBlocks, hljs } from '@mobi/core'
import { themeOptions } from '@mobi/shared/configs'
import { markdownSetup, theme } from '@mobi/shared/editor'
import { PanelRightClose, X } from 'lucide-vue-next'
import DEFAULT_CONTENT from '@/assets/example/markdown.md?raw'
import ImageSpaceNotice from '@/components/assets/ImageSpaceNotice.vue'
import BottomSheet from '@/components/drawers/BottomSheet.vue'
import AccountProfileMenu from '@/components/editor/AccountProfileMenu.vue'
import ContentChangeConfirmDialog from '@/components/editor/ContentChangeConfirmDialog.vue'
import EditorTools from '@/components/editor/EditorTools.vue'
import FloatingBlockBar from '@/components/editor/FloatingBlockBar.vue'
import FloatingToc from '@/components/editor/FloatingToc.vue'
import ImageTransferSummary from '@/components/editor/ImageTransferSummary.vue'
import OutlineRail from '@/components/editor/OutlineRail.vue'
import DeviceFrame from '@/components/layout/DeviceFrame.vue'
import LayoutNarrow from '@/components/layout/LayoutNarrow.vue'
import PreviewMirror from '@/components/layout/PreviewMirror.vue'
import AppHeader from '@/components/shell/AppHeader.vue'
import MobileDock from '@/components/shell/MobileDock.vue'
import { MobiIcon, RewriteIcon } from '@/components/ui/icon'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable'
import { SearchTab } from '@/components/ui/search-tab'
import { AI_LAYOUT_ENABLED, aiLayoutOpen, aiRewriteIntent, aiSettingsOpen, openAiLayout } from '@/composables/useAiGate'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { draftFileSyncKey, useDraftFileSync } from '@/composables/useDraftFileSync'
import { useImageAutoTransfer } from '@/composables/useImageAutoTransfer'
import { scrollToImageRef, useImageJumpRequest } from '@/composables/useImageJumpRequest'
import { useImageUpload } from '@/composables/useImageUpload'
import { useImageUploader } from '@/composables/useImageUploader'
import { useLazyMount } from '@/composables/useLazyMount'
import { usePanelWidths } from '@/composables/usePanelWidths'
import { usePreviewNight } from '@/composables/usePreviewNight'
import { useThemeUndo } from '@/composables/useThemeUndo'
import { useWidthDrag } from '@/composables/useWidthDrag'
import { isFeatureRetired } from '@/config/retired-features'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { markPreviewImages, PREVIEW_RESTORED_EVENT } from '@/services/images/preview-marks'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { blockSelectionTransaction, useEditorStore } from '@/stores/editor'
import { useImageTransferStore } from '@/stores/imageTransfer'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { preloadJuice, toBase64 } from '@/utils'
import { resolveReviewViewMode } from '@/utils/ai/review-layout'
import { aiRevision } from '@/utils/ai/revision-field'
import {
  canShowFloatingBar,
  shouldHandleFloatHotkey,
} from '@/utils/blocks/floating-bar'
import { blockCategories, parseBlockEntries } from '@/utils/blocks/registry'
import {
  resolveMarkdownSourceAtPosition,
  resolveMarkdownSourceRange,
} from '@/utils/blocks/source-selection'
import { copyPlain } from '@/utils/clipboard'
import { loadImageFileFromUrl, resolveSlicedImageUrl, sliceImageFileVertically } from '@/utils/clipboard-image-crop'
import { countDraftCharacters } from '@/utils/draft-statistics'
import { getDroppedFileSystemHandle, isImageFile, listDataTransferItems, listDroppedFiles } from '@/utils/dropped-files'
import { resolveUserContentEdit } from '@/utils/editor-content-edit'
import {
  embeddedContentProjectionTheme,
  embeddedContentVisibility,
  embeddedProjectionFlashEffect,
  findEmbeddedContentRanges,
  imageCaptionLegend,
  stripEmbeddedContent,
} from '@/utils/editor-content-visibility'
import { attachOrReparentEditor, resolveLiveEditorHost } from '@/utils/editor-host'
import { shouldSyncPreviewFromEditorUpdate } from '@/utils/editor-preview-sync'
import { fileUpload, getMpUploadConfig, hasMpUploadConfig, IMAGE_HOST_SETUP_HINT, uploadFileToMp } from '@/utils/file'
import { readImageCaption, renameImageCaption } from '@/utils/image-caption-edit'
import {
  applyWechatPreviewDiffHints,
  expandScrollWindowToFullImage,
  parseMediaLayoutBlocks,
  repairIndentedMediaLayoutBlocks,
  replaceScrollWindowWithSlicedImages,
  WECHAT_EDITOR_ONLY_ATTR,
  WECHAT_PREVIEW_DIFF_EXPAND_SCROLL_ACTION,
  WECHAT_PREVIEW_DIFF_SLICE_SCROLL_ACTION,
} from '@/utils/image-layouts'
import { imageTransferDecorations } from '@/utils/image-transfer-field'
import {
  LIBRARY_EDITOR_TOO_NARROW_TOAST,
  resolveLibraryCollapse,
  resolvePreviewLibraryFocus,
} from '@/utils/library'
import { playStepEntry, playStepEntryWhenReady, prefersReducedMotion } from '@/utils/motion'
import { PANEL_WIDTH_LIMITS, withSavedTarget } from '@/utils/panel-widths'
import { toPlainPreviewHtml } from '@/utils/plain-preview'
import { resolveDualPreview } from '@/utils/preview-device'
import {
  applyPreviewBlockPickHint as applyPreviewBlockPickHintToElement,
  cloneWithoutEditorChrome,
  isBuiltInPreviewExample,
  readPreviewElementText,
} from '@/utils/preview-text'
import { resolveStepMotion } from '@/utils/step-motion'
import { trackContentEdit, trackPasteConversion } from '@/utils/telemetry'
import { resolveViewModeForWidth } from '@/utils/view-mode-memory'
import { applyWechatPreviewTextureDowngrade, resolveWechatPreviewFrame } from '@/utils/wechat-preview'
import { dualPhonePx, FOLDER_RAIL_PX, isLayoutNarrow, layoutRailPercents, LIBRARY_RAIL_PX, OUTLINE_GAP_PX, OUTLINE_WIDE_PX, outlinePanelPx, POST_RAIL_PX, railPercentSizes, showWriteOutline, STYLE_RAIL_PX, viewportTier, WRITE_CARD_MIN_PX, writePreviewPx } from '@/utils/workspace-layout'
import {
  createAsyncDialog,
  createAsyncPanel,
  DIALOG_PREFETCH_DELAY_MS,
  loadAiLayoutDialog,
  loadAiRewritePanel,
  loadAiSettingsDialog,
  loadBlockLibraryPage,
  loadFolderSourcePanel,
  loadImageLayoutDialog,
  loadImageLibraryPage,
  loadImportMarkdownDialog,
  loadInsertFormDialog,
  loadInsertMpCardDialog,
  loadPostSlider,
  loadProfilePage,
  loadRecentPage,
  loadTemplateDialog,
  loadThemeLibraryPage,
  loadUploadImgDialog,
  prefetchDialogs,
} from '@/views/lazy-dialogs'
import { DraftsViewAsync as DraftsView, prefetchStepPages, PublishViewAsync as PublishView } from '@/views/lazy-pages'

// 模板里用的是 setup 绑定，常量先落成局部变量
const aiLayoutEnabled = AI_LAYOUT_ENABLED

const blockSelectionStore = useBlockSelectionStore()
const blockTrialStore = useBlockTrialStore()
const editorStore = useEditorStore()
const postStore = usePostStore()
const renderStore = useRenderStore()
const imageTransferStore = useImageTransferStore()
const themeStore = useThemeStore()
const uiStore = useUIStore()
const draftFileSync = useDraftFileSync()
provide(draftFileSyncKey, draftFileSync)
const { selection: blockSelection } = storeToRefs(blockSelectionStore)
const { mediaTarget, floatHasFocus } = storeToRefs(blockTrialStore)
const { upload } = useImageUploader()

const editorSourceFlashEffect = StateEffect.define<{ from: number, to: number } | null>()
const editorSourceFlashField = StateField.define({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(editorSourceFlashEffect))
        continue
      const range = effect.value
      next = range && range.to > range.from
        ? Decoration.set([
            Decoration.mark({ class: `cm-source-sync-flash` }).range(range.from, range.to),
          ])
        : Decoration.none
    }
    return next
  },
  provide: field => EditorView.decorations.from(field),
})

const { editor } = storeToRefs(editorStore)
const { output, readingTime } = storeToRefs(renderStore)
const { isDark } = storeToRefs(uiStore)
const { posts, currentPostIndex, currentPost } = storeToRefs(postStore)
const {
  isMobile,
  isOpenPostSlider,
  isOpenFolderPanel,
  isOpenRightSlider,
  isLibraryCollapsed,
  libraryPage,
  showPreviewBlockPickHint,
  isOpenConfirmDialog,
  isMobileWorkspace,
  viewMode,
  viewModeAutoCollapsed,
  previewDevice,
  previewDual,
  step,
  mobileKeyboardInset,
  isMobileKeyboardOpen,
  isOutlineShown,
} = storeToRefs(uiStore)

const { toggleShowUploadImgDialog } = uiStore

// 点击才出现的对话框：第一次打开才挂载，代码走异步 chunk（见 lazy-dialogs.ts）。
// 标签名必须有显式绑定，否则 unplugin-vue-components 会把模板里的同名标签补成静态 import
const UploadImgDialog = createAsyncDialog(loadUploadImgDialog, () => { uiStore.isShowUploadImgDialog = false }, () => uiStore.isShowUploadImgDialog)
const TemplateDialog = createAsyncDialog(loadTemplateDialog, () => { uiStore.isShowTemplateDialog = false }, () => uiStore.isShowTemplateDialog)
const ImportMarkdownDialog = createAsyncDialog(loadImportMarkdownDialog, () => { uiStore.isShowImportMdDialog = false }, () => uiStore.isShowImportMdDialog)
const InsertMpCardDialog = createAsyncDialog(loadInsertMpCardDialog, () => { uiStore.isShowInsertMpCardDialog = false }, () => uiStore.isShowInsertMpCardDialog)
const InsertFormDialog = createAsyncDialog(loadInsertFormDialog, () => { uiStore.isShowInsertFormDialog = false }, () => uiStore.isShowInsertFormDialog)
const AiRewritePanel = createAsyncDialog(loadAiRewritePanel, () => { aiRewriteIntent.value = null }, () => aiRewriteIntent.value !== null)
const AiLayoutDialog = createAsyncDialog(loadAiLayoutDialog, () => { aiLayoutOpen.value = false }, () => aiLayoutOpen.value)
const AiSettingsDialog = createAsyncDialog(loadAiSettingsDialog, () => { aiSettingsOpen.value = false }, () => aiSettingsOpen.value)
const ImageLayoutDialog = createAsyncDialog(loadImageLayoutDialog, () => { uiStore.isShowImageLayoutDialog = false }, () => uiStore.isShowImageLayoutDialog)
const uploadImgDialogMounted = useLazyMount(() => uiStore.isShowUploadImgDialog)
const templateDialogMounted = useLazyMount(() => uiStore.isShowTemplateDialog)
const importMarkdownDialogMounted = useLazyMount(() => uiStore.isShowImportMdDialog)
const insertMpCardDialogMounted = useLazyMount(() => uiStore.isShowInsertMpCardDialog)
const insertFormDialogMounted = useLazyMount(() => uiStore.isShowInsertFormDialog)
const aiRewritePanelMounted = useLazyMount(() => aiRewriteIntent.value !== null)
const aiLayoutDialogMounted = useLazyMount(() => aiLayoutOpen.value)
const aiSettingsDialogMounted = useLazyMount(() => aiSettingsOpen.value)
const imageLayoutDialogMounted = useLazyMount(() => uiStore.isShowImageLayoutDialog)
// 稿子栏、文件夹栏：本来就是开关为 true 才渲染，只换成异步组件；加载中给撑满的空占位，失败时复位开关
const PostSlider = createAsyncPanel(loadPostSlider, () => { isOpenPostSlider.value = false })
const FolderSourcePanel = createAsyncPanel(loadFolderSourcePanel, () => { isOpenFolderPanel.value = false })

// 库列（主题/板块/图/最近/我的号）：默认折叠，换样子或点组件库才展开，一条 v-if/v-else-if 选哪个
// 页签渲染；没有单独的开关可复位，加载失败就只提示，等用户换个页签或刷新页面
const ThemeLibraryPage = createAsyncPanel(loadThemeLibraryPage, () => {})
const BlockLibraryPage = createAsyncPanel(loadBlockLibraryPage, () => {})
const ImageLibraryPage = createAsyncPanel(loadImageLibraryPage, () => {})
const RecentPage = createAsyncPanel(loadRecentPage, () => {})
const ProfilePage = createAsyncPanel(loadProfilePage, () => {})

// 整篇重写会话期间，编辑区可以切到「对照」：左原文右改后，一行一对。编辑器只是藏起来，不能卸载，否则会话作废
const { sessionMode: aiSessionMode, active: aiActive, compareOpen: aiCompareOpen } = useAiRewrite()
const aiReviewing = computed(() => isMobile.value && aiActive.value)
const aiCompareShown = computed(() => aiSessionMode.value === `whole` && aiActive.value && aiCompareOpen.value)

// 并排时预览收起，把宽度让给对照区；切到行内（预览回来）或会话结束后，视图模式还给用户。逻辑见 utils/ai/review-layout.ts
// 收起用的是不落盘的临时顶替（uiStore.setViewModeCompareOverride），不是直接改用户偏好：
// 不然并排期间关页面或刷新，残留的「edit」会把预览永久藏起来（这正是本次修的缺陷）。
const savedViewMode = ref<`edit` | `split` | `preview` | null>(null)
watch(() => [aiCompareShown.value, aiActive.value] as const, () => {
  const { next, saved } = resolveReviewViewMode({
    isMobile: isMobile.value,
    // 会话结束后 sessionMode 是 null，仍要走到「还原」那一支；只有逐段会话没有并排
    whole: aiSessionMode.value !== `segment`,
    active: aiActive.value,
    side: aiCompareShown.value,
    current: viewMode.value,
    saved: savedViewMode.value,
  })
  savedViewMode.value = saved
  if (aiActive.value && aiCompareShown.value) {
    if (next === `edit`)
      uiStore.setViewModeCompareOverride(`edit`)
  }
  else {
    uiStore.setViewModeCompareOverride(null)
    if (next)
      uiStore.setViewMode(next)
  }
})

// Editor refresh function
function editorRefresh() {
  themeStore.updateCodeTheme()

  const raw = editor.value ? editorStore.getContent() : currentPost.value?.content ?? ``
  renderStore.render(renderStore.resolvePreviewContent(raw))
}

// Reset style function
function resetStyle() {
  themeStore.resetStyle()
  // 使用新主题系统
  themeStore.applyCurrentTheme()
  editorRefresh()
  toast.success(`样式已重置`)
}

watch(output, () => {
  nextTick(() => {
    const outputElement = document.getElementById(`output`)
    if (outputElement) {
      highlightPendingBlocks(hljs, outputElement)
      applyBlockSelectionHighlight()
      applyWechatPreviewTextureDowngrade(outputElement)
      if (shouldOfferPreviewBlockPickHint())
        showPreviewBlockPickHint.value = true
      else if (showPreviewBlockPickHint.value && !isBuiltInPreviewExample(currentPost.value?.content, DEFAULT_CONTENT))
        dismissPreviewBlockPickHint()
      applyPreviewBlockPickHint()
      positionFloatingBlockBar()
      void hasMpUploadConfig().then((suppressCrop) => {
        if (document.getElementById(`output`) === outputElement) {
          applyWechatPreviewDiffHints(outputElement, { suppressCrop })
        }
      })
    }

    // 写页「原文预览」是 plainOutput（字符串）算出来的另一份 DOM，不是 #output 本身；
    // 冷门语言异步加载完成后，highlightPendingBlocks 对 #output 的那次 DOM 直改不会触达这里，
    // 不然代码块会一直停在纯文本，除非用户再编辑一次触发整体重渲染。这里单独补一次。
    const plainPreviewElement = document.querySelector<HTMLElement>(`.plain-preview`)
    if (plainPreviewElement)
      highlightPendingBlocks(hljs, plainPreviewElement)
  })
})

// 预览里的图按转存状态打标（CSS 画角标）；标只服务编辑器，复制 / 推送前会剥掉
function markOutputImages() {
  nextTick(() => {
    const outputElement = document.getElementById(`output`)
    if (outputElement)
      markPreviewImages(outputElement, url => imageTransferStore.statusOf(url)?.status)
  })
}
watch([output, () => imageTransferStore.version], markOutputImages)
// 复制 / 导出收尾会把 #output 整块还原成原始 HTML，角标随之丢失，输出字符串没变不会触发上面的 watch
useEventListener(window, PREVIEW_RESTORED_EVENT, markOutputImages)

watch(blockSelection, () => {
  nextTick(() => {
    applyBlockSelectionHighlight()
    positionFloatingBlockBar()
  })
})

watch(mediaTarget, () => {
  nextTick(positionFloatingBlockBar)
})

watch([isLibraryCollapsed, libraryPage], () => {
  const open = !isLibraryCollapsed.value && libraryPage.value === `block`
  if (!open) {
    if (showPreviewBlockPickHint.value) {
      uiStore.dismissPreviewBlockPickHint()
      nextTick(applyPreviewBlockPickHint)
    }
    return
  }

  if (shouldOfferPreviewBlockPickHint()) {
    showPreviewBlockPickHint.value = true
    nextTick(applyPreviewBlockPickHint)
  }
  else if (blockSelection.value) {
    uiStore.dismissPreviewBlockPickHint()
  }
})

watch(showPreviewBlockPickHint, () => {
  if (showPreviewBlockPickHint.value)
    schedulePreviewBlockPickHintDismissal()
  nextTick(applyPreviewBlockPickHint)
})

const backLight = ref(false)
const isCoping = ref(false)

function startCopy() {
  dismissPreviewBlockPickHint()
  applyPreviewBlockPickHint()
  backLight.value = true
  isCoping.value = true
}

// 拷贝结束
function endCopy() {
  backLight.value = false
  setTimeout(() => {
    isCoping.value = false
  }, 800)
}

// 文章列表侧栏、文件夹面板入口退场（config/retired-features.ts）：开关挡在渲染上，旧的持久化 true 也打不开
const showPostRail = computed(() => !isFeatureRetired(`postsPanel`) && !isMobileWorkspace.value && isOpenPostSlider.value)
const showFolderRail = computed(() => !isFeatureRetired(`folderPanel`) && !isMobileWorkspace.value && isOpenFolderPanel.value)
// 写页只留编辑纸和对照栏；主题和组件（板块、图排版）只在排版页，用左栏顶上的「主题 / 组件」切换；
// 我的图片在写页的插图对话框和素材管理页里。写页里只有「最近」「我的号」这类旧页被明确打开时才占一列。
const WRITE_ONLY_PAGES: LibraryPage[] = [`recent`, `mine`]
const { width: windowWidth } = useWindowSize()
// 窄桌面（769–1279）的排版页：左右栏换成细栏 + 抽屉（components/layout/LayoutNarrow.vue）
const layoutNarrow = computed(() => isLayoutNarrow(step.value, isMobile.value, windowWidth.value))
const showLibraryColumn = computed(() => !isMobile.value && ((step.value === `layout` && !layoutNarrow.value) || (step.value === `write` && !isLibraryCollapsed.value && WRITE_ONLY_PAGES.includes(libraryPage.value))))
const leftColumnPage = computed<LibraryPage>(() => {
  if (step.value !== `layout`)
    return libraryPage.value
  return libraryPage.value === `block` || libraryPage.value === `image` ? libraryPage.value : `theme`
})
const showStyleRail = computed(() => !isMobileWorkspace.value && step.value === `layout` && !layoutNarrow.value)
const layoutReturnMode = ref<`edit` | `split` | `preview` | null>(null)
// 进排版页前的侧栏状态：排版页自己会把主题栏和样式栏打开，离开时要还给写页
const layoutReturnRails = ref<{ libraryCollapsed: boolean, rightSlider: boolean } | null>(null)

// 排版页左右栏：用户手动拖过手柄之后，这一档位内不再被公式覆盖，由用户的宽度说了算；
// 跨档位（比如 1280 → 1920）公式规则本身变了，照样按新档重新铺一次，拖拽记录作废。
// resize() 调用本身也会触发下面的 @resize，applyingLayoutRailResize 用来把「代码自己重算」和「用户拖拽」分开；
// styleRailCurrentSize 记的是拖拽后的实际百分比——分栏库内部会把编辑器/预览/样式栏三块的总和维持在 100%，
// 改窗口宽度时就算不碰样式栏的引用，重算编辑器/预览也会把它的份额顶回去，所以要把这块实际份额喂回编辑器/预览的计算里。
const layoutRailUserSized = reactive({ left: false, right: false })
const styleRailCurrentSize = ref<number | null>(null)
let applyingLayoutRailResize = false

// 用户拉过的板块宽度（像素），下次打开照这个宽度铺；没拉过的栏仍然跟着窗口宽度走公式
const { saved: savedPanelWidths, remember: rememberPanelWidth, forget: forgetPanelWidth } = usePanelWidths()

// 深色模式下排版页预览的纸：浅色主题整篇反色，深色主题用自己的底色（utils/preview-night.ts）
const { attrs: previewNightAttrs } = usePreviewNight(computed(() => isDark.value && step.value === `layout`), output)
// 拖完手柄，把相邻那一栏的实际像素宽度记下来。只记用户拖过的栏，没动的栏继续跟公式走。
// 手柄松开后样式还要等一帧才落到 DOM，量宽度要晚一拍。
const PANEL_ELEMENT_IDS = { library: `library-rail`, style: `style-rail`, post: `post-rail`, folder: `folder-rail`, preview: `preview-panel` } as const
function rememberRailWidth(key: keyof typeof PANEL_ELEMENT_IDS, dragging: boolean) {
  if (dragging)
    return
  requestAnimationFrame(() => {
    const width = document.getElementById(PANEL_ELEMENT_IDS[key])?.getBoundingClientRect().width
    if (!width)
      return
    rememberPanelWidth(key, width)
  })
}

function onLibraryRailResize() {
  if (!applyingLayoutRailResize)
    layoutRailUserSized.left = true
}

function onStyleRailResize(size: number) {
  styleRailCurrentSize.value = size
  if (!applyingLayoutRailResize)
    layoutRailUserSized.right = true
}

const layoutTier = computed(() => viewportTier(windowWidth.value))
watch(layoutTier, () => {
  layoutRailUserSized.left = false
  layoutRailUserSized.right = false
})

watch(step, (value, previous) => {
  if (value === `layout`) {
    if (previous !== `layout`) {
      layoutReturnMode.value = viewMode.value === `preview` ? `split` : viewMode.value
      layoutReturnRails.value = { libraryCollapsed: isLibraryCollapsed.value, rightSlider: isOpenRightSlider.value }
      // 重新进排版页：左右栏宽度按当前窗口档位重新铺，不带着上次离开前的手动拖拽状态
      layoutRailUserSized.left = false
      layoutRailUserSized.right = false
    }
    uiStore.openLibraryPage(`theme`)
    if (!isMobile.value)
      isOpenRightSlider.value = true
    isOpenPostSlider.value = false
    isOpenFolderPanel.value = false
    if (viewMode.value !== `preview`)
      uiStore.setViewMode(`preview`)
    return
  }
  if (previous === `layout`) {
    const back = layoutReturnMode.value && layoutReturnMode.value !== `preview` ? layoutReturnMode.value : `split`
    layoutReturnMode.value = null
    uiStore.setViewMode(back)
    if (layoutReturnRails.value) {
      isLibraryCollapsed.value = layoutReturnRails.value.libraryCollapsed
      isOpenRightSlider.value = layoutReturnRails.value.rightSlider
      layoutReturnRails.value = null
    }
  }
})

// 是否有侧面板挤占编辑器与预览
const hasSidePanel = computed(() => showStyleRail.value)

// 侧栏按像素定宽再换成百分比：1280 的笔记本别把样式栏压成一列，2560 的大屏也别摊掉一半
const postRailSizes = computed(() => railPercentSizes(withSavedTarget(POST_RAIL_PX, savedPanelWidths.value.post), windowWidth.value))
const folderRailSizes = computed(() => railPercentSizes(withSavedTarget(FOLDER_RAIL_PX, savedPanelWidths.value.folder), windowWidth.value))
// 排版页左右栏宽度按窗口宽度走 clamp 公式，扣掉画布留白和栏间间隙（utils/workspace-layout.ts 的 layoutRailPercents）
const layoutRails = computed(() => layoutRailPercents(windowWidth.value, savedPanelWidths.value))
const libraryRailSizes = computed(() => {
  if (step.value === `layout`)
    return layoutRails.value.left
  return railPercentSizes(LIBRARY_RAIL_PX, windowWidth.value)
})
const styleRailSizes = computed(() => {
  if (step.value === `layout`)
    return layoutRails.value.right
  const outerRailsPx = (showLibraryColumn.value ? LIBRARY_RAIL_PX.target : 0)
    + (showPostRail.value ? POST_RAIL_PX.target : 0)
    + (showFolderRail.value ? FOLDER_RAIL_PX.target : 0)
  return railPercentSizes(STYLE_RAIL_PX, windowWidth.value - outerRailsPx)
})

// 三条侧栏全开也要给编辑器和预览留够 34%，否则它们会被压到 min-size 以下
// 样式栏被用户拖过：用它拖拽后的实际份额（而不是公式值），编辑器/预览才不会把它顶回公式宽度
const rightPanelDefaultSize = computed(() => {
  if (!showStyleRail.value)
    return 0
  if (step.value === `layout` && layoutRailUserSized.right && styleRailCurrentSize.value !== null)
    return styleRailCurrentSize.value
  return styleRailSizes.value.default
})
const mainAreaDefaultSize = computed(() => (
  100 - rightPanelDefaultSize.value
))
const editorPreviewDefaultSizes = computed(() => {
  const mainAreaSize = mainAreaDefaultSize.value

  if (viewMode.value === `preview`) {
    return { editor: 0, preview: mainAreaSize }
  }

  if (viewMode.value === `edit`) {
    return { editor: mainAreaSize, preview: 0 }
  }

  if (step.value === `write` && !isMobile.value && windowWidth.value >= 1024) {
    const savedPreview = savedPanelWidths.value.preview
    // 用户拉过的宽度是量出来的真实像素，换算要扣掉两侧画布留白（16 × 2）和编辑区与预览之间的手柄（16），
    // 才能原样还原；默认值沿用旧的近似算法，免得没拉过的人看到宽度悄悄变了
    const mainPx = Math.max(windowWidth.value - (showLibraryColumn.value ? LIBRARY_RAIL_PX.target : 0) - (savedPreview === undefined ? 0 : 48), 1)
    // 默认最多占主区的 45%；用户拉过的宽度放宽到 70%，编辑区仍留得下
    const previewCap = savedPreview === undefined ? 0.45 : 0.7
    const preview = Math.min(mainAreaSize * previewCap, (writePreviewPx(savedPanelWidths.value.preview) / mainPx) * mainAreaSize)
    return { editor: mainAreaSize - preview, preview }
  }

  const sharedSize = mainAreaSize / 2
  return { editor: sharedSize, preview: sharedSize }
})

// 编辑器面板尺寸配置
const editorPanelConfig = computed(() => {
  const mode = viewMode.value
  if (mode === `preview`) {
    return { min: 0, max: 0 }
  }
  if (mode === `edit`) {
    return hasSidePanel.value ? { min: 30, max: 85 } : { min: 100, max: 100 }
  }
  // split
  if (isMobile.value)
    return { min: 30, max: 70 }
  return { min: 15, max: 85 }
})

// 预览面板尺寸配置
const previewPanelConfig = computed(() => {
  const mode = viewMode.value
  if (mode === `edit`) {
    return { min: 0, max: 0 }
  }
  if (mode === `preview`) {
    if (!hasSidePanel.value)
      return { min: 100, max: 100 }
    // 上限留出样式栏自己的最小宽度就够，原来写死 75：排版页超宽档样式栏公式占比本来就小（≤24%），
    // 稿纸该占的 76%+ 被这个 75 顶住，多出来的份额全挤给样式栏，422/426px 比公式算出的上限还宽就是这么来的
    return { min: 20, max: 100 - styleRailSizes.value.min }
  }
  // split
  if (isMobile.value)
    return { min: 30, max: 70 }
  return { min: 15, max: 85 }
})

// 编辑器/预览面板引用（用于 collapse/expand）
const editorPanelRef = ref<InstanceType<typeof ResizablePanel> | null>(null)
const previewPanelRef = ref<InstanceType<typeof ResizablePanel> | null>(null)
// 排版页左右栏的引用：:default-size 只在面板挂载那一刻生效，窗口宽度变化后要靠这两个引用手动 resize() 才会重算
const libraryRailRef = ref<InstanceType<typeof ResizablePanel> | null>(null)
const styleRailRef = ref<InstanceType<typeof ResizablePanel> | null>(null)

function syncEditorPreviewPanelLayout() {
  nextTick(() => {
    applyingLayoutRailResize = true
    editorPanelRef.value?.resize(editorPreviewDefaultSizes.value.editor)
    previewPanelRef.value?.resize(editorPreviewDefaultSizes.value.preview)
    if (step.value === `layout`) {
      if (showLibraryColumn.value && !layoutRailUserSized.left)
        libraryRailRef.value?.resize(layoutRails.value.left.default)
      if (showStyleRail.value && !layoutRailUserSized.right)
        styleRailRef.value?.resize(layoutRails.value.right.default)
    }
    applyingLayoutRailResize = false
  })
}

// 窗口宽度变了（同一档内）：左栏 resize 完，右栏的百分比要等下一帧才落到新的宽度上，
// 而分栏库在这期间自己发的 resize 事件会被当成用户拖拽，把右栏钉在旧宽度上，和左栏不再同宽，预览就偏离窗口正中。
// 拖过的宽度已经记在 savedPanelWidths 里，layoutRails 算的就是它，所以这里清掉标记再各算一遍。
watch(windowWidth, () => {
  if (step.value !== `layout`)
    return
  layoutRailUserSized.left = false
  layoutRailUserSized.right = false
  requestAnimationFrame(() => {
    layoutRailUserSized.left = false
    layoutRailUserSized.right = false
    syncEditorPreviewPanelLayout()
  })
})

function measureEditorWidth() {
  const panel = document.getElementById(`editor-panel`)
  const width = panel?.getBoundingClientRect().width ?? 0
  return width > 0 ? width : Number.POSITIVE_INFINITY
}

function enforceLibraryLayout() {
  if (isMobile.value || windowWidth.value <= 768 || isLibraryCollapsed.value)
    return

  const result = resolveLibraryCollapse({
    windowWidth: windowWidth.value,
    rightSliderOpen: isOpenRightSlider.value,
    libraryOpen: true,
    editorWidth: measureEditorWidth(),
  })
  if (!result.shouldCollapse)
    return

  uiStore.collapseLibrary()
  if (result.reason === `editor-min`)
    toast.warning(LIBRARY_EDITOR_TOO_NARROW_TOAST)
}

watch([isOpenRightSlider, windowWidth, isLibraryCollapsed], () => {
  nextTick(enforceLibraryLayout)
})

watch([viewMode, mainAreaDefaultSize, step, windowWidth], syncEditorPreviewPanelLayout)

// 窗口变窄时替用户把双屏收成纯编辑；变宽后把「窗口收的」还回去，用户自己收起的不动
function syncViewModeWithWidth(width: number, previous: number | null) {
  if (step.value !== `write`)
    return
  const current = { mode: viewMode.value, autoCollapsed: viewModeAutoCollapsed.value }
  const next = resolveViewModeForWidth(current, width, previous)
  if (next.mode !== current.mode || next.autoCollapsed !== current.autoCollapsed)
    uiStore.applyAutoViewMode(next)
}

watch(windowWidth, (width, previous) => syncViewModeWithWidth(width, previous ?? null), { immediate: true })
// 在排版页拉宽窗口再回到写页时没有宽度变化，进写页也对一次（previous 取当前宽度：只做「恢复」，不会重复收起）
watch(step, (value) => {
  if (value === `write`)
    syncViewModeWithWidth(windowWidth.value, windowWidth.value)
})

// 宽屏档（1920 起）排版页的双屏：左手机镜像、右电脑（真实预览在电脑窗口里）
const dualAvailable = computed(() => step.value === `layout` && !isMobile.value && resolveDualPreview(`on`, viewportTier(windowWidth.value)))
const isDual = computed(() => step.value === `layout` && !isMobile.value && resolveDualPreview(previewDual.value, viewportTier(windowWidth.value)))
const stageDevice = computed(() => (isDual.value ? `desktop` : previewDevice.value))

const previewFrameStyle = computed(() => resolveWechatPreviewFrame({
  device: isMobile.value ? `mobile` : stageDevice.value,
  compactViewport: isMobile.value,
  layoutStage: step.value === `layout`,
}))
// 换主题的撤销提示：桌面画在预览头左侧（状态由左栏主题卡写入）
const { state: themeUndo, undo: undoTheme } = useThemeUndo()

const currentPostTitle = computed(() => currentPost.value?.title?.trim() || `未命名内容`)
const currentThemeLabel = computed(() => themeOptions.find(item => item.value === themeStore.theme)?.label ?? `主题`)
const savedLabel = computed(() => {
  const updated = currentPost.value?.updateDatetime
  if (!updated)
    return `刚刚保存`
  const minutes = Math.floor((Date.now() - new Date(updated).getTime()) / 60000)
  if (minutes < 1)
    return `刚刚保存`
  if (minutes < 60)
    return `${minutes} 分钟前保存`
  return `更早保存`
})

// 稿名是自动长高的多行框：长标题折行，不再被省略号截断
const titleRef = ref<HTMLTextAreaElement | null>(null)
function resizeTitle() {
  const el = titleRef.value
  if (!el)
    return
  el.style.height = `auto`
  el.style.height = `${el.scrollHeight}px`
}

function onTitleChange(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value.trim()
  if (!currentPost.value)
    return
  postStore.renamePost(currentPost.value.id, value || `未命名`)
}
watch(() => currentPost.value?.title, () => nextTick(resizeTitle), { immediate: true, flush: `post` })
onMounted(() => nextTick(resizeTitle))
// 只在窗口宽度变化时重算，不能观察稿名框自己：它一改高度就会再触发观察，死循环
watch(() => windowWidth.value, () => nextTick(resizeTitle))
const editorVisibleContent = computed(() => stripEmbeddedContent(currentPost.value?.content ?? ``))
const editorCharCount = computed(() => countDraftCharacters(editorVisibleContent.value))

const previewRef = useTemplateRef<HTMLDivElement>(`previewRef`)
const floatAnchor = ref<{ top: number, left: number } | null>(null)
const showFloatingBlockBar = computed(() => canShowFloatingBar({
  isMobile: isMobile.value,
  hasBlockSelection: Boolean(blockSelection.value),
  hasMediaTarget: Boolean(mediaTarget.value),
}))
const mainSectionRef = useTemplateRef<HTMLDivElement>(`mainSectionRef`)
const draftsViewRef = useTemplateRef<{ $el: Element }>(`draftsViewRef`)
const publishViewRef = useTemplateRef<{ $el: Element }>(`publishViewRef`)

// 切步骤：新出现的页面带方向入场（往前从右进，往回从左进）。首次打开没有 from，不播放。
// 写页和排版页是常驻的 main，等下一帧再动。
// 稿子页、发布页是 v-if 挂上的异步组件，代码加载完之前 $el 只是占位或注释节点：
// 在这里同步交给 playStepEntryWhenReady，让 rAF 在微任务阶段就注册好，它逐帧轮询到真元素才播，
// 赶在第一次绘制前开始。不能先 await loader：对已缓存模块再 import() 一次要等一个任务边界，
// 异步组件自己的那次更早完成，页面会先被画出一两帧才轮到我们。
// 轮询期间 $el 可能是加载占位或失败页的元素，它们也是真元素，对它们播放可以接受；
// 等待期间用户又切走了就不播。
watch(step, (to, from) => {
  const motion = resolveStepMotion(from, to, { reducedMotion: prefersReducedMotion() })
  if (!motion)
    return
  if (to === `drafts` || to === `publish`) {
    playStepEntryWhenReady(() => (to === `drafts` ? draftsViewRef : publishViewRef).value?.$el, motion, () => step.value !== to)
    return
  }
  nextTick(() => {
    playStepEntry(mainSectionRef.value, motion)
  })
})
const editorRef = useTemplateRef<HTMLDivElement>(`editorRef`)

const codeMirrorView = shallowRef<EditorView | null>(null)
// 编辑器里的图片自动转存；autoTransferPostId 记着队列属于哪篇稿子
const autoTransfer = useImageAutoTransfer(() => codeMirrorView.value ?? null)
let autoTransferPostId: string | undefined
// 发布页「去处理」：切回写稿页后，光标落到第一张没存好的图上
useImageJumpRequest(() => codeMirrorView.value ?? null)
// 汇总条点击：光标落到第一张没存好的图上，并滚到可见位置
function jumpToImage(url: string) {
  const view = codeMirrorView.value
  if (view)
    scrollToImageRef(view, url)
}
// 写页：编辑区和原文预览同步滚动（排版页编辑区是隐藏的，不需要）
useScrollSync(codeMirrorView, previewRef, computed(() => step.value === `write` && !isMobile.value && viewMode.value === `split`))
// 排版页双屏：左边手机屏（预览的只读副本）和右边电脑屏的真实预览一起滚
const mirrorRef = useTemplateRef<{ $el: HTMLElement }>(`mirrorRef`)
const mirrorScroller = computed(() => mirrorRef.value?.$el ?? null)
usePaneScrollSync(mirrorScroller, previewRef, isDual)
const themeCompartment = new Compartment()
const captionCompartment = new Compartment()
const captionDialogOpen = ref(false)
const captionName = ref(``)
let captionTarget: { from: number, to: number, raw: string, postId: string | undefined } | null = null

function openImageCaption(event: Event) {
  const detail = (event as CustomEvent<{ from: number, to: number, raw: string }>).detail
  captionTarget = { ...detail, postId: currentPost.value?.id }
  captionName.value = readImageCaption(detail.raw, themeStore.legend)
  captionDialogOpen.value = true
}

function saveImageCaption(clear = false) {
  const view = codeMirrorView.value
  const target = captionTarget
  if (!view || !target || currentPost.value?.id !== target.postId || view.state.doc.sliceString(target.from, target.to) !== target.raw) {
    captionDialogOpen.value = false
    toast.info(`图片内容已变化，请重新打开名称编辑`)
    return
  }
  view.dispatch({ changes: { from: target.from, to: target.to, insert: renameImageCaption(target.raw, clear ? `` : captionName.value) } })
  captionDialogOpen.value = false
}

watch(() => themeStore.legend, (legend) => {
  codeMirrorView.value?.dispatch({ effects: captionCompartment.reconfigure(imageCaptionLegend.of(legend)) })
})
const cursorSyncTimer = ref<NodeJS.Timeout>()
const skipCursorDrivenPreviewSync = ref(false)
let editorFlashTimer: ReturnType<typeof setTimeout> | undefined
let previewFlashTimer: ReturnType<typeof setTimeout> | undefined
let previewBlockPickHintTimer: ReturnType<typeof setTimeout> | undefined
const PREVIEW_BLOCK_PICK_HINT_TIMEOUT_MS = 10_000

function shouldOfferPreviewBlockPickHint() {
  return !uiStore.hasSeenPreviewBlockPickHint
    && !blockSelection.value
    && isBuiltInPreviewExample(currentPost.value?.content, DEFAULT_CONTENT)
}

function dismissPreviewBlockPickHint() {
  if (!showPreviewBlockPickHint.value)
    return
  clearTimeout(previewBlockPickHintTimer)
  previewBlockPickHintTimer = undefined
  uiStore.dismissPreviewBlockPickHint()
}

function schedulePreviewBlockPickHintDismissal() {
  clearTimeout(previewBlockPickHintTimer)
  previewBlockPickHintTimer = setTimeout(dismissPreviewBlockPickHint, PREVIEW_BLOCK_PICK_HINT_TIMEOUT_MS)
}

function getCurrentEditorContent() {
  return currentPost.value?.content ?? posts.value[currentPostIndex.value]?.content ?? ``
}

function normalizeCurrentPostMediaLayouts(post = currentPost.value) {
  if (!post) {
    return null
  }

  const repairedContent = repairIndentedMediaLayoutBlocks(post.content)
  if (repairedContent === post.content) {
    return repairedContent
  }

  postStore.updatePostContent(post.id, repairedContent)
  return repairedContent
}

function syncEditorDocument(force = false) {
  const view = codeMirrorView.value
  if (!view)
    return

  const nextContent = normalizeCurrentPostMediaLayouts() ?? getCurrentEditorContent()
  const currentContent = view.state.doc.toString()

  if (!force && currentContent === nextContent) {
    return
  }

  view.dispatch({
    changes: {
      from: 0,
      to: currentContent.length,
      insert: nextContent,
    },
  })
}

function ensureEditorPaint() {
  const view = codeMirrorView.value
  if (!view)
    return

  const selection = view.state.selection.main
  const repaint = () => {
    const activeView = codeMirrorView.value
    if (!activeView)
      return

    activeView.requestMeasure()
    activeView.dispatch({
      selection: {
        anchor: selection.anchor,
        head: selection.head,
      },
      effects: EditorView.scrollIntoView(selection.head, { y: `nearest` }),
    })
  }

  requestAnimationFrame(repaint)
  requestAnimationFrame(() => requestAnimationFrame(repaint))
  setTimeout(repaint, 120)
  setTimeout(repaint, 320)
}

function normalizeText(text: string) {
  return text
    .replace(/\s+/g, ` `)
    .trim()
}

function parseMarkdownHeadingLine(line: string): { level: number, title: string } | null {
  if (!line.startsWith(`#`)) {
    return null
  }

  let level = 0
  while (level < line.length && line[level] === `#` && level < 6) {
    level++
  }

  if (level === 0 || line[level] !== ` `) {
    return null
  }

  const title = normalizeText(line.slice(level + 1).replace(/#+\s*$/, ``))
  if (!title) {
    return null
  }

  return { level, title }
}

function scrollPreviewToElement(el: HTMLElement, behavior: ScrollBehavior = `auto`) {
  const container = previewRef.value
  if (!container)
    return

  const cRect = container.getBoundingClientRect()
  const eRect = el.getBoundingClientRect()
  const inView = eRect.top >= cRect.top + 32 && eRect.bottom <= cRect.bottom - 32

  if (inView) {
    return
  }

  // 只滚预览这一个容器。scrollIntoView 会把每一层可滚动祖先都滚一遍，
  // 外面的工作区容器是 overflow 隐藏的，被滚上去之后没有滚动条能让用户拉回来
  const centered = eRect.top - cRect.top - (cRect.height - Math.min(eRect.height, cRect.height)) / 2
  container.scrollTo({ top: container.scrollTop + centered, behavior })
}

function findHeadingElementInPreview(title: string, level?: number) {
  const headings = document.querySelectorAll<HTMLElement>(`#output [data-heading]`)
  const normalizedTitle = normalizeText(title)

  for (const heading of headings) {
    if (level && Number(heading.tagName.slice(1)) !== level)
      continue
    if (readPreviewElementText(heading) === normalizedTitle) {
      return heading
    }
  }

  for (const heading of headings) {
    if (level && Number(heading.tagName.slice(1)) !== level)
      continue
    if (readPreviewElementText(heading).includes(normalizedTitle)) {
      return heading
    }
  }
}

function findHeadingPosInEditor(title: string, level?: number) {
  const view = codeMirrorView.value
  if (!view)
    return null

  const doc = view.state.doc
  const normalizedTitle = normalizeText(title)

  for (let lineNo = 1; lineNo <= doc.lines; lineNo++) {
    const line = doc.line(lineNo)
    const parsed = parseMarkdownHeadingLine(line.text)
    if (!parsed)
      continue

    if (level && parsed.level !== level)
      continue

    const headingTitle = parsed.title
    if (headingTitle === normalizedTitle || headingTitle.includes(normalizedTitle) || normalizedTitle.includes(headingTitle)) {
      return line.from
    }
  }

  return null
}

function findTextPosInEditor(text: string) {
  const view = codeMirrorView.value
  if (!view)
    return null

  const docText = view.state.doc.toString()
  const normalized = normalizeText(text)
  if (!normalized)
    return null

  const candidates = [
    normalized,
    normalized.slice(0, 80),
    normalized.slice(0, 40),
    normalized.slice(0, 20),
  ].filter(item => item.length >= 6)

  for (const candidate of candidates) {
    const pos = docText.indexOf(candidate)
    if (pos !== -1) {
      return pos
    }
  }

  return null
}

function focusEditorAtPos(pos: number) {
  const view = codeMirrorView.value
  if (!view)
    return

  skipCursorDrivenPreviewSync.value = true
  view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: `center` }),
  })
  view.focus()

  setTimeout(() => {
    skipCursorDrivenPreviewSync.value = false
  }, 180)
}

function flashEditorRange(from: number, to: number) {
  const view = codeMirrorView.value
  if (!view)
    return

  clearTimeout(editorFlashTimer)
  view.dispatch({
    effects: [
      editorSourceFlashEffect.of({ from, to }),
      embeddedProjectionFlashEffect.of({ from, to }),
    ],
  })
  editorFlashTimer = setTimeout(() => {
    codeMirrorView.value?.dispatch({
      effects: [
        editorSourceFlashEffect.of(null),
        embeddedProjectionFlashEffect.of(null),
      ],
    })
  }, 2400)
}

function flashPreviewElement(element: HTMLElement) {
  clearTimeout(previewFlashTimer)
  previewRef.value?.querySelectorAll(`.preview-source-sync-flash`).forEach((node) => {
    node.classList.remove(`preview-source-sync-flash`)
  })
  // 同一段连续点击时也要重新播放动画。
  void element.offsetWidth
  element.classList.add(`preview-source-sync-flash`)
  previewFlashTimer = setTimeout(() => {
    element.classList.remove(`preview-source-sync-flash`)
  }, 2400)
}

function findPreviewSourceElement(kind: string, ordinal: number) {
  return previewRef.value?.querySelector<HTMLElement>(
    `#output [data-src-kind="${kind}"][data-src-ordinal="${ordinal}"]`,
  ) ?? null
}

function flashPreviewForEditorPosition(position: number) {
  // 写页显示原文预览；#output 的语义锚点属于隐藏的排版预览。
  if (step.value === `write`)
    return

  const content = getCurrentEditorContent()
  const entries = parseBlockEntries(content)
  let blockIndex = entries.findIndex(entry => position >= entry.from && position <= entry.to)

  if (blockIndex < 0) {
    const projection = findEmbeddedContentRanges(content).find(range => (
      Boolean(range.replacement) && position >= range.from && position <= range.to
    ))
    if (projection) {
      blockIndex = entries.findIndex(entry => entry.from >= projection.from && entry.to <= projection.to)
    }
  }

  const element = blockIndex >= 0
    ? previewRef.value?.querySelectorAll<HTMLElement>(`#output section.md-block`)[blockIndex]
    : (() => {
        const source = resolveMarkdownSourceAtPosition(content, position)
        return source ? findPreviewSourceElement(source.kind, source.ordinal) : null
      })()

  if (element) {
    scrollPreviewToElement(element)
    flashPreviewElement(element)
  }
}

function syncPreviewToEditorCursor() {
  if (step.value === `write` || skipCursorDrivenPreviewSync.value)
    return

  const view = codeMirrorView.value
  if (!view)
    return

  const cursorPos = view.state.selection.main.head
  const doc = view.state.doc
  const cursorLineNo = doc.lineAt(cursorPos).number

  // 优先按“最近标题”进行语义定位，避免图片/代码块造成的高度失真。
  for (let lineNo = cursorLineNo; lineNo >= 1; lineNo--) {
    const text = doc.line(lineNo).text
    const parsed = parseMarkdownHeadingLine(text)
    if (!parsed)
      continue

    const headingEl = findHeadingElementInPreview(parsed.title, parsed.level)
    if (headingEl) {
      scrollPreviewToElement(headingEl)
      return
    }
  }

  // 无可用语义锚点时，退化为轻量比例定位。
  const container = previewRef.value
  if (!container)
    return
  const maxScrollTop = container.scrollHeight - container.offsetHeight
  const ratio = doc.length > 0 ? cursorPos / doc.length : 0
  container.scrollTo({ top: Math.max(0, maxScrollTop * ratio), behavior: `auto` })
}

function scheduleSyncPreviewToEditorCursor() {
  clearTimeout(cursorSyncTimer.value)
  cursorSyncTimer.value = setTimeout(() => {
    syncPreviewToEditorCursor()
  }, 100)
}

function syncEditorToPreviewElement(el: HTMLElement) {
  const tag = el.tagName.toLowerCase()
  let pos: number | null = null

  const sourceKind = el.dataset.srcKind
  const sourceOrdinal = Number(el.dataset.srcOrdinal)
  const sourceRange = sourceKind && Number.isInteger(sourceOrdinal)
    ? resolveMarkdownSourceRange(getCurrentEditorContent(), sourceKind, sourceOrdinal)
    : null

  if (sourceRange) {
    pos = sourceRange.from
    flashEditorRange(sourceRange.from, sourceRange.to)
  }
  else if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag.slice(1))
    const title = readPreviewElementText(el)
    pos = findHeadingPosInEditor(title, level)
  }
  else if (tag === `img`) {
    const img = el as HTMLImageElement
    const alt = normalizeText(img.alt || ``)
    pos = alt ? findTextPosInEditor(alt) : null
    if (pos == null && img.src) {
      pos = findTextPosInEditor(img.src)
    }
  }
  else {
    const text = readPreviewElementText(el)
    pos = findTextPosInEditor(text)
  }

  if (pos != null) {
    focusEditorAtPos(pos)
  }
}

function extractBlockText(element: HTMLElement) {
  const clone = cloneWithoutEditorChrome(element)
  clone.querySelectorAll(`br`).forEach(node => node.replaceWith(`\n`))
  return (clone.textContent || ``)
    .split(`\n`)
    .map(normalizeText)
    .filter(Boolean)
    .join(`\n`)
}

function createNativeBlockSelection(element: HTMLElement) {
  const sourceKind = element.dataset.srcKind
  const sourceOrdinal = Number(element.dataset.srcOrdinal)
  if (!sourceKind || !Number.isInteger(sourceOrdinal)) {
    return null
  }

  const categoryId = sourceKind.startsWith(`heading-`)
    ? `heading`
    : sourceKind === `quote`
      ? `quote`
      : sourceKind.startsWith(`list-`)
        ? `list`
        : sourceKind === `divider`
          ? `divider`
          : null
  const category = blockCategories.find(item => item.id === categoryId)
  const preset = category?.presets[0]
  if (!category || !preset) {
    return null
  }

  const content = editorStore.getContent()
  const range = resolveMarkdownSourceRange(content, sourceKind, sourceOrdinal)
  if (!range) {
    return null
  }

  const state = category.createDefaultState(preset)
  preset.fields.forEach((field) => {
    if (typeof state[field.key] === `string`) {
      state[field.key] = ``
    }
  })

  let title = readPreviewElementText(element)
  if (category.id === `heading`) {
    state.title = title
  }
  else if (category.id === `quote`) {
    const paragraphs = Array.from(element.querySelectorAll<HTMLElement>(`:scope > p`))
      .map(extractBlockText)
      .filter(Boolean)
    const quote = paragraphs.join(`\n`) || title
    state.quote = quote
    title = quote
  }
  else if (category.id === `list`) {
    const items = Array.from(element.querySelectorAll<HTMLElement>(`li`))
      .map((item) => {
        const clone = item.cloneNode(true) as HTMLElement
        clone.querySelectorAll(`ul, ol, .listitem-marker, [${WECHAT_EDITOR_ONLY_ATTR}]`).forEach(node => node.remove())
        return normalizeText(clone.textContent || ``)
      })
      .filter(Boolean)
      .slice(0, 6)
    items.forEach((item, index) => {
      state[`item${index + 1}`] = item
    })
    title = items[0] || `列表`
  }

  return {
    category: category.id,
    from: range.from,
    to: range.to,
    sourceKind,
    sourceOrdinal,
    state,
    title,
  }
}

function createExistingBlockSelection(element: HTMLElement) {
  const outputElement = element.closest(`#output`)
  if (!outputElement) {
    return null
  }

  const blockElements = Array.from(outputElement.querySelectorAll<HTMLElement>(`section.md-block`))
  const index = blockElements.indexOf(element)
  const block = parseBlockEntries(editorStore.getContent())[index]
  if (!block) {
    return null
  }

  return {
    category: block.category,
    from: block.from,
    to: block.to,
    presetId: block.presetId,
    state: { ...block.state },
    title: block.title,
    sourceKind: block.sourceKind,
  }
}

function isSameBlockSelection(
  left: typeof blockSelection.value,
  right: NonNullable<typeof blockSelection.value>,
) {
  if (!left)
    return false
  if (left.from === right.from && left.to === right.to)
    return true
  return Boolean(
    left.sourceKind
    && right.sourceKind
    && left.sourceKind === right.sourceKind
    && left.sourceOrdinal
    && left.sourceOrdinal === right.sourceOrdinal,
  )
}

function findSelectedPreviewElement(root?: HTMLElement | null) {
  const outputElement = root ?? document.getElementById(`output`)
  if (!outputElement)
    return null

  if (mediaTarget.value && !blockSelection.value) {
    if (mediaTarget.value.kind === `media`) {
      return outputElement.querySelectorAll<HTMLElement>(`section.md-media-block`)[mediaTarget.value.index] ?? null
    }
    return outputElement.querySelectorAll<HTMLElement>(`[data-src-kind="image"]`)[mediaTarget.value.index] ?? null
  }

  const selection = blockSelection.value
  if (!selection)
    return null

  if (selection.presetId) {
    const entries = parseBlockEntries(editorStore.getContent())
    let index = entries.findIndex(entry => (
      entry.from === selection.from
      && entry.presetId === selection.presetId
    ))
    if (index < 0) {
      index = entries.findIndex(entry => (
        entry.presetId === selection.presetId && entry.category === selection.category
      ))
    }
    if (index >= 0)
      return outputElement.querySelectorAll<HTMLElement>(`section.md-block`)[index] ?? null
  }

  if (selection.sourceKind && selection.sourceOrdinal) {
    return outputElement.querySelector<HTMLElement>(
      `[data-src-kind="${selection.sourceKind}"][data-src-ordinal="${selection.sourceOrdinal}"]`,
    )
  }

  return null
}

function applyBlockSelectionHighlight() {
  document.querySelectorAll<HTMLElement>(`#output`).forEach((outputElement) => {
    outputElement.querySelectorAll(`.preview-block-selected`).forEach(element => element.classList.remove(`preview-block-selected`))
    findSelectedPreviewElement(outputElement)?.classList.add(`preview-block-selected`)
  })
}

function previewPaperElement() {
  return previewRef.value?.querySelector<HTMLElement>(`.preview`) ?? null
}

function positionFloatingBlockBar() {
  if (!showFloatingBlockBar.value) {
    floatAnchor.value = null
    return
  }
  const container = previewPaperElement()
  const selected = findSelectedPreviewElement()
  if (!container || !selected) {
    floatAnchor.value = null
    return
  }

  const containerRect = container.getBoundingClientRect()
  const selectedRect = selected.getBoundingClientRect()
  const barHeight = 36
  const gap = 8
  let top = selectedRect.top - containerRect.top - barHeight - gap
  if (top < 8)
    top = selectedRect.bottom - containerRect.top + gap
  let left = selectedRect.left - containerRect.left
  const maxLeft = Math.max(8, containerRect.width - 280)
  left = Math.min(Math.max(8, left), maxLeft)
  floatAnchor.value = { top, left }
}

function withPreviewScrollLock(run: () => void) {
  const wrapper = previewRef.value
  const before = findSelectedPreviewElement()?.getBoundingClientRect().top
  const cursor = codeMirrorView.value?.state.selection.main.anchor
  run()
  nextTick(() => {
    applyBlockSelectionHighlight()
    const afterEl = findSelectedPreviewElement()
    if (wrapper && before != null && afterEl) {
      const delta = afterEl.getBoundingClientRect().top - before
      if (Math.abs(delta) > 0.5)
        wrapper.scrollTop += delta
    }
    const view = codeMirrorView.value
    if (view && cursor != null && view.state.selection.main.anchor !== cursor) {
      view.dispatch({ selection: { anchor: cursor } })
    }
    positionFloatingBlockBar()
  })
}

function closeFloatingBlockBar() {
  blockTrialStore.commit()
  blockSelectionStore.clear()
  blockTrialStore.clearMedia()
  floatAnchor.value = null
  floatHasFocus.value = false
}

function applyPreviewBlockPickHint() {
  document.querySelectorAll<HTMLElement>(`#output`).forEach((outputElement) => {
    applyPreviewBlockPickHintToElement(outputElement, showPreviewBlockPickHint.value)
  })
}

function expandSelectedScrollWindow(button: HTMLElement) {
  const mediaBlock = button.closest<HTMLElement>(`.md-media-block`)
  const blocks = [...(previewRef.value?.querySelectorAll<HTMLElement>(`.md-media-block`) ?? [])]
  const index = mediaBlock ? blocks.indexOf(mediaBlock) : -1
  if (index < 0) {
    toast.error(`没有找到可展开的长图视窗`)
    return
  }

  const next = expandScrollWindowToFullImage(editorStore.getContent(), index)
  if (!next) {
    toast.error(`没有找到可展开的长图视窗`)
    return
  }

  editorStore.importContent(next)
  if (currentPost.value) {
    postStore.updatePostContent(currentPost.value.id, next)
  }
  renderStore.render(next)
  toast.success(`已改成整幅长图`)
}

async function sliceSelectedScrollWindow(button: HTMLElement) {
  const mediaBlock = button.closest<HTMLElement>(`.md-media-block`)
  const blocks = [...(previewRef.value?.querySelectorAll<HTMLElement>(`.md-media-block`) ?? [])]
  const index = mediaBlock ? blocks.indexOf(mediaBlock) : -1
  if (index < 0) {
    toast.error(`没有找到可切片的长图`)
    return
  }

  const parsed = parseMediaLayoutBlocks(editorStore.getContent())[index]
  const sourceUrl = parsed?.form.images[0]?.url.trim() || ``
  if (!sourceUrl) {
    toast.error(`这张长图没有可下载的地址`)
    return
  }

  try {
    const mpConfig = await getMpUploadConfig()
    const sourceFile = await loadImageFileFromUrl(sourceUrl, mpConfig?.proxyOrigin || ``)
    const slices = await sliceImageFileVertically(sourceFile)
    if (slices.length === 0) {
      toast.error(`这张图不够长，不必切片`)
      return
    }

    const canUploadToMp = Boolean(mpConfig?.appID && mpConfig?.appsecret)
    const urls: string[] = []
    let fallbackHint = ``
    for (const slice of slices) {
      const published = await resolveSlicedImageUrl(slice.file, {
        toDataUrl: file => toBase64(file),
        uploadToMp: canUploadToMp ? file => uploadFileToMp(file) : undefined,
        uploadToHost: canUploadToMp
          ? undefined
          : isAssetLibraryEnabled()
            ? async (_content, file) => upload(file)
            : (content, file) => fileUpload(content, file),
      })
      urls.push(published.url)
      fallbackHint ||= published.fallback || ``
    }

    const next = replaceScrollWindowWithSlicedImages(editorStore.getContent(), index, urls)
    if (!next) {
      toast.error(`没有找到可切片的长图`)
      return
    }

    editorStore.importContent(next)
    if (currentPost.value) {
      postStore.updatePostContent(currentPost.value.id, next)
    }
    renderStore.render(next)
    toast.success(`已切成 ${urls.length} 张`)
    if (fallbackHint) {
      toast.warning(fallbackHint)
    }
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : `切片失败`)
  }
}

// 悬停在已插入板块上时，在其右上角浮出一个删除按钮。
// 用浮层而不是往预览 DOM 里插节点，避免按钮混进公众号复制产物。
const hoveredBlockElement = shallowRef<HTMLElement | null>(null)
const hoveredBlockAnchor = ref<{ top: number, left: number } | null>(null)
const hoveredRemoveTitle = computed(() => {
  if (hoveredBlockElement.value?.matches(`[data-src-kind="image"]`)) {
    return `删除这张图片`
  }
  if (hoveredBlockElement.value?.matches(`section.md-media-block`)) {
    return `删除这个图片组件`
  }
  return `删除这个板块`
})

const hoverInset = 10
let hoverHideTimer: ReturnType<typeof setTimeout> | undefined

function measureHoveredBlock() {
  const element = hoveredBlockElement.value
  const container = element?.closest<HTMLElement>(`.preview`)
  if (!element || !container) {
    hoveredBlockAnchor.value = null
    return
  }

  const containerRect = container.getBoundingClientRect()
  const blockRect = element.getBoundingClientRect()
  if (blockRect.bottom < containerRect.top || blockRect.top > containerRect.bottom) {
    hoveredBlockAnchor.value = null
    return
  }

  // 按钮压在板块内侧而不是骑在边线上，这样从板块移到按钮的过程中指针始终没离开板块
  hoveredBlockAnchor.value = {
    top: blockRect.top - containerRect.top + hoverInset,
    left: blockRect.right - containerRect.left - hoverInset,
  }
}

function cancelHoverHide() {
  if (hoverHideTimer) {
    clearTimeout(hoverHideTimer)
    hoverHideTimer = undefined
  }
}

function handlePreviewPointerMove(event: PointerEvent) {
  const target = event.target as HTMLElement | null

  // 指针落在按钮自身上时按钮必须留住，否则移过去的一瞬间它就消失了
  if (target?.closest(`.preview-block-remove`)) {
    cancelHoverHide()
    return
  }

  const block = target?.closest<HTMLElement>(`#output section.md-block`)
    ?? target?.closest<HTMLElement>(`#output section.md-media-block`)
    ?? target?.closest<HTMLElement>(`#output [data-src-kind="image"]`)
    ?? null

  if (!block) {
    if (hoveredBlockElement.value && !hoverHideTimer) {
      hoverHideTimer = setTimeout(() => {
        hoverHideTimer = undefined
        hoveredBlockElement.value = null
        hoveredBlockAnchor.value = null
      }, 180)
    }
    return
  }

  cancelHoverHide()
  if (block === hoveredBlockElement.value) {
    return
  }
  hoveredBlockElement.value = block
  measureHoveredBlock()
}

function clearHoveredBlock() {
  cancelHoverHide()
  hoveredBlockElement.value = null
  hoveredBlockAnchor.value = null
}

function handlePreviewScroll() {
  if (hoveredBlockElement.value) {
    measureHoveredBlock()
  }
  positionFloatingBlockBar()
}

function deleteHoveredBlock() {
  const element = hoveredBlockElement.value
  if (!element) {
    return
  }

  const current = editorStore.getContent()
  let range: { from: number, to: number } | null = null
  let deletedLabel = `板块`

  if (element.matches(`section.md-block`)) {
    range = createExistingBlockSelection(element)
  }
  else if (element.matches(`section.md-media-block`)) {
    const previewBlocks = Array.from(element.closest(`#output`)?.querySelectorAll<HTMLElement>(`section.md-media-block`) ?? [])
    const blockIndex = previewBlocks.indexOf(element)
    range = parseMediaLayoutBlocks(current)[blockIndex] ?? null
    deletedLabel = `图片组件`
  }
  else {
    const sourceKind = element.dataset.srcKind
    const sourceOrdinal = Number(element.dataset.srcOrdinal)
    range = sourceKind && Number.isInteger(sourceOrdinal)
      ? resolveMarkdownSourceRange(current, sourceKind, sourceOrdinal)
      : null
    deletedLabel = `图片`
  }

  if (!range) {
    toast.error(`没能定位该内容，请在正文中删除`)
    return
  }

  let { from, to } = range
  while (from > 0 && /[\t ]/.test(current[from - 1])) {
    from -= 1
  }
  while (to < current.length && /[\t ]/.test(current[to])) {
    to += 1
  }
  if (current[from - 1] === `\n` && current[to] === `\n`) {
    to += 1
  }

  const next = `${current.slice(0, from)}${current.slice(to)}`
  editorStore.importContent(next)
  if (currentPost.value) {
    postStore.updatePostContent(currentPost.value.id, next)
  }
  renderStore.render(next)
  blockSelectionStore.clear()
  clearHoveredBlock()
  toast.success(`已删除该${deletedLabel}`)
}

async function handlePreviewContextMenu(event: MouseEvent) {
  const selected = window.getSelection()?.toString() ?? ``
  if (!selected.trim())
    return
  event.preventDefault()
  try {
    await copyPlain(selected)
    toast.success(`已复制选中文字`)
  }
  catch {
    toast.error(`复制失败`)
  }
}

function handlePreviewContentClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (!target)
    return

  const expandButton = target.closest<HTMLElement>(`[data-mobi-wechat-diff-action="${WECHAT_PREVIEW_DIFF_EXPAND_SCROLL_ACTION}"]`)
  if (expandButton) {
    event.preventDefault()
    event.stopPropagation()
    expandSelectedScrollWindow(expandButton)
    return
  }

  const sliceButton = target.closest<HTMLElement>(`[data-mobi-wechat-diff-action="${WECHAT_PREVIEW_DIFF_SLICE_SCROLL_ACTION}"]`)
  if (sliceButton) {
    event.preventDefault()
    event.stopPropagation()
    void sliceSelectedScrollWindow(sliceButton)
    return
  }

  if (showPreviewBlockPickHint.value) {
    document.querySelectorAll(`[${WECHAT_EDITOR_ONLY_ATTR}="block-pick-hint"]`).forEach(node => node.remove())
    uiStore.dismissPreviewBlockPickHint()
  }

  const existingBlock = target.closest<HTMLElement>(`section.md-block`)
  const nativeBlock = target.closest<HTMLElement>(`[data-src-kind][data-src-ordinal]`)
  const nextSelection = (existingBlock && createExistingBlockSelection(existingBlock))
    || (nativeBlock && createNativeBlockSelection(nativeBlock))
    || null

  if (nextSelection) {
    const existingBlockIndex = existingBlock
      ? Array.from(previewRef.value?.querySelectorAll<HTMLElement>(`#output section.md-block`) ?? []).indexOf(existingBlock)
      : -1
    const nativeSourceKind = nativeBlock?.dataset.srcKind
    const nativeSourceOrdinal = Number(nativeBlock?.dataset.srcOrdinal)
    // 再点同一块是继续换样子，不要取消选中：取消之后检查器被卸掉，下一次点击就像失灵。
    if (!isSameBlockSelection(blockSelection.value, nextSelection)) {
      blockTrialStore.commit({ close: false })
      blockSelectionStore.select(nextSelection, { libraryOpen: !isLibraryCollapsed.value })
    }
    blockTrialStore.clearMedia()
    const libraryFocus = resolvePreviewLibraryFocus({
      libraryCollapsed: isLibraryCollapsed.value,
      kind: `block`,
      category: nextSelection.category,
    })
    if (libraryFocus.action === `switch`)
      uiStore.focusBlockLibrary(nextSelection.category)
    flashEditorRange(nextSelection.from, nextSelection.to)
    focusEditorAtPos(nextSelection.from)
    nextTick(() => {
      const currentElement = existingBlockIndex >= 0
        ? previewRef.value?.querySelectorAll<HTMLElement>(`#output section.md-block`)[existingBlockIndex]
        : nativeSourceKind && Number.isInteger(nativeSourceOrdinal)
          ? findPreviewSourceElement(nativeSourceKind, nativeSourceOrdinal)
          : null
      if (currentElement) {
        flashPreviewElement(currentElement)
      }
      // 打开板块面板会让编辑器重新布局，投影节点可能随之重建，需要在布局完成后再补一次。
      flashEditorRange(nextSelection.from, nextSelection.to)
    })
    return
  }

  blockTrialStore.commit()
  blockSelectionStore.clear()

  // 图片归图文排版管，它不在 blockSelection 的七个类别里，得单独把板块库切过去
  const mediaBlock = target.closest<HTMLElement>(`.md-media-block`)
  if (!isFeatureRetired(`imageLayout`) && mediaBlock) {
    // 正文里第几个图文块，就回填第几个：解析出来的顺序和预览里的渲染顺序一致
    const blocks = [...(previewRef.value?.querySelectorAll<HTMLElement>(`.md-media-block`) ?? [])]
    const index = blocks.indexOf(mediaBlock)
    blockTrialStore.setMediaTarget({ kind: `media`, index: Math.max(0, index) })
    uiStore.focusBlockLibrary(`image`, index >= 0 ? index : undefined)
    nextTick(positionFloatingBlockBar)
    return
  }
  if (!isFeatureRetired(`imageLayout`) && target.closest(`img, figure`)) {
    const imageEl = target.closest<HTMLElement>(`[data-src-kind="image"]`) ?? target.closest(`img, figure`)
    const images = [...(previewRef.value?.querySelectorAll<HTMLElement>(`[data-src-kind="image"]`) ?? [])]
    const index = imageEl ? images.indexOf(imageEl) : -1
    blockTrialStore.setMediaTarget({ kind: `image`, index: Math.max(0, index) })
    uiStore.focusBlockLibrary(`image`)
    nextTick(positionFloatingBlockBar)
    return
  }

  blockTrialStore.clearMedia()
  floatAnchor.value = null

  const sourceElement = target.closest<HTMLElement>(`[data-src-kind][data-src-ordinal]`)
  const block = sourceElement
    ?? target.closest(`h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,td,th,img`) as HTMLElement | null
  if (!block)
    return

  flashPreviewElement(block)
  syncEditorToPreviewElement(block)
}

const searchTabRef
  = useTemplateRef<InstanceType<typeof SearchTab>>(`searchTabRef`)

// 用于存储待处理的搜索请求
const pendingSearchRequest = ref<{ selected: string } | null>(null)

function openSearchWithSelection(view: EditorView) {
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to).trim()

  if (searchTabRef.value) {
    // SearchTab 已准备好，直接使用
    if (selected) {
      searchTabRef.value.setSearchWord(selected)
    }
    else {
      searchTabRef.value.showSearchTab = true
    }
  }
  else {
    // SearchTab 还没准备好，保存请求
    pendingSearchRequest.value = { selected }
  }
}

function openReplaceWithSelection(view: EditorView) {
  const selection = view.state.selection.main
  const selected = view.state.doc.sliceString(selection.from, selection.to).trim()

  if (searchTabRef.value) {
    // SearchTab 已准备好，直接使用
    searchTabRef.value.setSearchWithReplace(selected)
  }
  else {
    // SearchTab 还没准备好，通过 UI Store 触发
    uiStore.openSearchTab(selected, true)
  }
}

// 监听 searchTabRef 的变化，处理待处理的请求
watch(searchTabRef, (newRef) => {
  if (newRef && pendingSearchRequest.value) {
    const { selected } = pendingSearchRequest.value
    if (selected) {
      newRef.setSearchWord(selected)
    }
    else {
      newRef.showSearchTab = true
    }
    pendingSearchRequest.value = null
  }
})

// 监听 UI Store 中的搜索请求
const { searchTabRequest } = storeToRefs(uiStore)
watch(searchTabRequest, (request) => {
  if (request && searchTabRef.value) {
    const { word, showReplace } = request

    // 根据是否需要替换功能，调用不同的方法
    if (showReplace) {
      searchTabRef.value.setSearchWithReplace(word)
    }
    else {
      if (word) {
        searchTabRef.value.setSearchWord(word)
      }
      else {
        searchTabRef.value.showSearchTab = true
      }
    }

    // 清除请求
    uiStore.clearSearchTabRequest()
  }
})

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key === `\\` && step.value === `write`) {
    e.preventDefault()
    uiStore.setViewModeByUser(viewMode.value === `edit` ? `split` : `edit`)
    return
  }

  // 处理 ESC 键关闭搜索
  const editorView = codeMirrorView.value

  if (e.key === `Escape` && searchTabRef.value?.showSearchTab) {
    searchTabRef.value.showSearchTab = false
    e.preventDefault()
    editorView?.focus()
    return
  }

  if (!showFloatingBlockBar.value && !blockTrialStore.isActive)
    return

  const active = document.activeElement
  const cmHasFocus = Boolean(active?.closest(`.cm-editor`))
  if ((e.metaKey || e.ctrlKey) && (e.key === `z` || e.key === `Z`) && !e.shiftKey && floatHasFocus.value) {
    e.preventDefault()
    blockTrialStore.cancel()
    blockSelectionStore.clear()
    blockTrialStore.clearMedia()
    floatAnchor.value = null
    return
  }
  if (cmHasFocus && (e.key === `ArrowLeft` || e.key === `ArrowRight` || e.key === `Enter`))
    return

  if (!shouldHandleFloatHotkey(e.key, { floatHasFocus: floatHasFocus.value }))
    return

  if (e.key === `Escape`) {
    e.preventDefault()
    blockTrialStore.cancel()
    blockSelectionStore.clear()
    blockTrialStore.clearMedia()
    floatAnchor.value = null
    return
  }
  if (e.key === `ArrowLeft`) {
    e.preventDefault()
    blockTrialStore.step(-1)
    return
  }
  if (e.key === `ArrowRight`) {
    e.preventDefault()
    blockTrialStore.step(1)
    return
  }
  if (e.key === `Enter`) {
    e.preventDefault()
    closeFloatingBlockBar()
  }
}

onMounted(() => {
  // 使用较低优先级确保 CodeMirror 键盘事件先处理
  document.addEventListener(`keydown`, handleGlobalKeydown, { passive: false, capture: false })
  // 捕获阶段监听，任意祖先容器滚动都能让删除按钮跟住板块
  window.addEventListener(`scroll`, handlePreviewScroll, { passive: true, capture: true })
  window.addEventListener(`resize`, positionFloatingBlockBar)
  blockTrialStore.setScrollLock(withPreviewScrollLock)
})

const {
  beforeImageUpload,
  uploadImage,
  isImgLoading,
} = useImageUpload({
  getView: () => codeMirrorView.value,
  closeUploadDialog: () => toggleShowUploadImgDialog(false),
  setupHint: IMAGE_HOST_SETUP_HINT,
})

// 从文件列表中查找一个 md 文件并解析
async function getMd({ list }: { list: { path: string, file: File }[] }) {
  return new Promise<{ str: string, file: File, path: string }>((resolve) => {
    const { path, file } = list.find(item => item.path.match(/\.md$/))!
    const reader = new FileReader()
    reader.readAsText(file!, `UTF-8`)
    reader.onload = (evt) => {
      resolve({
        str: evt.target!.result as string,
        file,
        path,
      })
    }
  })
}

// 转换文件系统句柄中的文件为文件列表
async function showFileStructure(root: any) {
  const result = []
  let cwd = ``
  try {
    const dirs = [root]
    for (const dir of dirs) {
      cwd += `${dir.name}/`
      for await (const [, handle] of dir) {
        if (handle.kind === `file`) {
          result.push({
            path: cwd + handle.name,
            file: await handle.getFile(),
          })
        }
        else {
          result.push({
            path: `${cwd + handle.name}/`,
          })
          dirs.push(handle)
        }
      }
    }
  }
  catch (err) {
    console.error(err)
  }
  return result
}

// 上传 md 中的图片
async function uploadMdImg({
  md,
  list,
}: {
  md: { str: string, path: string, file: File }
  list: { path: string, file: File }[]
}) {
  // 获取所有相对地址的图片
  const mdImgList = [...(md.str.matchAll(/!\[(.*?)\]\((.*?)\)/g) || [])].filter(item => item)
  const root = md.path.match(/.+?\//)![0]
  const resList = await Promise.all<{ matchStr: string, url: string }>(
    mdImgList.map((item) => {
      return new Promise((resolve) => {
        let [, , matchStr] = item
        matchStr = matchStr.replace(/^.\//, ``) // 处理 ./img/ 为 img/ 统一相对路径风格
        const { file }
          = list.find(f => f.path === `${root}${matchStr}`) || {}
        uploadImage(file!, url => resolve({ matchStr, url }))
      })
    }),
  )
  resList.forEach((item) => {
    md.str = md.str
      .replace(`](./${item.matchStr})`, `](${item.url})`)
      .replace(`](${item.matchStr})`, `](${item.url})`)
  })
  if (codeMirrorView.value) {
    codeMirrorView.value.dispatch({
      changes: { from: 0, to: codeMirrorView.value.state.doc.length, insert: md.str },
    })
  }
}

const codeMirrorWrapper = useTemplateRef<ComponentPublicInstance<HTMLDivElement>>(`codeMirrorWrapper`)
// 写页左侧固定目录：编辑栏够宽（目录 + 680 正文放得下）才出现，不够就退回悬浮的目录按钮
const codeMirrorWrapperEl = computed(() => (codeMirrorWrapper.value?.$el ?? codeMirrorWrapper.value ?? null) as HTMLElement | null)
const { width: editorColumnWidth } = useElementSize(codeMirrorWrapperEl)
// 写页预览：把渲染结果里的主题痕迹去掉（编辑器专用提示、锚点、数据标记），只留原文结构
const plainOutput = computed(() => {
  if (step.value !== `write` || typeof DOMParser === `undefined`)
    return ``
  return toPlainPreviewHtml(output.value)
})
// 编辑栏是否够宽，宽到能摆下左侧目录面板（不够宽时「目录」按钮只能开合悬浮浮层）
const outlineFits = computed(() => showWriteOutline(editorColumnWidth.value, aiCompareShown.value))
const showOutline = computed(() => !isMobile.value && step.value === `write` && isOutlineShown.value && viewMode.value !== `preview` && outlineFits.value)

// 目录面板的宽度：右边缘有一条手柄，拖动调，松手记在本机，双击恢复 232。并排对照时目录固定加宽，不能拖
const outlineDrag = useWidthDrag({
  width: () => outlinePanelPx(editorColumnWidth.value, savedPanelWidths.value.outline),
  limits: () => ({
    min: PANEL_WIDTH_LIMITS.outline.min,
    max: Math.max(PANEL_WIDTH_LIMITS.outline.min, Math.min(PANEL_WIDTH_LIMITS.outline.max, editorColumnWidth.value - OUTLINE_GAP_PX - WRITE_CARD_MIN_PX)),
  }),
  commit: px => rememberPanelWidth(`outline`, px),
  reset: () => forgetPanelWidth(`outline`),
})
const outlineWidthPx = computed(() => aiCompareShown.value ? OUTLINE_WIDE_PX : outlineDrag.current.value)

// 排版页双屏：手机和电脑之间的手柄，拖动调手机那一块的宽度（向右拖，手机变宽，电脑让出空间）
const dualPhoneDrag = useWidthDrag({
  width: () => dualPhonePx(savedPanelWidths.value.dualPhone),
  limits: () => PANEL_WIDTH_LIMITS.dualPhone,
  commit: px => rememberPanelWidth(`dualPhone`, px),
  reset: () => forgetPanelWidth(`dualPhone`),
})

// 转换 markdown 中的本地图片为线上图片
function mdLocalToRemote() {
  const dom = codeMirrorWrapper.value
  if (!dom) {
    return
  }

  dom.ondragover = evt => evt.preventDefault()
  dom.ondrop = async (evt) => {
    evt.preventDefault()
    const items = listDataTransferItems(evt.dataTransfer)
    const files = listDroppedFiles(evt.dataTransfer)
    if (!items.length && !files.length) {
      return
    }

    for (const item of items.filter(entry => entry.kind === `file`)) {
      const handle = await getDroppedFileSystemHandle(item)
      if (handle && `kind` in handle && handle.kind === `directory`) {
        const list = (await showFileStructure(handle)) as {
          path: string
          file: File
        }[]
        const md = await getMd({ list })
        uploadMdImg({ md, list })
        continue
      }
      const file = handle && `getFile` in handle
        ? await (handle as FileSystemFileHandle).getFile()
        : item.getAsFile()
      if (file && isImageFile(file) && await beforeImageUpload(file)) {
        uploadImage(file)
      }
    }

    if (!items.length) {
      for (const file of files) {
        if (isImageFile(file) && await beforeImageUpload(file)) {
          uploadImage(file)
        }
      }
    }
  }
}

const changeTimer = ref<NodeJS.Timeout>()

const progressValue = ref(0)
let editorUnmounting = false
const pasteProgressIntervals = new Set<ReturnType<typeof setInterval>>()
let pasteProgressResetTimer: ReturnType<typeof setTimeout> | undefined

// 富文本粘贴转 Markdown：转换库（turndown）按需加载，加载完成前的粘贴走默认流程
let convertPastedHtml: ((html: string) => { markdown: string, skippedImages: number } | null) | null = null
let isInsideCodeFence: ((textBeforeCursor: string) => boolean) | null = null
// Cmd/Ctrl+Shift+V：用户明确要纯文本，跳过转换
let plainPasteRequested = false

function loadPasteMarkdown() {
  if (convertPastedHtml)
    return
  void import(`@/utils/paste-markdown`).then((mod) => {
    convertPastedHtml = mod.pastedHtmlToMarkdownDetailed
    isInsideCodeFence = mod.isInsideCodeFence
  })
}

function notifyPasteConverted(
  view: EditorView,
  from: number,
  converted: { markdown: string, skippedImages: number },
  plainText: string,
  hasImages: boolean,
) {
  const { markdown, skippedImages } = converted
  trackPasteConversion(`converted`, markdown.length, hasImages)
  // Notion、百家号等来源没有把图片放进剪贴板，图片位置会留成 ![需要重新插入图片]()，要让用户知道
  const missing = skippedImages > 0
    ? { description: `来源没有把图片放进剪贴板，位置已标出「需要重新插入图片」，请在原处补上`, duration: 10000 }
    : {}
  const title = skippedImages > 0 ? `已转换为 Markdown，${skippedImages} 张图片需要重新插入` : `已转换为 Markdown`
  // 图片转存会改写这段文本，没法再按原样整段替换回去，所以这种情况不给撤销按钮
  if (hasImages) {
    toast.info(title, missing)
    return
  }
  toast.info(title, {
    ...missing,
    action: {
      label: `撤销转换`,
      onClick: () => {
        const to = from + markdown.length
        if (view.state.doc.sliceString(from, to) !== markdown) {
          toast.warning(`内容已变化，无法撤销转换`)
          return
        }
        view.dispatch({
          changes: { from, to, insert: plainText },
          selection: { anchor: from + plainText.length },
          userEvent: `input.paste`,
        })
        trackPasteConversion(`undone`, markdown.length, false)
        view.focus()
      },
    },
  })
}

function createFormTextArea(dom: HTMLDivElement) {
  // 创建编辑器状态
  const state = EditorState.create({
    doc: getCurrentEditorContent(),
    extensions: [
      markdownSetup({
        onSearch: openSearchWithSelection,
        onReplace: openReplaceWithSelection,
      }),
      embeddedContentVisibility,
      captionCompartment.of(imageCaptionLegend.of(themeStore.legend)),
      embeddedContentProjectionTheme,
      editorSourceFlashField,
      imageTransferDecorations,
      aiRevision(),
      themeCompartment.of(theme(isDark.value)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !update.transactions.some(tr => tr.isUserEvent(`image.transfer`)))
          autoTransfer.schedule()
        if (update.docChanged) {
          const preserveBlockSelection = update.transactions.some(transaction => transaction.annotation(blockSelectionTransaction))
          if (!preserveBlockSelection) {
            blockSelectionStore.clear()
          }
          const userEdit = resolveUserContentEdit(update.transactions)
          if (userEdit) {
            trackContentEdit(userEdit.kind, userEdit.chars)
          }
          const value = update.state.doc.toString()
          const editingPostId = currentPost.value?.id
          clearTimeout(changeTimer.value)
          changeTimer.value = setTimeout(() => {
            editorRefresh()

            const targetPost = editingPostId
              ? posts.value.find(post => post.id === editingPostId)
              : undefined
            if (!targetPost || value === targetPost.content) {
              return
            }

            postStore.updatePostContent(targetPost.id, value)
          }, 300)
        }

        if (shouldSyncPreviewFromEditorUpdate(update, step.value)) {
          scheduleSyncPreviewToEditorCursor()
        }
      }),
      EditorView.domEventHandlers({
        click: (event, view) => {
          const projection = (event.target as HTMLElement | null)?.closest(`.cm-embedded-content-projection`)
          let position: number | null = null
          if (projection) {
            const sourceFrom = Number((projection as HTMLElement).dataset.sourceFrom)
            position = Number.isInteger(sourceFrom) ? sourceFrom : null
          }
          position ??= view.posAtCoords({ x: event.clientX, y: event.clientY })
          if (position != null) {
            flashPreviewForEditorPosition(position)
          }
          return false
        },
        keydown: (event) => {
          plainPasteRequested = (event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === `v`
          return false
        },
        paste: (event, view) => {
          const wantsPlain = plainPasteRequested
          plainPasteRequested = false
          // 1. 处理剪贴板中的文件 (截图/复制文件)
          if (event.clipboardData?.items && [...event.clipboardData.items].some(item => item.kind === `file`)) {
            if (isImgLoading.value) {
              return true
            }
            Promise.all(
              Array.from(event.clipboardData.items, item => item.getAsFile())
                .filter(item => item != null)
                .map(async item => (await beforeImageUpload(item!)) ? item : null),
            ).then((items) => {
              const validItems = items.filter(item => item != null) as File[]
              if (validItems.length === 0) {
                return
              }
              // start progress
              if (editorUnmounting)
                return
              const intervalId = setInterval(() => {
                const newProgress = progressValue.value + 1
                if (newProgress >= 100) {
                  return
                }
                progressValue.value = newProgress
              }, 100)

              pasteProgressIntervals.add(intervalId)
              const processFiles = async () => {
                try {
                  for (const item of validItems) {
                    if (editorUnmounting)
                      return
                    await uploadImage(item)
                  }
                  if (!editorUnmounting)
                    progressValue.value = 100
                }
                finally {
                  clearInterval(intervalId)
                  pasteProgressIntervals.delete(intervalId)
                  if (!editorUnmounting) {
                    clearTimeout(pasteProgressResetTimer)
                    pasteProgressResetTimer = setTimeout(() => {
                      progressValue.value = 0
                    }, 1000)
                  }
                }
              }
              return processFiles()
            }).catch(() => toast.error(`粘贴图片失败`))
            return true
          }

          // 2. 富文本（网页、Word、飞书、Notion 等）转 Markdown
          const plainText = event.clipboardData?.getData(`text/plain`) ?? ``
          let converted: { markdown: string, skippedImages: number } | null = null
          const html = event.clipboardData?.getData(`text/html`)
          if (html && convertPastedHtml && !wantsPlain) {
            const { from } = view.state.selection.main
            if (!isInsideCodeFence?.(view.state.doc.sliceString(0, from)))
              converted = convertPastedHtml(html)
          }

          // 3. 富文本转换后的 Markdown 直接插入；粘贴的外链图原样进入正文，由自动转存接手
          const text = converted?.markdown ?? plainText
          if (text) {
            if (converted) {
              const { from, to } = view.state.selection.main
              view.dispatch({
                changes: { from, to, insert: converted.markdown },
                selection: { anchor: from + converted.markdown.length },
                scrollIntoView: true,
                userEvent: `input.paste`,
              })
              notifyPasteConverted(view, from, converted, plainText, false)
              return true
            }
          }
          return false
        },
      }),
    ],
  })

  // 创建编辑器视图
  const view = markRaw(new EditorView({
    state,
    parent: dom,
  }))

  codeMirrorView.value = view
  view.dom.addEventListener(`mobi-image-caption-edit`, openImageCaption)
  loadPasteMarkdown()
  // 编辑器首次建好：队列按这篇稿子重来；同一篇稿子重建视图则只补扫一次
  if (autoTransferPostId !== currentPost.value?.id) {
    autoTransferPostId = currentPost.value?.id
    autoTransfer.switchPost()
  }
  else {
    autoTransfer.schedule()
  }

  // 返回编辑器 view
  return view
}

function getEditorView() {
  return codeMirrorView.value
}

function flushEditorToPost() {
  const view = getEditorView()
  const post = currentPost.value
  if (!view || !post)
    return

  const value = view.state.doc.toString()
  if (value === post.content)
    return

  postStore.updatePostContent(post.id, value)
}

function destroyEditorView() {
  const view = getEditorView()
  if (!view)
    return

  flushEditorToPost()
  view.destroy()
  codeMirrorView.value = null
  editor.value = null
}

function resolveEditorHost() {
  return resolveLiveEditorHost(editorRef.value, document.getElementById(`editor`))
}

function attachEditorToHost() {
  const host = resolveEditorHost()
  if (!host)
    return

  destroyEditorView()

  const editorView = createFormTextArea(host)
  editor.value = editorView
  normalizeCurrentPostMediaLayouts()
  syncEditorPreviewPanelLayout()
  // 文档刚按当前内容建好，强制整篇替换只会多压一条撤销记录，
  // 再顺带引一次 300ms 之后的重复渲染。重绘交给 ensureEditorPaint。
  syncEditorDocument()
  ensureEditorPaint()
  editorRefresh()
}

function ensureEditorAttached() {
  const host = resolveEditorHost()
  if (!host)
    return

  const view = getEditorView()
  const action = attachOrReparentEditor(host, view?.dom ?? null, attachEditorToHost)
  if (action === `reparent` && view) {
    editor.value = view
    syncEditorPreviewPanelLayout()
    ensureEditorPaint()
  }
}

// 初始化编辑器
onMounted(() => {
  // 初始化渲染器（新主题系统）
  renderStore.initRendererInstance({
    isShowCodeLanguage: themeStore.isShowCodeLanguage,
    isShowLineNumber: themeStore.isShowLineNumber,
    codeBlockFrame: themeStore.codeBlockFrame,
  })

  // 应用主题样式（新主题系统）
  themeStore.applyCurrentTheme()

  nextTick(() => {
    ensureEditorAttached()
    mdLocalToRemote()
  })
})

// 关栏会重建分栏节点；纯预览时宿主也可能晚出现。
// 外层 key 含库列，展开/折叠也会换掉 #editor。CodeMirror 只挂在当时的 DOM 上。
watch([editorRef, viewMode, showStyleRail, showPostRail, showFolderRail, showLibraryColumn], () => {
  nextTick(ensureEditorAttached)
})

// 监听暗色模式变化并更新编辑器主题
watch(isDark, () => {
  if (codeMirrorView.value) {
    codeMirrorView.value.dispatch({
      effects: themeCompartment.reconfigure(theme(isDark.value)),
    })
  }
  // 重新渲染 markdown 以更新 infographic 等扩展的主题
  editorRefresh()
})

// 监听当前文章切换，更新编辑器内容
watch(currentPost, (post) => {
  blockTrialStore.drop()
  blockSelectionStore.clear()
  floatAnchor.value = null
  if (!post || !codeMirrorView.value)
    return

  const nextContent = normalizeCurrentPostMediaLayouts(post) ?? post.content
  const currentContent = codeMirrorView.value.state.doc.toString()
  if (currentContent !== nextContent) {
    syncEditorDocument()
    editorRefresh()
  }
  // 换了一篇稿子：上一篇的转存队列作废，按新稿子重新扫描
  if (post.id !== autoTransferPostId) {
    autoTransferPostId = post.id
    autoTransfer.switchPost()
  }
}, { immediate: true })

watch(() => themeStore.theme, () => {
  blockTrialStore.commit({ toast: false })
  blockSelectionStore.clear()
  blockTrialStore.clearMedia()
  floatAnchor.value = null
})

watch(isMobile, (mobile) => {
  if (!mobile)
    return
  isOpenRightSlider.value = false
  isOpenPostSlider.value = false
  isOpenFolderPanel.value = false
}, { immediate: true })

watch([viewMode, isMobile], ([mode, mobile]) => {
  if (!mobile || mode !== `edit`) {
    return
  }

  nextTick(() => {
    ensureEditorPaint()
  })
})

const { mobileThemeSheet } = storeToRefs(uiStore)
// 「全部 N ›」是半高面板（露出上面的预览）；切到组件页时要更高，放得下组件库
const mobileThemeSheetSize = computed(() => leftColumnPage.value === `theme` ? `half` : `tall`)
const mobileStyleSheet = ref(false)

watch(mobileKeyboardInset, () => {
  const view = codeMirrorView.value
  if (!view)
    return
  view.dispatch({
    scrollIntoView: true,
  })
})

// 历史记录的定时器
let cleanupShellScroll: (() => void) | undefined
let dialogPrefetchTimer: ReturnType<typeof setTimeout> | undefined
let juicePrefetchTimer: ReturnType<typeof setTimeout> | undefined
let juicePrefetchIdle: number | undefined
const historyTimer = ref<NodeJS.Timeout>()
/**
 * scrollIntoView 和焦点管理会顺带把外壳容器也滚上去——它是 overflow 隐藏的，
 * 没有滚动条，用户只能看着整个版面卡在上移的位置，重启才能恢复。
 *
 * 不用 overflow: clip 换掉 hidden：clip 之后这个 flex 子项不再受父级高度约束，
 * 工作区会被预览内容直接撑到几千像素高。这里改成滚动一发生就归零。
 */
onMounted(() => {
  const shell = mainSectionRef.value
  if (!shell) {
    return
  }

  const resetShellScroll = () => {
    if (shell.scrollTop !== 0) {
      shell.scrollTop = 0
    }
    if (shell.scrollLeft !== 0) {
      shell.scrollLeft = 0
    }
  }

  shell.addEventListener(`scroll`, resetShellScroll, { passive: true })
  cleanupShellScroll = () => shell.removeEventListener(`scroll`, resetShellScroll)
})

// 首屏空闲时预取稿子页、发布页的代码（只下载，不挂载）
onMounted(() => prefetchStepPages())

// 复制要用的 juice 也在空闲时先拉好：点复制那一刻再等网络，Safari / Firefox 就不让写剪贴板了
onMounted(() => {
  const warm = () => void preloadJuice().catch(() => {})
  if (typeof requestIdleCallback === `function`)
    juicePrefetchIdle = requestIdleCallback(warm, { timeout: 4000 })
  else
    juicePrefetchTimer = setTimeout(warm, 1500)
})

// 对话框的代码排在两个步骤页之后再预取，不和它们抢带宽
onMounted(() => {
  dialogPrefetchTimer = setTimeout(prefetchDialogs, DIALOG_PREFETCH_DELAY_MS)
})

onMounted(() => {
  // 定时，30 秒记录一次文章的历史记录
  historyTimer.value = setInterval(() => {
    const currentPost = posts.value[currentPostIndex.value]
    if (!currentPost)
      return

    // 与最后一篇记录对比
    const pre = (currentPost.history || [])[0]?.content
    if (pre === currentPost.content) {
      return
    }

    currentPost.history ??= []
    currentPost.history.unshift({
      content: currentPost.content,
      datetime: new Date().toLocaleString(`zh-CN`),
    })

    currentPost.history.length = Math.min(currentPost.history.length, 10)
  }, 30 * 1000)
})

// 销毁时清理定时器和全局事件监听器
onBeforeUnmount(() => {
  editorUnmounting = true
  cleanupShellScroll?.()
  clearTimeout(dialogPrefetchTimer)
  clearTimeout(juicePrefetchTimer)
  if (juicePrefetchIdle !== undefined)
    window.cancelIdleCallback?.(juicePrefetchIdle)
  for (const intervalId of pasteProgressIntervals)
    clearInterval(intervalId)
  clearTimeout(pasteProgressResetTimer)
  clearInterval(historyTimer.value)
  clearTimeout(changeTimer.value)
  clearTimeout(cursorSyncTimer.value)
  clearTimeout(editorFlashTimer)
  clearTimeout(previewFlashTimer)
  clearTimeout(previewBlockPickHintTimer)

  cancelHoverHide()

  // 清理全局事件监听器 - 防止全局事件触发已销毁的组件
  document.removeEventListener(`keydown`, handleGlobalKeydown)
  window.removeEventListener(`scroll`, handlePreviewScroll, { capture: true })
  window.removeEventListener(`resize`, positionFloatingBlockBar)
  blockTrialStore.setScrollLock(null)

  destroyEditorView()
})
</script>

<template>
  <div class="container flex flex-col">
    <Progress v-model="progressValue" class="absolute left-0 right-0 rounded-none" style="height: 2px;" />
    <AppHeader
      @start-copy="startCopy"
      @end-copy="endCopy"
    />
    <!-- 挂在顶栏下面、各步骤共用：写作区在「只看预览」「排版」「发布」时是收起的，放进去会让用户看不到 -->
    <ImageSpaceNotice v-if="isAssetLibraryEnabled()" />

    <DraftsView v-if="step === 'drafts'" ref="draftsViewRef" />
    <PublishView v-if="step === 'publish'" ref="publishViewRef" />
    <main v-show="step !== 'drafts' && step !== 'publish'" class="container-main relative flex flex-1 flex-col">
      <FloatingToc :active="step === 'write' && !showOutline" />
      <div ref="mainSectionRef" class="container-main-section relative flex flex-1 overflow-hidden" :class="{ 'is-write': step === 'write', 'is-layout': step === 'layout', 'is-narrow': layoutNarrow }">
        <ResizablePanelGroup
          class="min-w-0 flex-1"
          direction="horizontal"
        >
          <ResizablePanel
            v-if="showLibraryColumn"
            id="library-rail"
            ref="libraryRailRef"
            :order="1"
            :default-size="libraryRailSizes.default"
            :min-size="libraryRailSizes.min"
            :max-size="libraryRailSizes.max"
            @resize="onLibraryRailResize"
          >
            <ThemeLibraryPage v-if="leftColumnPage === `theme`" />
            <BlockLibraryPage v-else-if="leftColumnPage === `block`" />
            <ImageLibraryPage v-else-if="leftColumnPage === `image`" />
            <RecentPage v-else-if="leftColumnPage === `recent`" />
            <ProfilePage v-else-if="leftColumnPage === `mine`" />
          </ResizablePanel>
          <ResizableHandle v-if="showLibraryColumn" class="hidden md:block" @dragging="rememberRailWidth('library', $event)" />

          <ResizablePanel
            v-if="showPostRail"
            id="post-rail"
            :order="2"
            :default-size="postRailSizes.default"
            :min-size="postRailSizes.min"
            :max-size="postRailSizes.max"
          >
            <PostSlider />
          </ResizablePanel>
          <ResizableHandle v-if="showPostRail" class="hidden md:block" @dragging="rememberRailWidth('post', $event)" />

          <ResizablePanel
            v-if="showFolderRail"
            id="folder-rail"
            :order="3"
            :default-size="folderRailSizes.default"
            :min-size="folderRailSizes.min"
            :max-size="folderRailSizes.max"
          >
            <FolderSourcePanel />
          </ResizablePanel>
          <ResizableHandle v-if="showFolderRail" class="hidden md:block" @dragging="rememberRailWidth('folder', $event)" />

          <ResizablePanel id="workspace-main" :order="4" :min-size="40">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel
                id="editor-panel"
                ref="editorPanelRef"
                :order="1"
                :default-size="editorPreviewDefaultSizes.editor"
                :min-size="editorPanelConfig.min"
                :max-size="editorPanelConfig.max"
                collapsible
                :collapsed-size="0"
              >
                <div
                  v-show="viewMode !== 'preview'"
                  ref="codeMirrorWrapper"
                  class="codeMirror-wrapper relative h-full p-3 md:p-4"
                  :class="{ 'is-keyboard': isMobileKeyboardOpen, 'is-reviewing': aiReviewing, 'is-outline-dragging': outlineDrag.dragging.value }"
                  :style="{ '--outline-w': `${outlineWidthPx}px`, '--mobi-keyboard-inset': `${mobileKeyboardInset}px` }"
                >
                  <OutlineRail v-if="showOutline" :char-count="editorCharCount" :minutes="Math.max(1, readingTime.minutes)" />
                  <div
                    v-if="showOutline && !aiCompareShown"
                    class="outline-resize"
                    :class="{ 'is-dragging': outlineDrag.dragging.value }"
                    :style="{ left: `${outlineWidthPx}px` }"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="调整目录宽度"
                    :aria-valuenow="outlineWidthPx"
                    tabindex="0"
                    title="拖动调整宽度，双击恢复"
                    @pointerdown="outlineDrag.onPointerDown"
                    @keydown="outlineDrag.onKeydown"
                    @dblclick="outlineDrag.onDblclick"
                  />
                  <div class="workspace-panel editor-panel" :class="{ 'has-outline': showOutline, 'is-compare': aiCompareShown }">
                    <AiReviewHeader v-if="!isMobile" />
                    <div v-show="!(aiCompareShown && !isMobile)" class="editor-paper">
                      <textarea
                        ref="titleRef"
                        class="write-title"
                        rows="1"
                        :value="currentPostTitle"
                        aria-label="稿名"
                        @input="resizeTitle"
                        @keydown.enter.prevent="($event.target as HTMLTextAreaElement).blur()"
                        @change="onTitleChange"
                      />
                      <div class="write-meta">
                        <AccountProfileMenu chip />
                        <span class="write-chip">{{ currentThemeLabel }}</span>
                        <span>{{ editorCharCount }} 字<span class="max-md:hidden"> · 约 {{ Math.max(1, readingTime.minutes) }} 分钟</span></span>
                        <span class="ml-auto max-md:hidden">{{ savedLabel }}</span>
                        <EditorTools v-if="!isMobile" :wide="outlineFits" />
                        <button v-if="viewMode === 'edit' && !isMobile" type="button" class="write-chip" @click="uiStore.setViewModeByUser('split')">
                          对照
                        </button>
                      </div>
                      <ImageTransferSummary @jump="jumpToImage" />
                    </div>
                    <AiCompareColumn v-if="aiCompareShown" class="editor-panel__compare" />
                    <div v-show="!aiCompareShown" class="workspace-panel__body editor-panel__body">
                      <SearchTab v-if="codeMirrorView" ref="searchTabRef" :editor-view="codeMirrorView as any" />

                      <div class="editor-panel__canvas">
                        <EditorContextMenu>
                          <div
                            id="editor"
                            ref="editorRef"
                            class="codemirror-container"
                          />
                        </EditorContextMenu>
                      </div>
                    </div>
                    <MarkdownToolbar v-show="!isMobile && !aiCompareShown" />
                  </div>
                </div>
              </ResizablePanel>
              <ResizableHandle v-show="viewMode === 'split'" @dragging="step === 'write' && rememberRailWidth('preview', $event)" />

              <ResizablePanel
                id="preview-panel"
                ref="previewPanelRef"
                :order="3"
                :default-size="editorPreviewDefaultSizes.preview"
                :min-size="previewPanelConfig.min"
                :max-size="previewPanelConfig.max"
                collapsible
                :collapsed-size="0"
              >
                <div v-show="viewMode !== 'edit'" class="preview-stage relative h-full overflow-x-hidden p-3 md:p-4">
                  <div class="workspace-panel preview-panel" :data-device="step === 'layout' ? (isDual ? 'dual' : previewDevice) : undefined" v-bind="previewNightAttrs">
                    <!-- 标题和描述在左栏已经有了，隔两厘米再写一遍只是占地方 -->
                    <div class="workspace-panel__header workspace-panel__header--compact">
                      <!-- 排版页：换主题的撤销提示在预览头左侧，和设备切换同一行，不压稿纸 -->
                      <div v-if="step === 'layout' && !isMobile && themeUndo" class="theme-undo-inline" role="status">
                        <span>已换成「{{ themeUndo.label }}」</span>
                        <button type="button" @click="undoTheme">
                          撤销
                        </button>
                      </div>
                      <div v-if="step === 'write'" class="workspace-panel__copy">
                        <span class="workspace-panel__label">原文预览</span>
                        <span class="write-preview-note">不带主题，换样子去「排版」</span>
                      </div>
                      <div class="workspace-panel__chips">
                        <div v-if="!isMobile" v-sliding-thumb class="device-seg" role="group" aria-label="预览设备">
                          <button type="button" :class="{ 'is-on': stageDevice === 'plain' && !isDual }" :aria-pressed="stageDevice === 'plain' && !isDual" @click="uiStore.setPreviewDevice('plain')">
                            普通
                          </button>
                          <button type="button" :class="{ 'is-on': stageDevice === 'mobile' && !isDual }" :aria-pressed="stageDevice === 'mobile' && !isDual" @click="uiStore.setPreviewDevice('mobile')">
                            手机
                          </button>
                          <button type="button" :class="{ 'is-on': stageDevice === 'desktop' && !isDual }" :aria-pressed="stageDevice === 'desktop' && !isDual" @click="uiStore.setPreviewDevice('desktop')">
                            电脑
                          </button>
                          <button v-if="dualAvailable" type="button" :class="{ 'is-on': isDual }" :aria-pressed="isDual" @click="uiStore.setPreviewDual('on')">
                            双屏
                          </button>
                        </div>
                        <button v-if="step === 'write'" type="button" class="preview-collapse" aria-label="收起对照" title="收起对照" @click="uiStore.setViewModeByUser('edit')">
                          <MobiIcon :icon="PanelRightClose" :size="20" />
                        </button>
                      </div>
                      <!-- 排版页：AI 排版放在预览头最右边，和「下一步」同款主按钮，一眼能看到 -->
                      <Button
                        v-if="aiLayoutEnabled && step === 'layout' && !isMobile"
                        type="button"
                        size="sm"
                        class="ai-layout-cta gap-1.5 rounded-full px-4 font-semibold"
                        data-ai-layout-cta
                        aria-label="AI 排版"
                        title="让 AI 挑板块、推荐主题，先预览再写入，不改你的文字"
                        @click="openAiLayout()"
                      >
                        <MobiIcon :icon="RewriteIcon" />
                        AI 排版
                      </Button>
                    </div>

                    <div
                      class="workspace-panel__body preview-panel__body"
                      :class="{ 'dual-stage': isDual, 'is-dual-dragging': dualPhoneDrag.dragging.value }"
                      :style="isDual ? { '--dual-phone-w': `${dualPhoneDrag.current.value}px` } : undefined"
                    >
                      <div v-if="isDual" class="dual-phone">
                        <DeviceFrame device="mobile" :title="currentPostTitle">
                          <PreviewMirror ref="mirrorRef" />
                        </DeviceFrame>
                      </div>
                      <div
                        v-if="isDual"
                        class="dual-resize"
                        :class="{ 'is-dragging': dualPhoneDrag.dragging.value }"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="调整手机和电脑的宽度"
                        :aria-valuenow="dualPhoneDrag.current.value"
                        tabindex="0"
                        title="拖动调整手机和电脑的宽度，双击恢复"
                        @pointerdown="dualPhoneDrag.onPointerDown"
                        @keydown="dualPhoneDrag.onKeydown"
                        @dblclick="dualPhoneDrag.onDblclick"
                      />
                      <DeviceFrame :device="stageDevice" :title="currentPostTitle" :bare="isMobile">
                        <div
                          id="preview"
                          ref="previewRef"
                          class="preview-wrapper w-full flex justify-center"
                          @scroll.passive="dismissPreviewBlockPickHint"
                        >
                          <div
                            id="output-wrapper"
                            class="w-full max-w-full preview-paper-stack"
                            :class="{ output_night: !backLight }"
                          >
                            <div
                              class="preview mx-auto"
                              :class="{ 'w-full': !previewFrameStyle }"
                              :style="previewFrameStyle"
                              @pointermove="handlePreviewPointerMove"
                              @pointerleave="clearHoveredBlock"
                            >
                              <section v-show="step !== 'write'" id="output" class="w-full" @click="handlePreviewContentClick" @contextmenu="handlePreviewContextMenu" v-html="output" />
                              <!-- 写页只看原文：不带主题、不能点选改样式，换主题去「排版」 -->
                              <section v-if="step === 'write'" class="plain-preview" aria-label="原文预览" v-html="plainOutput" />
                              <FloatingBlockBar
                                v-if="!isMobile && step === 'layout' && floatAnchor && showFloatingBlockBar"
                                :top="floatAnchor.top"
                                :left="floatAnchor.left"
                                @close="closeFloatingBlockBar"
                              />
                              <button
                                v-if="step === 'layout' && hoveredBlockAnchor"
                                type="button"
                                class="preview-block-remove"
                                :style="{ top: `${hoveredBlockAnchor.top}px`, left: `${hoveredBlockAnchor.left}px` }"
                                :title="hoveredRemoveTitle"
                                aria-label="删除整块，不是取消选中"
                                @click.stop="deleteHoveredBlock"
                              >
                                <MobiIcon :icon="X" :size="14" />
                              </button>
                              <div v-if="isCoping" class="loading-mask" aria-busy="true">
                                <div class="loading-mask-box">
                                  <div class="loading-skeleton" aria-hidden="true">
                                    <span />
                                    <span />
                                    <span />
                                    <span />
                                  </div>
                                  <span>正在生成</span>
                                </div>
                              </div>
                            </div>
                          </div>
                          <BackTop
                            target="preview"
                            :right="20"
                            :bottom="isMobile ? 90 : 20"
                          />
                        </div>
                      </DeviceFrame>
                    </div>
                  </div>
                </div>
              </ResizablePanel>

              <ResizableHandle v-if="showStyleRail" class="hidden md:block" @dragging="rememberRailWidth('style', $event)" />
              <ResizablePanel
                v-if="showStyleRail"
                id="style-rail"
                ref="styleRailRef"
                :order="5"
                :default-size="rightPanelDefaultSize"
                :min-size="styleRailSizes.min"
                :max-size="styleRailSizes.max"
                @resize="onStyleRailResize"
              >
                <LayoutStylePanel />
              </ResizablePanel>
            </ResizablePanelGroup>
          </ResizablePanel>
        </ResizablePanelGroup>
        <LayoutNarrow v-if="layoutNarrow" />
      </div>

      <!-- 移动端这几个面板自带全屏抽屉，不参与分栏 -->
      <template v-if="isMobile">
        <PostSlider v-if="!isFeatureRetired('postsPanel') && isOpenPostSlider" />
        <div v-if="!isFeatureRetired('folderPanel') && isOpenFolderPanel" class="fixed inset-0 z-55 bg-background">
          <FolderSourcePanel />
        </div>
      </template>

      <ContentChangeConfirmDialog />
      <Dialog v-model:open="captionDialogOpen">
        <DialogContent>
          <DialogHeader>
            <DialogTitle>图片名称</DialogTitle>
            <DialogDescription>显示在图片下方，并随正文推送到公众号草稿箱。清空后不显示名称。</DialogDescription>
          </DialogHeader>
          <form @submit.prevent="saveImageCaption()">
            <label for="image-caption-name" class="mb-2 block text-sm">名称</label>
            <Input id="image-caption-name" v-model="captionName" placeholder="输入图片名称，可留空" />
            <div class="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" @click="saveImageCaption(true)">
                清空名称
              </Button>
              <Button type="button" variant="outline" @click="captionDialogOpen = false">
                取消
              </Button>
              <Button type="submit">
                保存名称
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <UploadImgDialog v-if="uploadImgDialogMounted" />

      <ImageLayoutDialog v-if="isMobile && imageLayoutDialogMounted" />

      <InsertFormDialog v-if="insertFormDialogMounted" />

      <InsertMpCardDialog v-if="insertMpCardDialogMounted" />

      <ImportMarkdownDialog v-if="importMarkdownDialogMounted" />

      <TemplateDialog v-if="templateDialogMounted" />
      <AiRewritePanel v-if="aiRewritePanelMounted" />
      <AiRevisionBar />
      <AiLayoutDialog v-if="aiLayoutDialogMounted" />
      <AiSettingsDialog v-if="aiSettingsDialogMounted" />
      <AiConsentDialog />

      <AlertDialog v-model:open="isOpenConfirmDialog">
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>提示</AlertDialogTitle>
            <AlertDialogDescription>
              此操作将丢失本地自定义样式，是否继续？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction @click="resetStyle">
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
    <LegalFooter v-if="!(isMobile && (step === 'write' || step === 'layout'))" />
    <MobileDock />
    <AiReviewCard />
    <MobileThemeStrip
      v-if="isMobile && step === 'layout'"
      @open-all="mobileThemeSheet = true"
      @open-style="mobileStyleSheet = true"
      @open-components="uiStore.openBlockLibrary()"
    />
    <BottomSheet v-if="isMobile" v-model:open="mobileThemeSheet" :title="leftColumnPage === 'theme' ? '主题' : '组件'" :size="mobileThemeSheetSize">
      <ThemeLibraryPage v-if="mobileThemeSheet && leftColumnPage === 'theme'" />
      <BlockLibraryPage v-else-if="leftColumnPage === 'block'" />
      <ImageLibraryPage v-else-if="leftColumnPage === 'image'" />
    </BottomSheet>
    <BottomSheet v-if="isMobile" v-model:open="mobileStyleSheet" title="样式">
      <LayoutStylePanel v-if="mobileStyleSheet" />
    </BottomSheet>
  </div>
</template>

<style lang="less" scoped>
@import url('../assets/less/app.less');
</style>

<style lang="less" scoped>
.container {
  height: 100%;
  min-width: 100%;
  padding: 0;
}

.mobile-app-container {
  min-height: 100dvh;
  height: 100dvh;
  background:
    radial-gradient(circle at top center, hsl(var(--accent) / 0.16), transparent 30%),
    linear-gradient(180deg, hsl(var(--background)), hsl(var(--muted) / 0.46));
}

.container-main {
  overflow: hidden;
}

.mobile-app-main {
  gap: 0.25rem;
  padding-bottom: calc(env(safe-area-inset-bottom) + 6rem);
}

.mobile-app-main--editing {
  padding-bottom: calc(env(safe-area-inset-bottom) + 10.6rem);
}

.mobile-app-main--keyboard-open {
  padding-bottom: calc(env(safe-area-inset-bottom) + 5rem);
}

.container-main-section {
  border-color: hsl(var(--border));
  background:
    radial-gradient(circle at left top, hsl(var(--accent) / 0.4), transparent 30%),
    radial-gradient(circle at right top, hsl(var(--primary) / 0.08), transparent 26%),
    linear-gradient(180deg, hsl(var(--background)), hsl(var(--muted) / 0.75));
}

.mobile-app-section {
  border-left: none;
  border-right: none;
  border-bottom: none;
  border-radius: 0;
}

#output-wrapper {
  position: relative;
  user-select: text;
  width: 100%;
  height: auto;
  min-height: 100%;
}

.workspace-panel {
  position: relative;
  display: flex;
  min-height: 0;
  height: 100%;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid hsl(var(--border) / 0.8);
  border-radius: 30px;
  background: linear-gradient(180deg, hsl(var(--card) / 0.98), hsl(var(--card) / 0.94));
  box-shadow:
    0 28px 80px hsl(var(--foreground) / 0.08),
    inset 0 1px 0 hsl(var(--background));
  backdrop-filter: blur(18px);
}

.workspace-panel--mobile-app {
  border-radius: 24px;
  box-shadow:
    0 16px 42px hsl(var(--foreground) / 0.06),
    inset 0 1px 0 hsl(var(--background));
}

.editor-panel,
.preview-panel {
  min-height: 0;
}

.workspace-panel__header {
  position: relative;
  padding: 1.3rem 1.4rem 1rem;
  border-bottom: 1px solid hsl(var(--border) / 0.75);
  background:
    linear-gradient(180deg, hsl(var(--background) / 0.92), hsl(var(--background) / 0.72)),
    radial-gradient(circle at top left, hsl(var(--accent) / 0.22), transparent 48%);
}

/* 简洁模式的标题栏只留一行，把纵向空间让给稿子本身 */
.workspace-panel__header--compact {
  padding: 0.7rem 1rem;
}

.workspace-panel__header--compact .workspace-panel__headline {
  align-items: center;
}

.workspace-panel__header--compact .workspace-panel__copy h2 {
  font-size: var(--mobi-fs-md);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.workspace-panel__header--compact .workspace-chip {
  padding: 0.3rem 0.6rem;
  font-size: var(--mobi-fs-sm);
}

/* 预览栏的静默标签：不跟左栏的文章标题抢层级 */
.workspace-panel__label {
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  letter-spacing: 0.02em;
  color: hsl(var(--muted-foreground));
}

.workspace-panel__headline {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.workspace-panel__copy {
  min-width: 0;
}

.workspace-panel__copy h2 {
  margin: 0;
  overflow: hidden;
  font-size: clamp(1.1rem, 1rem + 0.45vw, 1.45rem);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: hsl(var(--foreground));
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-panel__copy p {
  margin: 0.5rem 0 0;
  max-width: 42rem;
  font-size: var(--mobi-fs-sm);
  line-height: 1.6;
  color: hsl(var(--muted-foreground));
}

.workspace-panel__chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.55rem;
  min-width: 0;
}

.workspace-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 0.4rem 0.72rem;
  border: 1px solid hsl(var(--border));
  border-radius: 999px;
  background: transparent;
  font-size: var(--mobi-fs-sm);
  line-height: 1;
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
  box-shadow: inset 0 1px 0 hsl(var(--background));
}

/* 视觉高度不变，点击范围上下各扩出一截 */
button.workspace-chip::after {
  content: '';
  position: absolute;
  inset: -10px 0;
}

/* 状态标签只是标注当前视图，朱砂留给「复制到公众号」，一屏里只该有一处高饱和 */
/* 强调态只比普通胶囊重一档，线色仍走同一个 token，不另起一套中性墨色 */
.workspace-chip--accent {
  border-color: hsl(var(--border));
  background: hsl(var(--secondary) / 0.7);
  font-weight: 500;
  color: hsl(var(--foreground) / 0.78);
}

.workspace-panel__body {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  padding: 1rem;
}

.codeMirror-wrapper,
.preview-stage {
  position: relative;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.codeMirror-wrapper--mobile,
.preview-stage--mobile {
  width: 100%;
}

.editor-panel__body {
  flex-direction: column;
  gap: 0.75rem;
  overflow: hidden;
  background:
    radial-gradient(circle at top left, hsl(var(--accent) / 0.18), transparent 32%),
    linear-gradient(180deg, hsl(var(--background)), hsl(var(--muted) / 0.52));
}

.editor-panel__body--mobile-app {
  padding-bottom: 0.5rem;
}

.editor-panel__body::before {
  content: '';
  position: absolute;
  inset: 1rem 1rem auto;
  height: 140px;
  border-radius: 24px;
  background: linear-gradient(135deg, hsl(var(--accent) / 0.18), transparent 74%);
  pointer-events: none;
}

.editor-panel__compare {
  margin: 0 16px 8px;
}

.editor-panel__canvas {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  min-height: 0;
}

.codemirror-container {
  position: relative;
  display: flex;
  flex: 1;
  height: 100%;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  border: 1px solid hsl(var(--border) / 0.78);
  border-radius: 24px;
  background: linear-gradient(180deg, hsl(var(--background)), hsl(var(--muted) / 0.36));
  box-shadow:
    inset 0 1px 0 hsl(var(--background)),
    0 20px 50px hsl(var(--foreground) / 0.06);
}

.preview-panel__body {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at top center, hsl(var(--background)), transparent 72%),
    linear-gradient(180deg, hsl(var(--muted) / 0.76), hsl(var(--background)));
}

.preview-wrapper {
  position: relative;
  align-items: flex-start;
  justify-content: center;
  padding: 0 0 2rem;
}

.preview-paper-stack {
  position: relative;
  width: min(100%, 860px);
  padding: 0.6rem 0.4rem 1.2rem;
}

.preview-panel :deep(#output-wrapper > .preview) {
  position: relative;
  z-index: 2;
  min-height: calc(100% - 0.5rem);
  padding: clamp(1.35rem, 2vw, 1.9rem);
  border: 1px solid hsl(var(--border) / 0.82);
  border-radius: 28px;
  background: hsl(var(--background));
  box-shadow:
    0 32px 80px hsl(var(--foreground) / 0.08),
    0 8px 20px hsl(var(--foreground) / 0.05);
}

/*
 * 深色模式只暗化桌面，纸不跟着反色。
 * 正文颜色来自主题 CSS，不会随深浅模式变化，纸一黑就成了深字压深底；
 * 而且这里预览的是发布后的样子，公众号里本来就是白底。
 * 深色主题自己会在 #output 上铺底色，盖在这层之上，不受影响。
 */
.dark .preview-panel:not([data-night]) :deep(#output-wrapper > .preview) {
  background: var(--mobi-paper);
  color: hsl(24 9% 13%);
  box-shadow: var(--mobi-elev-2), var(--mobi-paper-rim);
}

.editor-panel__body :deep(.cm-editor) {
  height: 100% !important;
  background: transparent;
  color: hsl(var(--foreground));
}

.editor-panel__body :deep(.cm-scroller) {
  height: 100%;
  padding: 1.15rem 0 1.6rem !important;
}

.editor-panel--mobile-app :deep(.cm-scroller) {
  padding-bottom: calc(env(safe-area-inset-bottom) + 11rem) !important;
}

.editor-panel--mobile-app.editor-panel--keyboard-open :deep(.cm-scroller) {
  padding-bottom: calc(env(safe-area-inset-bottom) + 5.5rem) !important;
}

.editor-panel__body :deep(.cm-gutters) {
  padding-right: 0.75rem;
  border-right: 1px solid hsl(var(--border) / 0.72);
  background: transparent;
}

.editor-panel__body :deep(.cm-lineNumbers .cm-gutterElement) {
  color: hsl(var(--muted-foreground));
  opacity: 0.75;
}

.editor-panel__body :deep(.cm-content) {
  padding: 0 !important;
  caret-color: var(--mobi-primary);
  font-size: var(--mobi-fs-lg);
  line-height: 30px;
}

.editor-panel__body :deep(.cm-line) {
  padding: 0 1.25rem 0 0.85rem;
}

.editor-panel__body :deep(.cm-activeLine) {
  border-radius: 0.8rem;
  background: hsl(var(--accent) / 0.34);
}

.editor-panel__body :deep(.cm-activeLineGutter) {
  background: transparent;
}

/* 图片自动存进图片空间：排队或上传期间的行垫一层浅底，没存好的行标红并在行尾给出操作 */
.editor-panel__body :deep(.cm-image-transfer--pending) {
  background: var(--mobi-surface-sunken);
}

.editor-panel__body :deep(.cm-image-transfer--failed) {
  background: var(--mobi-danger-soft);
}

.editor-panel__body :deep(.cm-image-transfer-actions) {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--mobi-space-2);
  margin-left: var(--mobi-space-3);
  font-size: var(--mobi-fs-xs);
}

.editor-panel__body :deep(.cm-image-transfer-actions__reason) {
  color: var(--mobi-danger);
}

.editor-panel__body :deep(.cm-image-transfer-actions button) {
  color: var(--mobi-text-secondary);
  text-decoration: underline;
  white-space: nowrap;
  cursor: pointer;
}

.editor-panel__body :deep(.cm-selectionBackground),
.editor-panel__body :deep(.cm-editor ::selection) {
  background: var(--mobi-primary-selection) !important;
}

.editor-panel__body :deep(.cm-cursor) {
  border-left-color: var(--mobi-primary);
}

.is-write .editor-panel {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  backdrop-filter: none;
}

.is-write .codeMirror-wrapper {
  background: var(--mobi-bg);
  padding-top: 56px;
}

.is-write .editor-paper {
  width: min(680px, 100%);
  margin: 0 auto;
  padding: 0 8px 12px;
}

.write-title {
  display: block;
  width: 100%;
  resize: none;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: var(--mobi-text);
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-3xl);
  line-height: 44px;
  font-weight: 600;
  outline: none;
}

.write-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--mobi-line);
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
}

.write-chip {
  border: 1px solid var(--mobi-line);
  border-radius: 999px;
  background: transparent;
  color: var(--mobi-text-secondary);
  padding: 2px 8px;
}

.write-preview-note {
  min-width: 0;
  margin-left: 8px;
  overflow: hidden;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.is-write .preview-stage,
.is-layout .preview-stage {
  background: var(--mobi-desk);
  border-left: 1px solid var(--mobi-line);
}

/*
 * 排版页（桌面）：画布上浮起的卡片。画布留白 16px，栏间 16px 间隙（间隙就是分栏手柄，仍可拖）。
 * 左右栏宽度按 utils/workspace-layout.ts 的 LAYOUT_PAD_PX / LAYOUT_GAP_PX 换算，改这里的数要连带改那边。
 * 分栏组件给每个面板都写了行内 overflow: hidden，阴影会被切掉，只能用 !important 压过它。
 */
@media (min-width: 769px) {
  .is-layout {
    padding: 8px 16px 16px;
    background: var(--mobi-desk);
  }

  // 窄桌面：左边留出 60px 细栏的位置，16 + 60 + 12
  .is-layout.is-narrow {
    padding-left: 88px;
  }

  .is-layout :deep([data-panel-group]),
  .is-layout :deep(#library-rail),
  .is-layout :deep(#workspace-main),
  .is-layout :deep(#preview-panel),
  .is-layout :deep(#style-rail) {
    min-width: 0;
    overflow: visible !important;
  }

  .is-layout :deep([id^='reka-splitter-resize-handle-']) {
    width: 16px;
    background: transparent;
    cursor: col-resize;
  }

  // 手柄平时看不见：悬停或拖动时在间隙正中画一条细线，让人知道这里能拉
  .is-layout :deep([id^='reka-splitter-resize-handle-'])::after,
  .is-write :deep([id^='reka-splitter-resize-handle-'])::after {
    inset-block: 24px;
    left: 50%;
    width: 3px;
    border-radius: 2px;
    background: transparent;
    transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
  }

  .is-layout :deep([id^='reka-splitter-resize-handle-']:hover)::after,
  .is-write :deep([id^='reka-splitter-resize-handle-']:hover)::after {
    background: var(--mobi-line-strong);
  }

  .is-layout :deep([id^='reka-splitter-resize-handle-'][data-state='drag'])::after,
  .is-write :deep([id^='reka-splitter-resize-handle-'][data-state='drag'])::after {
    background: var(--mobi-primary);
  }

  .is-layout :deep(.library-column--flat),
  .is-layout :deep(.layout-style) {
    overflow: hidden;
    border: 0;
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-ambient);
  }

  .is-layout .preview-stage {
    // 展示板块的上下缘和左右两栏对齐：四种展示样式共用同一块高度
    // 矮屏（高度 ≤ 820）那条规则给 .preview-stage 写了 !important 的内边距，这里要同样压过它
    padding: 0 !important;
    border-left: 0;
    background: transparent;
  }

  .is-layout .preview-panel__body {
    padding: 0;
  }

  // 正文列是稿纸里居中的一列，不再自己带圆角和阴影（基础规则按 id 选择器写，这里同样用 id 才压得住）
  .is-layout .preview-panel :deep(#output-wrapper > .preview) {
    border-radius: 0;
    box-shadow: none;
  }

  // 预览头：撤销提示靠左，设备切换靠右；宽度不随展示样式变，切换按钮的位置固定
  .is-layout .preview-panel .workspace-panel__header--compact {
    width: 100%;
    margin: 0 auto;
    padding: 0 0 12px;
  }

  .is-layout .preview-panel .workspace-panel__chips {
    margin-left: auto;
  }

  .is-layout .device-seg {
    padding: 3px;
    border-radius: var(--mobi-radius-ctl);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-soft);
  }

  .is-layout .device-seg button {
    height: 26px;
    border-radius: 9px;
    font-size: var(--mobi-fs-xs);
  }

  .is-layout .device-seg button.is-on {
    background: var(--mobi-field);
    box-shadow: none;
  }

  // 普通：整块白纸铺满中间，面板圆角（和左右两栏同一个令牌），上下缘和手机 / 电脑外壳一致；正文列在纸里居中（宽度见 utils/wechat-preview.ts）
  .is-layout :deep(.device-plain) {
    border: 0;
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-page, var(--mobi-paper));
    box-shadow: 0 0 0 1px var(--mobi-line), var(--mobi-elev-ambient), var(--mobi-paper-rim);
  }

  // 双屏（宽屏档）：左手机镜像 392px，右电脑窗口占满剩下的宽度，两块之间 16px
  .dual-stage {
    display: flex;
    gap: 16px;
  }

  // 手机那一块的宽度由中缝的手柄调（--dual-phone-w，默认 392）；外框跟着容器走，不再卡在 380
  .dual-phone {
    display: flex;
    min-width: 0;
    flex: 0 0 var(--dual-phone-w, 392px);
    width: var(--dual-phone-w, 392px);
    height: 100%;
  }

  .dual-phone :deep(.device-phone) {
    max-width: none;
    flex: 1 1 auto;
  }

  // 电脑窗口单独显示时封顶 880 并居中；双屏里它要贴着手机、贴着右栏，三处间隙才都是 16，不会在手机和电脑之间多出一截空白
  .dual-stage > :deep(.device-mac) {
    max-width: none;
    margin-inline: 0;
  }

  // 中缝 16 像素的间隙就是手柄：平时看不见，悬停 / 拖动时画一条细线
  .dual-resize {
    position: absolute;
    z-index: 3;
    top: 0;
    bottom: 0;
    left: var(--dual-phone-w, 392px);
    width: 16px;
    cursor: col-resize;
    touch-action: none;
  }

  .dual-resize::after {
    content: '';
    position: absolute;
    inset-block: 24px;
    left: 50%;
    width: 3px;
    transform: translateX(-50%);
    border-radius: 2px;
    background: transparent;
    transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
  }

  .dual-resize:hover::after,
  .dual-resize:focus-visible::after {
    background: var(--mobi-line-strong);
  }

  .dual-resize.is-dragging::after {
    background: var(--mobi-primary);
  }

  .is-dual-dragging {
    user-select: none;
  }

  .theme-undo-inline {
    display: flex;
    min-width: 0;
    height: 32px;
    align-items: center;
    gap: 10px;
    padding: 0 6px 0 14px;
    border-radius: var(--mobi-radius-full);
    background: var(--mobi-ink-solid);
    color: var(--mobi-text-on-ink);
    font-size: var(--mobi-fs-xs);
    white-space: nowrap;
    animation: theme-undo-in var(--mobi-dur-base) var(--mobi-ease-standard) both;
  }

  .theme-undo-inline button {
    height: 24px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--mobi-radius-full);
    background: transparent;
    color: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .theme-undo-inline button:hover {
    background: rgb(255 255 255 / 14%);
  }
}

@keyframes theme-undo-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.is-layout .preview-panel {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.is-write .preview-panel__body {
  padding: 0 16px;
  background: transparent;
}

.is-layout .preview-panel__body {
  background: transparent;
}

.is-write .preview-panel :deep(#output-wrapper > .preview),
.is-layout .preview-panel :deep(#output-wrapper > .preview) {
  border: 0;
  background: var(--mobi-paper);
}

/*
 * 深色模式下排版页预览的纸（规则见 utils/preview-night.ts）：
 * 纸和外壳的底色走 --mobi-page；浅色主题（data-night="invert"）把文章整体反色并略微压暗，图片再反一次还原；
 * 深色主题（native）不反色，保留主题自己的深底。两种文章外面都描一圈明显的边，和统一的深灰纸分开，不会融成一片。
 * 只是显示上的滤镜，#output 的 DOM 不变，复制不受影响。
 */
.is-layout .preview-panel[data-night] :deep(#output-wrapper > .preview) {
  background: var(--mobi-page);
  color: var(--mobi-page-ink);
}

.is-layout .preview-panel[data-night='invert'] :deep(#output),
.is-layout .preview-panel[data-night='invert'] :deep(.preview-mirror__page) {
  filter: invert(1) hue-rotate(180deg) contrast(0.75);
}

.is-layout .preview-panel[data-night] :deep(#output),
.is-layout .preview-panel[data-night] :deep(.preview-mirror__page) {
  outline: 2px solid rgb(255 255 255 / 55%);
  outline-offset: 0;
  box-shadow: 0 0 0 8px rgb(255 255 255 / 10%);
}

/* 反色的文章连这圈边也一起被反：写成黑的，显示出来才是白的 */
.is-layout .preview-panel[data-night='invert'] :deep(#output),
.is-layout .preview-panel[data-night='invert'] :deep(.preview-mirror__page) {
  outline-color: rgb(0 0 0 / 55%);
  box-shadow: 0 0 0 8px rgb(0 0 0 / 10%);
}

.is-layout .preview-panel[data-night='invert'] :deep(#output img),
.is-layout .preview-panel[data-night='invert'] :deep(#output video),
.is-layout .preview-panel[data-night='invert'] :deep(.preview-mirror__page img),
.is-layout .preview-panel[data-night='invert'] :deep(.preview-mirror__page video) {
  filter: invert(1) hue-rotate(180deg);
}

.is-write .preview-panel {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.is-write .preview,
.is-layout .preview {
  border-radius: 0;
  box-shadow: none;
}

.is-write .preview-paper-stack,
.is-layout .preview-paper-stack {
  padding: 0;
}

/* 写页的原文预览：只有结构，没有主题。字号字体是系统默认，不跟任何主题走 */
.plain-preview {
  padding: 8px 20px 40px;
  color: rgb(36 33 30);
  font-family: -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: var(--mobi-fs-md);
  line-height: 1.8;
  word-break: break-word;
}

.plain-preview :deep(h1),
.plain-preview :deep(h2),
.plain-preview :deep(h3),
.plain-preview :deep(h4) {
  margin: 1.4em 0 0.6em;
  font-weight: 700;
  line-height: 1.4;
}

.plain-preview :deep(h1) {
  font-size: var(--mobi-fs-2xl);
}

.plain-preview :deep(h2) {
  font-size: var(--mobi-fs-xl);
}

.plain-preview :deep(h3) {
  font-size: var(--mobi-fs-lg);
}

.plain-preview :deep(p) {
  margin: 0 0 1em;
}

.plain-preview :deep(blockquote) {
  margin: 1em 0;
  padding: 2px 0 2px 14px;
  border-left: 3px solid var(--mobi-line-strong);
  color: var(--mobi-text-secondary);
}

.plain-preview :deep(ul),
.plain-preview :deep(ol) {
  margin: 0 0 1em;
  padding-left: 1.5em;
}

/* 渲染器已把序号 / 圆点 / 勾选符号写成文字（.listitem-marker），原生 marker 再画一份就成了「1. 1.」 */
.plain-preview :deep(ul),
.plain-preview :deep(ol) {
  list-style: none;
}

.plain-preview :deep(.listitem-marker) {
  display: inline-block;
  min-width: 1.5em;
  margin-left: -1.5em;
}

.plain-preview :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1em auto;
}

.plain-preview :deep(figcaption) {
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  text-align: center;
}

.plain-preview :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--mobi-fill-selected);
  font-size: 0.92em;
}

.plain-preview :deep(pre) {
  overflow-x: auto;
  margin: 1em 0;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
  font-size: var(--mobi-fs-sm);
  line-height: 1.6;
}

.plain-preview :deep(pre code) {
  padding: 0;
  background: transparent;
}

.plain-preview :deep(table) {
  width: 100%;
  margin: 1em 0;
  border-collapse: collapse;
  font-size: var(--mobi-fs-sm);
}

.plain-preview :deep(th),
.plain-preview :deep(td) {
  padding: 6px 10px;
  border: 1px solid var(--mobi-line-strong);
}

.plain-preview :deep(hr) {
  margin: 1.5em 0;
  border: 0;
  border-top: 1px solid var(--mobi-line);
}

.plain-preview :deep(a) {
  color: inherit;
  text-decoration: underline;
}

/* 预览头：写页是「对照 + 说明 + 手机/电脑 + 收起图标」，排版页是「撤销提示（左）+ 普通/手机/电脑（右）」 */
.is-write .workspace-panel__header--compact,
.is-layout .workspace-panel__header--compact {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 12px;
  border-bottom: 0;
  background: transparent;
}

.ai-layout-cta {
  flex: none;
  white-space: nowrap;
  box-shadow: var(--mobi-elev-fab);
  transition:
    transform var(--mobi-dur-fast) var(--mobi-ease-standard),
    box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard),
    background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.ai-layout-cta:hover {
  transform: translateY(-1px);
}

.ai-layout-cta:active {
  transform: translateY(0);
  box-shadow: var(--mobi-elev-1);
}

@media (prefers-reduced-motion: reduce) {
  .ai-layout-cta {
    transition-duration: 1ms;
  }

  .ai-layout-cta:hover {
    transform: none;
  }
}

.preview-collapse {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text);
  cursor: pointer;
}

.preview-collapse:hover {
  background: var(--mobi-fill-press);
}

.preview-collapse:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

/* 写页：编辑区和页面是同一张纸，只留一列 680px 的正文，不再套卡片 */
.is-write .editor-panel__body {
  padding: 0 16px;
  background: transparent;
}

.is-write .editor-panel__body::before {
  display: none;
}

.is-write .editor-panel__canvas {
  width: min(680px, 100%);
  margin: 0 auto;
}

.is-write .codemirror-container {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.is-write .editor-panel__body :deep(.cm-gutters) {
  display: none;
}

.is-write .editor-panel__body :deep(.cm-scroller) {
  padding: 8px 0 120px !important;
}

.is-write .editor-panel__body :deep(.cm-line) {
  padding: 0;
}

.is-write .editor-panel__body :deep(.cm-activeLine) {
  background: transparent;
}

/*
 * 写页（桌面）：浮起面板。画布留白 16、面板之间 16 的间隙，和排版页同一套：
 * 左目录面板、中间正文卡片、右预览卡片。目录在 .codeMirror-wrapper 里绝对定位，正文卡片给它让出位置（margin-left）。
 * 分栏组件给面板写了行内 overflow: hidden，要露出阴影得 visible !important，同时写 min-width: 0。
 * 工具栏、文末留白和底部渐隐共用 --mobi-write-toolbar-h / -gap（交互对照板 3A）。
 */
@media (min-width: 769px) {
  .is-write {
    padding: 8px 16px 16px;
    background: var(--mobi-desk);
  }

  .is-write :deep([data-panel-group]),
  .is-write :deep(#post-rail),
  .is-write :deep(#folder-rail),
  .is-write :deep(#workspace-main),
  .is-write :deep(#editor-panel),
  .is-write :deep(#preview-panel) {
    min-width: 0;
    overflow: visible !important;
  }

  // 稿子栏、文件夹栏：和目录、正文卡片一样是浮起的面板（圆角、面板底色、环境阴影），不再是贴边的平板
  .is-write :deep(#post-rail > div),
  .is-write :deep(#folder-rail > div) {
    overflow: hidden;
    border: 0;
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-ambient);
  }

  .is-write :deep(#post-rail > div .bg-background),
  .is-write :deep(#folder-rail > div .bg-background) {
    background: transparent;
  }

  .is-write :deep([id^='reka-splitter-resize-handle-']) {
    width: 16px;
    background: transparent;
    cursor: col-resize;
  }

  .is-write .codeMirror-wrapper {
    padding: 0;
    overflow: visible;
    background: transparent;
  }

  .is-write .editor-panel {
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-ambient);
  }

  .is-write .editor-panel.has-outline {
    margin-left: calc(var(--outline-w, 232px) + 16px);
    transition: margin-left var(--mobi-dur-emphasis) var(--mobi-ease-emphasis);
  }

  // 目录右边缘的手柄：压在目录和正文卡片之间 16 像素的间隙上
  .is-write .outline-resize {
    position: absolute;
    z-index: 6;
    top: 0;
    bottom: 0;
    width: 16px;
    cursor: col-resize;
    touch-action: none;
  }

  .is-write .outline-resize::after {
    content: '';
    position: absolute;
    inset-block: 24px;
    left: 50%;
    width: 3px;
    transform: translateX(-50%);
    border-radius: 2px;
    background: transparent;
    transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
  }

  .is-write .outline-resize:hover::after,
  .is-write .outline-resize:focus-visible::after {
    background: var(--mobi-line-strong);
  }

  .is-write .outline-resize.is-dragging::after {
    background: var(--mobi-primary);
  }

  // 拖动中宽度要立刻跟手，不走收放的过渡
  .is-write .is-outline-dragging :deep(.outline-rail),
  .is-write .is-outline-dragging .editor-panel.has-outline {
    transition: none;
    user-select: none;
  }

  .is-write .editor-paper {
    padding-inline: 0;
    padding-top: 28px;
  }

  .is-write .workspace-panel__copy {
    display: flex;
    min-width: 0;
    flex: 1;
    align-items: baseline;
    overflow: hidden;
  }

  .is-write .workspace-panel__chips {
    flex-wrap: nowrap;
  }

  .is-write .workspace-panel__label {
    flex: none;
    white-space: nowrap;
  }

  .is-write .editor-panel__body :deep(.cm-scroller) {
    padding: 8px 0 calc(var(--mobi-write-toolbar-h) + var(--mobi-write-toolbar-gap) + 30px) !important;
  }

  .is-write .editor-panel:not(.is-compare)::after {
    content: '';
    position: absolute;
    z-index: 10;
    right: 0;
    bottom: 0;
    left: 0;
    height: calc(var(--mobi-write-toolbar-h) + var(--mobi-write-toolbar-gap) + 30px);
    background: linear-gradient(to bottom, transparent, var(--mobi-surface) 62%);
    pointer-events: none;
  }
}

@media (min-width: 1024px) {
  .is-write .preview-stage {
    padding: 0 !important;
    border-left: 0;
    background: transparent;
  }

  .is-write .preview-panel {
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-ambient);
  }
}

/*
 * 窄桌面（769–1279）：正文卡片本身就比 680px 窄，稿纸宽度顶到卡片宽度，
 * 上面继承的 padding-inline: 0 就会让稿名和标签行贴着卡片左右边缘。
 * 宽屏（≥1280）靠稿纸 min(680px, 100%) 的自动外边距留白，这里窄桌面补回卡片自己的内边距。
 */
@media (min-width: 769px) and (max-width: 1279px) {
  .is-write .editor-paper {
    padding-inline: var(--mobi-space-5);
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-write .editor-panel.has-outline {
    transition-duration: 1ms;
  }
}

.device-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.device-seg button {
  min-width: 48px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.device-seg button.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.device-seg button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

@media (max-width: 1023px) {
  .is-write .preview-stage {
    position: absolute;
    z-index: 30;
    inset: 0 0 0 auto;
    width: min(100%, 480px);
  }
}

.editor-panel__body :deep(.cm-foldGutter .cm-gutterElement) {
  color: hsl(var(--muted-foreground));
}

.editor-panel__body :deep(.cm-panels) {
  border-bottom: 1px solid hsl(var(--border) / 0.7);
  background: hsl(var(--background) / 0.88);
}

.loading-mask {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  text-align: center;
  color: hsl(var(--foreground));
  background-color: hsl(var(--background));

  .loading-mask-box {
    position: sticky;
    top: 50%;
    transform: translateY(-50%);

    .loading__img,
    .loading-skeleton {
      width: 180px;
      margin: 1em auto;
    }

    .loading-skeleton {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .loading-skeleton span {
      display: block;
      height: 12px;
      border-radius: 6px;
      background: hsl(var(--muted));
    }

    .loading-skeleton span:first-child {
      width: 72%;
      height: 18px;
    }

    .loading-skeleton span:nth-child(3) {
      width: 88%;
    }

    .loading-skeleton span:last-child {
      width: 48%;
    }
  }
}

:deep(.preview-table) {
  border-spacing: 0;
}

:deep(#output img[data-mobi-transfer]) {
  outline: 2px solid transparent;
}

:deep(#output img[data-mobi-transfer='pending']) {
  opacity: 0.6;
}

:deep(#output img[data-mobi-transfer='failed']) {
  outline-color: var(--mobi-danger);
  outline-offset: 2px;
}

:deep(#output [data-src-kind]),
:deep(#output section.md-block),
:deep(#output section.md-media-block) {
  cursor: pointer;
}

:deep(.cm-source-sync-flash),
:deep(.cm-projection-source-sync-flash) {
  animation: source-sync-flash var(--mobi-dur-loop) var(--mobi-ease-standard);
  border-radius: 3px;
}

:deep(#output .preview-source-sync-flash) {
  animation: source-sync-flash var(--mobi-dur-loop) var(--mobi-ease-standard);
  border-radius: 6px;
}

@keyframes source-sync-flash {
  0%, 35% {
    background-color: hsl(var(--primary) / 0.24);
    box-shadow: 0 0 0 4px hsl(var(--primary) / 0.12);
  }

  100% {
    background-color: transparent;
    box-shadow: 0 0 0 0 transparent;
  }
}

.preview-block-remove {
  position: absolute;
  z-index: 20;
  display: flex;
  width: 1.5rem;
  height: 1.5rem;
  align-items: center;
  justify-content: center;
  border: 1px solid hsl(var(--border));
  border-radius: 999px;
  background: hsl(var(--background));
  color: hsl(var(--muted-foreground));
  box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
  cursor: pointer;
  transform: translate(-50%, -50%);
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard), background-color var(--mobi-dur-fast) var(--mobi-ease-standard), border-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

// 24px 的圆点对鼠标偏小，用透明外扩把命中区放到 40px
.preview-block-remove::before {
  position: absolute;
  content: '';
  inset: -8px;
  border-radius: inherit;
}

.preview-block-remove:hover {
  border-color: hsl(var(--destructive));
  background: hsl(var(--destructive));
  color: hsl(var(--destructive-foreground));
}

:deep(#output .preview-block-selected) {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 4px;
  border-radius: 6px;
  box-shadow: 0 0 0 6px hsl(var(--primary) / 0.12);
}

/* 微信保不住的构图：只在预览叠一层说明，不进复制产物 */
:deep(#output .md-media-figure--scroll),
:deep(#output .md-media-figure__frame) {
  position: relative;
}

:deep(#output .md-wechat-diff-hint) {
  position: absolute;
  left: 0.5rem;
  bottom: 0.5rem;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
  max-width: calc(100% - 1rem);
  pointer-events: none;
}

:deep(#output .md-wechat-diff-hint__item),
:deep(#output .md-wechat-diff-hint__advice) {
  display: inline-block;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  background: hsl(24 9% 13% / 0.78);
  color: hsl(40 22% 95%);
  font-size: var(--mobi-fs-sm);
  line-height: 1.45;
  letter-spacing: 0.01em;
  box-shadow: 0 1px 4px rgb(0 0 0 / 16%);
}

:deep(#output .md-wechat-diff-hint__advice) {
  border-radius: 8px;
  background: hsl(24 9% 13% / 0.88);
}

:deep(#output .md-wechat-diff-hint__button) {
  pointer-events: auto;
  padding: 0.18rem 0.58rem;
  border: 0;
  border-radius: 999px;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.45;
  cursor: pointer;
}

:deep(#output .preview-block-pick-hint) {
  position: relative;
  outline: 2px dashed hsl(var(--primary) / 0.45);
  outline-offset: 4px;
  border-radius: 6px;
}

:deep(#output .preview-block-pick-target:not(.preview-block-pick-hint):hover) {
  position: relative;
  outline: 2px dashed hsl(var(--primary) / 0.35);
  outline-offset: 4px;
  border-radius: 6px;
}

:deep(#output .preview-block-pick-hint-label) {
  position: absolute;
  top: 0;
  right: 0;
  transform: translateY(calc(-100% - 0.45rem));
  z-index: 5;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
  font-size: var(--mobi-fs-sm);
  line-height: 1.4;
  pointer-events: none;
}

.codeMirror-wrapper,
.preview-wrapper {
  height: 100%;
}

.preview-wrapper {
  overflow-y: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.codeMirror-wrapper {
  overflow-x: hidden;
  height: 100%;
  position: relative;
}

@media (max-width: 1024px) {
  .workspace-panel {
    border-radius: 26px;
  }

  .workspace-panel__headline {
    flex-direction: column;
  }

  .workspace-panel__chips {
    justify-content: flex-start;
  }

  .preview-paper-stack {
    width: 100%;
    padding-inline: 0;
  }
}

// 正文卡片在 1280 以下只有 500 多像素宽，34px 的稿名会折成两行，退回 26px
@media (max-width: 1279px) {
  .write-title {
    font-size: var(--mobi-fs-2xl);
  }
}

@media (max-width: 767px) {
  .is-write .codeMirror-wrapper {
    padding: 16px 16px 128px;
  }

  .is-write .editor-paper {
    width: 100%;
    padding: 0 0 12px;
  }

  .write-title {
    font-size: var(--mobi-fs-2xl);
    line-height: 34px;
  }

  .write-meta {
    flex-wrap: wrap;
    row-gap: 6px;
  }

  .write-chip {
    white-space: nowrap;
  }

  .editor-panel__body :deep(.cm-content) {
    font-size: var(--mobi-fs-md);
    line-height: 29px;
  }

  .is-layout .workspace-panel__header {
    display: none;
  }

  .is-layout .preview-stage {
    padding: 0 0 var(--mobi-mobile-strip-h);
  }

  .is-layout .workspace-panel {
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: transparent;
  }

  .is-layout .preview-stage {
    padding-bottom: var(--mobi-mobile-strip-h);
  }
}

@media (max-width: 768px) {
  .mobile-app-main {
    padding-bottom: calc(env(safe-area-inset-bottom) + 10.6rem);
  }

  .workspace-panel__header {
    padding: 1rem 1rem 0.9rem;
  }

  .workspace-panel__body {
    padding: 0.8rem;
  }

  .workspace-chip {
    font-size: var(--mobi-fs-sm);
  }

  .preview-panel :deep(#output-wrapper > .preview) {
    border-radius: 24px;
  }

  .workspace-panel--mobile-app {
    border-radius: 22px;
  }

  .workspace-panel--mobile-app .workspace-panel__body {
    padding: 0.75rem;
  }

  .workspace-panel--mobile-app .editor-panel__body,
  .workspace-panel--mobile-app .preview-panel__body {
    background: linear-gradient(180deg, hsl(var(--background)), hsl(var(--muted) / 0.42));
  }
}

/*
 * 1366×768 / 1280×720 的笔记本：顶栏 + 标题栏 + 工具栏 + 内边距吃掉近 200px，
 * 稿子只剩四百来像素。矮屏把这些装饰性留白收一档，把高度还给正文。
 */
@media (min-width: 769px) and (max-height: 820px) {
  .codeMirror-wrapper,
  .preview-stage {
    padding: 0.6rem !important;
  }

  .workspace-panel__header {
    padding: 0.75rem 1.1rem 0.6rem;
  }

  .workspace-panel__header--compact {
    padding: 0.5rem 0.9rem;
  }

  .workspace-panel__copy h2 {
    font-size: var(--mobi-fs-lg);
  }

  .workspace-panel__body {
    padding: 0.6rem;
  }

  .editor-panel__body :deep(.cm-scroller) {
    padding-top: 0.6rem !important;
  }

  .preview-paper-stack {
    padding-top: 0.3rem;
  }
}

/*
 * 写页（手机）：正文卡片。画布 desk，卡片是面板底色 + 两层阴影（手机不用四层阴影和毛玻璃）。
 * 卡片底边离窗口底 = 主按钮区（--mobi-mobile-cta-zone），胶囊工具栏（MobileDock）压在卡片底部上方 14px；
 * 键盘弹出时主按钮收起，卡片底边让到键盘上面。
 */
@media (max-width: 768px) {
  .is-write {
    background: var(--mobi-desk);
  }

  .is-write .codeMirror-wrapper {
    padding: 10px 10px calc(var(--mobi-mobile-cta-zone) + env(safe-area-inset-bottom));
    background: var(--mobi-desk);
  }

  /* AI 审阅期间：底部是审阅卡，卡片底边让出它的高度 */
  .is-write .codeMirror-wrapper.is-reviewing {
    padding-bottom: calc(var(--mobi-mobile-review-h) + env(safe-area-inset-bottom));
  }

  .is-write .codeMirror-wrapper.is-keyboard {
    padding-bottom: calc(var(--mobi-keyboard-inset, 0px) + 10px);
  }

  .is-write .editor-panel {
    border-radius: var(--mobi-radius-panel);
    background: var(--mobi-surface);
    box-shadow: var(--mobi-elev-soft);
  }

  .is-write .editor-paper {
    padding: 22px 20px 0;
  }

  .is-write .editor-panel__body {
    padding: 0 20px;
  }

  .is-write .editor-panel::after {
    content: '';
    position: absolute;
    z-index: 10;
    right: 0;
    bottom: 0;
    left: 0;
    height: calc(var(--mobi-write-toolbar-h) + 14px + 30px);
    background: linear-gradient(to bottom, transparent, var(--mobi-surface) 62%);
    pointer-events: none;
  }

  .is-write .editor-panel__body :deep(.cm-scroller) {
    padding: 8px 0 calc(var(--mobi-write-toolbar-h) + 14px + 30px) !important;
  }
}
</style>
