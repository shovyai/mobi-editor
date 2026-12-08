import type { RailPixelSpec } from '@/utils/workspace-layout'

/**
 * 用户拉过的板块宽度（像素）。按像素而不是百分比存：同一台电脑换了窗口大小，
 * 百分比会把 2560 屏上拉出来的宽度原样套到 1280 上。读出来时再夹进当前窗口允许的范围。
 */
export type PanelWidthKey = `library` | `style` | `post` | `folder` | `preview` | `draftsNav` | `outline` | `dualPhone`
export type SavedPanelWidths = Partial<Record<PanelWidthKey, number>>

/** 存和读都按这个范围过滤；窗口里的真实范围由各栏自己的规格再夹一次 */
export const PANEL_WIDTH_LIMITS: Record<PanelWidthKey, { min: number, max: number }> = {
  library: { min: 200, max: 900 },
  style: { min: 200, max: 700 },
  post: { min: 160, max: 600 },
  folder: { min: 160, max: 600 },
  preview: { min: 320, max: 1000 },
  draftsNav: { min: 200, max: 420 },
  outline: { min: 160, max: 420 },
  // 排版页双屏里手机那一块的宽度（含手机外框）：真实手机屏宽约 320–430
  dualPhone: { min: 340, max: 480 },
}

export const PANEL_WIDTHS_STORAGE_KEY = `panel_widths`

function isValid(key: PanelWidthKey, value: unknown): value is number {
  if (typeof value !== `number` || !Number.isFinite(value))
    return false
  const limit = PANEL_WIDTH_LIMITS[key]
  return value >= limit.min && value <= limit.max
}

/** 本地存储里读出来的东西不可信：只留下认识的键和合理的数 */
export function sanitizePanelWidths(raw: unknown): SavedPanelWidths {
  if (!raw || typeof raw !== `object`)
    return {}
  const result: SavedPanelWidths = {}
  for (const key of Object.keys(PANEL_WIDTH_LIMITS) as PanelWidthKey[]) {
    const value = (raw as Record<string, unknown>)[key]
    if (isValid(key, value))
      result[key] = value
  }
  return result
}

/** 记下一次拖拽的结果。值无效时原样返回同一个对象，调用方可以据此判断有没有变化 */
export function rememberPanelWidth(current: SavedPanelWidths, key: PanelWidthKey, px: number): SavedPanelWidths {
  const rounded = Math.round(px)
  if (!isValid(key, rounded) || current[key] === rounded)
    return current
  return { ...current, [key]: rounded }
}

/** 用存过的宽度当作这一栏的目标宽度，再夹进这一栏的 min / max */
export function withSavedTarget(spec: RailPixelSpec, saved: number | undefined): RailPixelSpec {
  if (saved === undefined || !Number.isFinite(saved))
    return spec
  return { ...spec, target: Math.min(Math.max(saved, spec.min), spec.max) }
}

/** 自己画的拖拽手柄（稿子页左导航）：起始宽度加上鼠标移动的距离，夹在 min / max 之间 */
export function resizeByDelta(start: number, delta: number, min: number, max: number) {
  if (!Number.isFinite(delta))
    return start
  return Math.min(Math.max(Math.round(start + delta), min), max)
}
