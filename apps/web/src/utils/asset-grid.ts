/** 我的图片页用到的两个纯函数：按文件名筛选，以及图片空间用量的比例与档位 */

/** 按文件名包含匹配，不分大小写；查询为空（含只有空格）时原样返回同一个数组 */
export function filterAssets<T extends { fileName: string }>(items: T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle)
    return items
  return items.filter(item => item.fileName.toLowerCase().includes(needle))
}

/** 用量达到这个比例就提示（进度条改用危险色） */
export const USAGE_WARN_RATIO = 0.9

/** 已用 / 配额：比例夹在 0–1，配额不大于 0 时比例是 0；比例达到 0.9 为 warn */
export function usageLevel(used: number, quota: number): { ratio: number, level: `normal` | `warn` } {
  if (!(quota > 0) || !Number.isFinite(used))
    return { ratio: 0, level: `normal` }
  const ratio = Math.min(1, Math.max(0, used / quota))
  return { ratio, level: ratio >= USAGE_WARN_RATIO ? `warn` : `normal` }
}
