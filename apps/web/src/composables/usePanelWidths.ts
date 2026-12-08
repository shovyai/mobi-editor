import type { Ref } from 'vue'
import type { PanelWidthKey, SavedPanelWidths } from '@/utils/panel-widths'
import { computed } from 'vue'
import { addPrefix } from '@/utils'
import { PANEL_WIDTHS_STORAGE_KEY, rememberPanelWidth, sanitizePanelWidths } from '@/utils/panel-widths'
import { store } from '@/utils/storage'

// 整个应用只开一份：编辑器和稿子页各开一份的话，后写的会把先写的键整个盖掉
let shared: Ref<unknown> | undefined

/** 用户拉过的板块宽度（像素），存在本机，下次打开照这个宽度铺 */
export function usePanelWidths() {
  shared ??= store.reactive<unknown>(addPrefix(PANEL_WIDTHS_STORAGE_KEY), {})
  const raw = shared
  const saved = computed<SavedPanelWidths>(() => sanitizePanelWidths(raw.value))

  function remember(key: PanelWidthKey, px: number) {
    const next = rememberPanelWidth(saved.value, key, px)
    if (next !== saved.value)
      raw.value = next
  }

  function forget(key: PanelWidthKey) {
    if (saved.value[key] === undefined)
      return
    const { [key]: _removed, ...rest } = saved.value
    raw.value = rest
  }

  return { saved, remember, forget }
}
