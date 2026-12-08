import type { AsyncComponentLoader } from 'vue'
import { defineAsyncComponent, defineComponent, h, watch } from 'vue'
import { toast } from '@/utils/toast'

/*
 * 点击才出现的对话框、抽屉和侧栏不进首屏主入口：
 * 对话框/抽屉第一次打开时才挂载（宿主组件里 v-if + useLazyMount），侧栏本来就按条件渲染，只换成异步组件；
 * 代码走异步 chunk，首屏空闲时预取。
 * loader 只定义在这里一份，Vite 才会把预取和异步组件两处 import() 合成同一个 chunk。
 */
export const loadUploadImgDialog = () => import('@/components/editor/UploadImgDialog.vue')
export const loadTemplateDialog = () => import('@/components/editor/TemplateDialog.vue')
export const loadImageQuickInsertDialog = () => import('@/components/editor/ImageQuickInsertDialog.vue')
export const loadAiRewritePanel = () => import('@/components/ai/AiRewritePanel.vue')
export const loadAiLayoutDialog = () => import('@/components/ai/AiLayoutDialog.vue')
export const loadAiSettingsDialog = () => import('@/components/ai/AiSettingsDialog.vue')
export const loadImportMarkdownDialog = () => import('@/components/editor/ImportMarkdownDialog.vue')
export const loadInsertMpCardDialog = () => import('@/components/editor/InsertMpCardDialog.vue')
export const loadInsertFormDialog = () => import('@/components/editor/InsertFormDialog.vue')
export const loadImageLayoutDialog = () => import('@/components/editor/ImageLayoutDialog.vue')
export const loadFeedbackDialog = () => import('@/components/editor/editor-header/FeedbackDialog.vue')
export const loadAccountDrawer = () => import('@/components/publish/AccountDrawer.vue')
export const loadPostSlider = () => import('@/components/editor/post-slider/index.vue')
export const loadFolderSourcePanel = () => import('@/components/editor/FolderSourcePanel.vue')

// 库列（主题 / 板块 / 图 / 最近 / 我的号）：桌面默认折叠、窄桌面在抽屉里，首屏都不挂载，
// 换样子时才展开——同一套 createAsyncPanel 处理，和 PostSlider / FolderSourcePanel 一样。
export const loadThemeLibraryPage = () => import('@/components/library/ThemeLibraryPage.vue')
export const loadBlockLibraryPage = () => import('@/components/library/BlockLibraryPage.vue')
export const loadImageLibraryPage = () => import('@/components/library/ImageLibraryPage.vue')
export const loadRecentPage = () => import('@/components/library/RecentPage.vue')
export const loadProfilePage = () => import('@/components/library/ProfilePage.vue')

const DIALOG_LOADERS = [
  loadUploadImgDialog,
  loadTemplateDialog,
  loadImageQuickInsertDialog,
  loadAiRewritePanel,
  loadAiLayoutDialog,
  loadAiSettingsDialog,
  loadImportMarkdownDialog,
  loadInsertMpCardDialog,
  loadInsertFormDialog,
  loadImageLayoutDialog,
  loadFeedbackDialog,
  loadAccountDrawer,
  loadPostSlider,
  loadFolderSourcePanel,
  loadThemeLibraryPage,
  loadBlockLibraryPage,
  loadImageLibraryPage,
  loadRecentPage,
  loadProfilePage,
]

const LOAD_FAILED_TEXT = `加载失败，请刷新页面`

/** 侧栏占位不延迟：冷启动时开关已持久化为开，面板容器要和有内容时一样大，不能先塌陷再展开 */
const PANEL_LOADING_DELAY_MS = 0

/** 侧栏占位的外框：撑满面板区域的空容器，不带内容 */
const PANEL_BOX = `h-full`

/** 对话框预取排在稿子页、发布页的预取之后：错开这么久再开始，不和它们抢带宽 */
export const DIALOG_PREFETCH_DELAY_MS = 3000

/** requestIdleCallback 的兜底时限：浏览器一直忙也要在这之后开始预取 */
const PREFETCH_IDLE_TIMEOUT_MS = 8000

/** 没有 requestIdleCallback 的浏览器（旧 Safari）退回 setTimeout，等首屏渲染完再预取 */
const PREFETCH_FALLBACK_MS = 2000

/*
 * 不放加载中占位：对话框没加载出来前页面上什么都不显示。
 * 加载失败时开关会一直是 true 却什么也不显示，所以失败组件负责提示并把开关复位（onFail）。
 * 不做自动重试：浏览器的模块映射会缓存同一 URL 的失败，同一个页面里再 import() 一次拿到的还是那个失败，
 * 只有刷新才能重新请求 chunk，所以只提示「请刷新页面」。
 * isOpen 可选：传了就在之后每次再被打开时重新提示并复位（同一个失败的异步组件会一直留在原地，setup 不会再跑）。
 */
export function createAsyncDialog(load: AsyncComponentLoader, onFail: () => void, isOpen?: () => boolean) {
  const fail = () => {
    toast.error(LOAD_FAILED_TEXT)
    onFail()
  }
  const Failure = defineComponent({
    name: `LazyDialogFailure`,
    setup() {
      if (isOpen) {
        watch(isOpen, (open) => {
          if (open)
            fail()
        }, { immediate: true })
      }
      else {
        fail()
      }
      return () => null
    },
  })
  return defineAsyncComponent({ loader: load, errorComponent: Failure })
}

function createPanelPlaceholder(box: string) {
  return defineComponent({
    name: `LazyPanelPlaceholder`,
    setup: () => () => h(`div`, { class: box, ariaBusy: `true` }),
  })
}

/*
 * 侧栏（PostSlider / FolderSourcePanel）：宿主里原本就是 v-if 开关为 true 才渲染，这里只换成异步组件。
 * 加载中显示撑满的空占位（delay 0）；失败时 toast 并把开关复位，v-if 随之卸载这个组件。
 * 不做自动重试，原因同 createAsyncDialog。
 */
export function createAsyncPanel(load: AsyncComponentLoader, onFail: () => void, box: string = PANEL_BOX) {
  const Failure = defineComponent({
    name: `LazyPanelFailure`,
    setup() {
      toast.error(LOAD_FAILED_TEXT)
      onFail()
      return () => null
    },
  })
  return defineAsyncComponent({
    loader: load,
    loadingComponent: createPanelPlaceholder(box),
    delay: PANEL_LOADING_DELAY_MS,
    errorComponent: Failure,
  })
}

/** 首屏空闲时只预取这些对话框、抽屉和侧栏的代码，不挂载；失败就算了，真正打开时 errorComponent 会兜底 */
export function prefetchDialogs() {
  const run = () => {
    for (const load of DIALOG_LOADERS)
      void load().catch(() => {})
  }
  if (typeof requestIdleCallback === `function`)
    requestIdleCallback(run, { timeout: PREFETCH_IDLE_TIMEOUT_MS })
  else
    setTimeout(run, PREFETCH_FALLBACK_MS)
}
