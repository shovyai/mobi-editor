/** 页面模式下组件库 / 图排版的卡片网格：最小列宽和间距（和样式里的 minmax(300px, 1fr)、gap 16px 一致） */
export const LIBRARY_PAGE_GRID = { min: 300, gap: 16 } as const

/**
 * 按 `repeat(auto-fill, minmax(min, 1fr))` 的规则，算出网格量到 width 时每张卡的实际宽度。
 * 预览要跟着单卡宽度缩放，而不是整个网格的宽度。量不到宽度时退回最小列宽。
 */
export function libraryGridCardWidth(width: number, min: number, gap: number) {
  if (!Number.isFinite(width) || width <= 0)
    return min
  const columns = Math.max(1, Math.floor((width + gap) / (min + gap)))
  return (width - gap * (columns - 1)) / columns
}
