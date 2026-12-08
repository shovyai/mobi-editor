export type ViewMode = `edit` | `split` | `preview`

export interface ViewModeMemory {
  mode: ViewMode
  /** 纯编辑是窗口太窄时自动收的（不是用户点的）；窗口再变宽就该还给用户双屏 */
  autoCollapsed: boolean
}

/** 宽度不到这个值，写页放不下双屏 */
export const SPLIT_MIN_WIDTH = 1024

/** 手机断点用：双屏收成纯编辑并记下是窗口收的，其他模式不动 */
export function collapseSplitForNarrow(state: ViewModeMemory): ViewModeMemory {
  return state.mode === `split` ? { mode: `edit`, autoCollapsed: true } : state
}

/**
 * 窗口宽度变化时该是什么预览模式。
 * 只在「跨过断点」时替用户收起；用户自己选的模式（包括自己收起的纯编辑）一律不动，
 * 只有「窗口替用户收的」才会在变宽后还回去。
 */
export function resolveViewModeForWidth(state: ViewModeMemory, width: number, previousWidth: number | null): ViewModeMemory {
  if (width <= 0)
    return state

  if (width < SPLIT_MIN_WIDTH) {
    const crossedDown = previousWidth == null || previousWidth >= SPLIT_MIN_WIDTH
    return crossedDown ? collapseSplitForNarrow(state) : state
  }

  if (!state.autoCollapsed)
    return state
  return { mode: state.mode === `edit` ? `split` : state.mode, autoCollapsed: false }
}
