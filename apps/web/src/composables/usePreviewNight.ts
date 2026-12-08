import type { Ref } from 'vue'
import type { PreviewNight } from '@/utils/preview-night'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { judgePreviewNight, NIGHT_INK, NIGHT_PAGE } from '@/utils/preview-night'

/**
 * 排版页预览在深色模式下的纸色（规则见 utils/preview-night.ts）。
 * 返回要挂在 .preview-panel 上的 data-night 和 CSS 变量：
 * --mobi-page 是纸的底色（四种样式统一一种深灰），--mobi-page-ink 是纸上不属于文章的小字（手机状态栏等）的颜色。
 */
export function usePreviewNight(active: Ref<boolean>, rendered: Ref<unknown>) {
  const verdict = ref<PreviewNight | null>(null)

  function refresh() {
    if (!active.value) {
      verdict.value = null
      return
    }
    // 正文还没渲染出来时保持上一次的结果，别闪一下白纸
    verdict.value = judgePreviewNight(document.getElementById(`output`)) ?? verdict.value
  }

  // 主题 CSS 换了而 #output 的 HTML 没变（同一篇文章换主题）：看 head 里的样式节点
  let timer = 0
  const observer = new MutationObserver(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(refresh, 30)
  })

  onMounted(() => {
    observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    refresh()
  })
  onBeforeUnmount(() => {
    observer.disconnect()
    window.clearTimeout(timer)
  })
  watch([active, rendered], () => nextTick(refresh), { flush: `post` })

  const night = computed(() => (active.value ? verdict.value : null))
  const attrs = computed(() => ({
    'data-night': night.value ?? undefined,
    'style': night.value ? { '--mobi-page': NIGHT_PAGE, '--mobi-page-ink': NIGHT_INK } : undefined,
  }))

  return { night, attrs }
}
