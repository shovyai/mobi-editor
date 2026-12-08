import type { Ref } from 'vue'
import { readonly, ref, watch } from 'vue'

/**
 * 开关第一次变 true 时置为 true，之后一直是 true。
 * 给「点击才出现」的对话框用：第一次打开才挂载（配合 v-if），关上后不卸载，
 * 这样关闭动画能播完，内部状态也保留。
 * flush 用 sync：开关一变就置位，和打开同一个渲染周期挂上，不晚一拍。
 */
export function useLazyMount(open: () => boolean): Readonly<Ref<boolean>> {
  const mounted = ref(false)
  watch(open, (isOpen) => {
    if (isOpen)
      mounted.value = true
  }, { flush: `sync`, immediate: true })
  return readonly(mounted)
}
