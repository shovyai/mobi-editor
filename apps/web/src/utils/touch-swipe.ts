/**
 * 横滑翻页：横向位移超过阈值、且竖向位移不超过横向的一半，才算一次翻页（避免和竖向滚动混淆）。
 * dx < 0（向左滑）是下一个（1），dx > 0（向右滑）是上一个（-1），其余是 0。
 */
export function swipeDirection(dx: number, dy: number, threshold = 48): -1 | 0 | 1 {
  if (Math.abs(dx) <= threshold || Math.abs(dy) > Math.abs(dx) / 2)
    return 0
  return dx < 0 ? 1 : -1
}
