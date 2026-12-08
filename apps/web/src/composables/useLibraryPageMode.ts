import { computed } from 'vue'
import { useUIStore } from '@/stores/ui'

/**
 * 库页面（组件库 / 图排版 / 主题）有没有铺在整块页面里：桌面的稿子页。
 * 排版页左栏、窄桌面抽屉、手机面板都不是，仍是窄栏里的卡片。
 */
export function useLibraryPageMode() {
  const uiStore = useUIStore()
  const pageMode = computed(() => !uiStore.isMobile && uiStore.step === `drafts`)
  return { pageMode }
}
