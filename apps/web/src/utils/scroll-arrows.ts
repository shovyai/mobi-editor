export interface ScrollMetrics {
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
}

// 浏览器的 scrollLeft 带小数，放大缩小时 scrollWidth 也会差一两个亚像素，留 1px 容差，避免箭头在端点闪
const EDGE_TOLERANCE = 1

// 点一次箭头滚多远：大半屏，剩下的留给读者当上下文，不会一下跳过去找不到刚才的位置
const STEP_RATIO = 0.7

export function resolveScrollArrows(metrics: ScrollMetrics) {
  const maxScroll = metrics.scrollWidth - metrics.clientWidth
  return {
    left: metrics.scrollLeft > EDGE_TOLERANCE,
    right: maxScroll > EDGE_TOLERANCE && metrics.scrollLeft < maxScroll - EDGE_TOLERANCE,
  }
}

export function scrollTargetFor(direction: `left` | `right`, metrics: ScrollMetrics) {
  const step = metrics.clientWidth * STEP_RATIO
  const maxScroll = Math.max(0, metrics.scrollWidth - metrics.clientWidth)
  const target = direction === `right` ? metrics.scrollLeft + step : metrics.scrollLeft - step
  return Math.min(maxScroll, Math.max(0, target))
}
