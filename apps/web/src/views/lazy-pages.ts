import type { AsyncComponentLoader } from 'vue'
import { defineAsyncComponent, defineComponent, h } from 'vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/*
 * 稿子页和发布页不随写作页一起挂载，也不进首屏主入口：
 * 切到对应步骤时才挂载（CodemirrorEditor 里 v-if），代码走异步 chunk，首屏空闲时预取。
 * loader 只定义在这里一份，Vite 才会把两处 import() 合成同一个 chunk。
 */
export const loadPublishView = () => import('@/views/PublishView.vue')
export const loadDraftsView = () => import('@/views/DraftsView.vue')

/** 占位延迟：chunk 已预取或本地缓存时一般 200ms 内就绪，不闪一下空白占位 */
const LOADING_DELAY_MS = 200

/** requestIdleCallback 的兜底时限：浏览器一直忙也要在这之后开始预取 */
const PREFETCH_IDLE_TIMEOUT_MS = 5000

/** 没有 requestIdleCallback 的浏览器（旧 Safari）退回 setTimeout，等首屏渲染完再预取 */
const PREFETCH_FALLBACK_MS = 2000

/** 两页容器的外框，占位和失败提示都铺满同一块区域，切换时版面不跳 */
const PUBLISH_BOX = `min-h-0 flex-1 bg-mobi-desk`
const DRAFTS_BOX = `flex min-h-0 flex-1 bg-mobi-bg`

function createPlaceholder(box: string) {
  return defineComponent({
    name: `LazyPagePlaceholder`,
    setup: () => () => h(`div`, { class: box, role: `status`, ariaLabel: `页面加载中`, ariaBusy: `true` }),
  })
}

function createFailure(box: string) {
  return defineComponent({
    name: `LazyPageFailure`,
    setup: () => () => h(
      `div`,
      { class: cn(box, `flex flex-col items-center justify-center gap-3`), role: `alert` },
      [
        h(`p`, { class: `text-sm text-mobi-t2` }, `页面加载失败`),
        h(Button, { type: `button`, size: `sm`, onClick: () => location.reload() }, () => `刷新页面`),
      ],
    ),
  })
}

/*
 * 失败页只给「刷新页面」，不给「重试」：浏览器的模块映射会缓存同一 URL 的失败，
 * 同一个页面里再 import() 一次拿到的还是那个失败，换新的 defineAsyncComponent 也没用，
 * 只有刷新才能重新请求 chunk（页面开着期间发了新版，旧 chunk 404，同理）。
 * 所以也不做自动重试。
 */
export function createAsyncPage(load: AsyncComponentLoader, box: string) {
  return defineAsyncComponent({
    loader: load,
    loadingComponent: createPlaceholder(box),
    delay: LOADING_DELAY_MS,
    errorComponent: createFailure(box),
  })
}

export const PublishViewAsync = createAsyncPage(loadPublishView, PUBLISH_BOX)
export const DraftsViewAsync = createAsyncPage(loadDraftsView, DRAFTS_BOX)

/** 首屏空闲时只预取两页的代码，不挂载；失败就算了，真正切过去时 errorComponent 会兜底 */
export function prefetchStepPages() {
  const run = () => {
    void loadPublishView().catch(() => {})
    void loadDraftsView().catch(() => {})
  }
  if (typeof requestIdleCallback === `function`)
    requestIdleCallback(run, { timeout: PREFETCH_IDLE_TIMEOUT_MS })
  else
    setTimeout(run, PREFETCH_FALLBACK_MS)
}
