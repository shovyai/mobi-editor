import type { ViewportTier } from './workspace-layout'
import { themeOptions } from '@mobi/shared/configs'

/** 排版页主题卡的色块底（tokens.css 的 --mobi-tint-*）：同一个主题永远托在同一种色块上 */
export const THEME_TINTS = [`mint`, `butter`, `peri`, `blush`, `sand`] as const
export type ThemeTint = typeof THEME_TINTS[number]

const CANONICAL_IDS: string[] = themeOptions.map(option => option.value)

export function themeTint(id: string): ThemeTint {
  // 内置主题按它在固定列表里的序号轮流取色：「全部」视图里相邻的卡片一定不同色，
  // 序号不随筛选、搜索变化，只有新增内置主题时才会整体错位。列表外的（我的主题）退回按 id 取
  const index = CANONICAL_IDS.indexOf(id)
  if (index >= 0)
    return THEME_TINTS[index % THEME_TINTS.length]
  let hash = 0x811C9DC5
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return THEME_TINTS[(hash >>> 0) % THEME_TINTS.length]
}

/** 缩略图按这个宽度排版再整体缩放（主题样例页面的原始宽度，px） */
export const THEME_CARD_REF_WIDTH = 320
/** 色块在卡片宽度里两侧各留的比例（和 ThemeLibraryPage 的样式一致） */
export const THEME_TILE_PAD_RATIO = 0.07

const MIN_CARD: Record<ViewportTier, number> = { mobile: 132, narrow: 132, laptop: 124, main: 132, wide: 112, ultra: 132 }
const GAP: Record<ViewportTier, number> = { mobile: 14, narrow: 14, laptop: 10, main: 14, wide: 10, ultra: 14 }

/** 素材页（页面模式）的主题网格：卡片比排版页大得多，缩略图放大的上限也放开 */
export const THEME_PAGE_GRID = { min: 260, gap: 16, maxScale: 1.2 } as const

export interface ThemeGridSpec {
  min: number
  gap: number
  maxScale: number
}

export function themeCardMin(tier: ViewportTier) {
  return MIN_CARD[tier]
}

export function themeCardGap(tier: ViewportTier) {
  return GAP[tier]
}

/**
 * 按列表内宽算出 auto-fill 会排出几列、每张卡多宽，以及缩略图要缩放多少，
 * 让卡片放大时缩略图等比放大，而不是在同样大的缩略图旁多留白。
 */
export function themeCardGrid(listWidth: number, tier: ViewportTier, spec?: ThemeGridSpec) {
  const min = spec?.min ?? MIN_CARD[tier]
  const gap = spec?.gap ?? GAP[tier]
  const maxScale = spec?.maxScale ?? 0.8
  if (!Number.isFinite(listWidth) || listWidth <= 0)
    return { columns: 2, cardWidth: min, scale: clampScale(min * (1 - 2 * THEME_TILE_PAD_RATIO) / THEME_CARD_REF_WIDTH, maxScale) }
  const columns = Math.max(1, Math.floor((listWidth + gap) / (min + gap)))
  const cardWidth = (listWidth - gap * (columns - 1)) / columns
  return { columns, cardWidth, scale: clampScale(cardWidth * (1 - 2 * THEME_TILE_PAD_RATIO) / THEME_CARD_REF_WIDTH, maxScale) }
}

function clampScale(value: number, max: number) {
  return Math.min(Math.max(value, 0.3), max)
}
