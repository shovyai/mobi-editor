import { ref } from 'vue'

export interface ThemeUndoState {
  /** 换之前的主题 */
  from: string
  /** 新主题的名字，提示里显示 */
  label: string
}

/**
 * 排版页「已换成…撤销」提示的状态。提示本身画在预览头的左侧（CodemirrorEditor.vue），
 * 触发它的是左栏的主题卡（ThemeLibraryPage.vue），两边共用这一份状态。
 */
export function createThemeUndo(revert: (from: string) => void, duration = 4000) {
  const state = ref<ThemeUndoState | null>(null)
  let timer = 0

  function clear() {
    window.clearTimeout(timer)
    state.value = null
  }

  function show(from: string, label: string) {
    window.clearTimeout(timer)
    state.value = { from, label }
    timer = window.setTimeout(() => {
      state.value = null
    }, duration)
  }

  function undo() {
    if (!state.value)
      return
    const { from } = state.value
    clear()
    revert(from)
  }

  return { state, show, undo, clear }
}
