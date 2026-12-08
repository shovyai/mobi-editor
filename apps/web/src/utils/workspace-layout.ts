import type { SavedPanelWidths } from '@/utils/panel-widths'
import { PANEL_WIDTH_LIMITS, withSavedTarget } from '@/utils/panel-widths'

/**
 * 侧栏按像素定宽，再换算成分栏组件要的百分比。
 * 纯百分比在 1280 上把样式栏压到 250px 挤成一列，在 2560 上又摊到 600px 空一半。
 */

export interface RailPixelSpec {
  /** 想要的宽度 */
  target: number
  /** 再窄就摆不下控件 */
  min: number
  /** 再宽只是留白 */
  max: number
}

export interface RailPercentSizes {
  default: number
  min: number
  max: number
}

export const STYLE_RAIL_PX: RailPixelSpec = { target: 340, min: 280, max: 460 }
export const POST_RAIL_PX: RailPixelSpec = { target: 250, min: 200, max: 360 }
export const FOLDER_RAIL_PX: RailPixelSpec = { target: 270, min: 210, max: 400 }
export const LIBRARY_RAIL_PX: RailPixelSpec = { target: 316, min: 280, max: 420 }
export const LIBRARY_ICON_PX = 56

export type ViewportTier = `mobile` | `narrow` | `laptop` | `main` | `wide` | `ultra`

/**
 * 窗口宽度六档（docs/plans/2026-10-12-ui-craft-redesign-design.md「窗口宽度分档」）。
 * 手机沿用现有的 `innerWidth <= 768`（stores/ui.ts 的 isMobile），所以窄桌面从 769 起。
 * CSS 里的媒体查询用同一组数（tokens.css 里 2560 起放大 10%），改这里要连带改 CSS。
 */
export const TIER_MIN_WIDTH = { narrow: 769, laptop: 1280, main: 1440, wide: 1920, ultra: 2560 } as const

export function viewportTier(width: number): ViewportTier {
  // 还没量到宽度：按主设计档处理，别误判成手机
  if (!Number.isFinite(width) || width <= 0)
    return `main`
  if (width >= TIER_MIN_WIDTH.ultra)
    return `ultra`
  if (width >= TIER_MIN_WIDTH.wide)
    return `wide`
  if (width >= TIER_MIN_WIDTH.main)
    return `main`
  if (width >= TIER_MIN_WIDTH.laptop)
    return `laptop`
  if (width >= TIER_MIN_WIDTH.narrow)
    return `narrow`
  return `mobile`
}

/**
 * 排版页左右栏的像素规格。左右栏同宽：中间的预览才会正好落在窗口正中，
 * 和顶部居中的「写 / 排版 / 发布」上下对齐（左右栏不等宽时，预览会向窄的那一侧偏）。
 * 目标宽度 clamp(300, 24%, 440)，超宽档 clamp(300, 20%, 520）；比例都按窗口宽度算。
 * min 是用户拖手柄时能拖到的最窄值，比 target 的下限再松一点。
 */
export function layoutRailSpecs(windowWidth: number): { left: RailPixelSpec, right: RailPixelSpec } {
  const tier = viewportTier(windowWidth)
  const width = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 1536
  const ultra = tier === `ultra`
  const wide = tier === `wide`
  const ratio = ultra || wide ? 0.2 : 0.24
  const max = ultra ? 520 : wide ? 400 : 440
  const rail: RailPixelSpec = { target: clamp(width * ratio, 300, max), min: 280, max: ultra ? 720 : 540 }
  return { left: rail, right: { ...rail } }
}

function toPercent(px: number, containerWidth: number) {
  return (px / containerWidth) * 100
}

function clamp(value: number, lower: number, upper: number) {
  return Math.min(Math.max(value, lower), upper)
}

/**
 * 把像素规格换成百分比。容器太窄时按比例收，保证三个值仍是 min <= default <= max，
 * 而且侧栏绝不超过容器的一半，编辑器和预览始终占大头。
 */
export function railPercentSizes(spec: RailPixelSpec, containerWidth: number): RailPercentSizes {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return { default: 24, min: 20, max: 50 }
  }

  const max = clamp(toPercent(spec.max, containerWidth), 10, 50)
  const min = clamp(toPercent(spec.min, containerWidth), 8, max)
  const preferred = clamp(toPercent(spec.target, containerWidth), min, max)

  return {
    default: round(preferred),
    min: round(min),
    max: round(max),
  }
}

/** 排版页在窄桌面档（769–1279）：左右栏换成 60px 细栏加浮层抽屉 */
export function isLayoutNarrow(step: string, isMobile: boolean, windowWidth: number) {
  return step === `layout` && !isMobile && viewportTier(windowWidth) === `narrow`
}

/** 样式栏的「更多样式」（引用块、段间距、图片圆角）：宽屏档起默认展开，右栏有地方放，不用多点一下 */
export function styleMoreDefaultOpen(tier: ViewportTier) {
  return tier === `wide` || tier === `ultra`
}

/** 排版页的画布留白（四周）和栏间间隙，和 CodemirrorEditor.vue 里 .is-layout 的样式一致 */
export const LAYOUT_PAD_PX = 16
export const LAYOUT_GAP_PX = 16

/**
 * 排版页左右栏换成分栏组件要的百分比。分栏的百分比是「扣掉间隙后的可用宽度」的比例：
 * 外层 = 窗口 - 两侧留白 - 一个间隙；样式栏在外层剩下的那块里，再扣一个间隙。
 */
export function layoutRailPercents(windowWidth: number, saved: SavedPanelWidths = {}): { left: RailPercentSizes, right: RailPercentSizes } {
  if (!Number.isFinite(windowWidth) || windowWidth <= 0) {
    const fallback = railPercentSizes(STYLE_RAIL_PX, windowWidth)
    return { left: fallback, right: fallback }
  }
  // 用户拉过的宽度顶替公式里的目标宽度，min / max 仍按这个窗口算
  const specs = layoutRailSpecs(windowWidth)
  const left = withSavedTarget(specs.left, saved.library)
  const right = withSavedTarget(specs.right, saved.style)
  const outerFree = windowWidth - LAYOUT_PAD_PX * 2 - LAYOUT_GAP_PX
  const leftSizes = railPercentSizes(left, outerFree)
  const leftPx = (leftSizes.default / 100) * outerFree
  const innerFree = outerFree - leftPx - LAYOUT_GAP_PX
  return { left: leftSizes, right: railPercentSizes(right, innerFree) }
}

/** 写页预览的默认宽度（设计稿 400，留一点给不带主题的原文预览换行） */
export const WRITE_PREVIEW_PX = 440

/** 写页预览宽度：用户拉过就用拉过的（夹在允许范围内），否则用默认值 */
export function writePreviewPx(saved: number | undefined) {
  if (saved === undefined || !Number.isFinite(saved))
    return WRITE_PREVIEW_PX
  const { min, max } = PANEL_WIDTH_LIMITS.preview
  return Math.min(Math.max(saved, min), max)
}

/** 写页左侧目录面板的宽度，以及它和正文卡片之间的间隙 */
export const OUTLINE_PANEL_PX = 232
export const OUTLINE_GAP_PX = 16
/** AI 并排对照时目录变成「原标题 / 改后标题」两列，栏加宽到这个数 */
export const OUTLINE_WIDE_PX = 380
/** 正文卡片至少要有的宽度：680px 的正文列在卡片里居中，两侧各留一点 */
export const WRITE_CARD_MIN_PX = 640

/**
 * 写页目录是不是以面板的形式显示：编辑栏装得下「目录 + 间隙 + 正文卡片」才显示，
 * 不够就退回悬浮的目录按钮。editorColumnWidth 是编辑栏的宽度（写页桌面编辑栏没有内边距，面板之间的 16 间隙在栏外）
 */
export function showWriteOutline(editorColumnWidth: number, wide = false) {
  return editorColumnWidth >= (wide ? OUTLINE_WIDE_PX : OUTLINE_PANEL_PX) + OUTLINE_GAP_PX + WRITE_CARD_MIN_PX
}

/**
 * 写页目录面板的实际宽度：用户拖过就用拖过的，但不能挤得正文卡片小于最小宽度，也不能超出这一栏自己的范围。
 * 并排对照时目录固定加宽，不跟用户拖的宽度走。
 */
export function outlinePanelPx(editorColumnWidth: number, saved: number | undefined, wide = false) {
  if (wide)
    return OUTLINE_WIDE_PX
  const { min, max } = PANEL_WIDTH_LIMITS.outline
  const room = Number.isFinite(editorColumnWidth) && editorColumnWidth > 0 ? editorColumnWidth - OUTLINE_GAP_PX - WRITE_CARD_MIN_PX : max
  const upper = Math.max(min, Math.min(max, room))
  return Math.min(Math.max(saved ?? OUTLINE_PANEL_PX, min), upper)
}

/** 排版页双屏里手机那一块的默认宽度（含外框），和 .dual-phone 的默认一致 */
export const DUAL_PHONE_PX = 392

export function dualPhonePx(saved: number | undefined) {
  const { min, max } = PANEL_WIDTH_LIMITS.dualPhone
  return Math.min(Math.max(saved ?? DUAL_PHONE_PX, min), max)
}

function round(value: number) {
  return Math.round(value * 100) / 100
}
