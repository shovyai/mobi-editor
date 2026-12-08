import { ref } from 'vue'
import { isAssetLibraryEnabled } from '@/services/api/feature'

export type RetiredFeatureKey
  = | `aiRewrite` // AI 改写入口（工具栏 AI 菜单、右键菜单、手机底栏）及 AI 设置入口
    | `imageLayout` // 图文排版入口（图排版页签、图片浮条「换排版」、手机「换样子」对话框）
    | `copyOtherFormats` // 「复制为其他格式」：只保留复制到公众号（txt）
    | `extraExports` // 导出：只保留 Markdown，藏掉 HTML / 无样式 HTML / PDF / PNG
    | `themeHoverTrial` // 主题库悬停 / 聚焦「试穿」预览；点卡片直接换主题不受影响
    | `librarySearch` // 主题库、板块库、图排版库页里的搜索框（我的图片页的搜索不动）
    | `postsPanel` // 旧的文章列表侧栏（稿子页取代了它）
    | `folderPanel` // 「打开文件夹」入口和文件夹侧栏（本地单文件导入不动）
    | `extraThemesAndBlocks`
    | `uploadImgDialog` // 图床设置 / 手机图片面板对话框的菜单入口（复制失败的补救入口保留）

export const retiredFeatures: Readonly<Record<RetiredFeatureKey, boolean>> = {
  aiRewrite: true,
  imageLayout: true,
  copyOtherFormats: true,
  extraExports: true,
  themeHoverTrial: true,
  librarySearch: true,
  postsPanel: true,
  folderPanel: true,
  uploadImgDialog: true,
  extraThemesAndBlocks: true,
}

export const FEATURE_SWITCH_GROUPS = [
  { title: `写作与素材`, features: [
    { key: `aiRewrite`, label: `AI 改写` },
    { key: `folderPanel`, label: `本地文件夹` },
    { key: `uploadImgDialog`, label: `自定义图床` },
    { key: `imageLayout`, label: `图文排版` },
    { key: `librarySearch`, label: `库内搜索` },
  ] },
  { title: `导出与界面`, features: [
    { key: `extraExports`, label: `多格式导出` },
    { key: `copyOtherFormats`, label: `其他复制格式` },
    { key: `themeHoverTrial`, label: `主题悬停试穿` },
    { key: `extraThemesAndBlocks`, label: `更多主题与板块` },
    { key: `postsPanel`, label: `旧稿子侧栏` },
  ] },
] as const

const storageKey = `MOBI__feature_flags`
type FeatureOverrides = Partial<Record<RetiredFeatureKey, boolean>>

function readOverrides(): FeatureOverrides {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? `null`)
    return value && typeof value === `object` && !Array.isArray(value) ? value : {}
  }
  catch {
    return {}
  }
}

const overrides = ref(readOverrides())

export function getFeatureEnabled(key: RetiredFeatureKey): boolean {
  const value = overrides.value[key]
  if (typeof value === `boolean`)
    return value
  return (key === `uploadImgDialog` && !isAssetLibraryEnabled()) || !retiredFeatures[key]
}

export function setFeatureEnabled(key: RetiredFeatureKey, enabled: boolean) {
  overrides.value[key] = enabled
  try {
    localStorage.setItem(storageKey, JSON.stringify(overrides.value))
  }
  catch {
    // Storage may be unavailable in the current browser session.
  }
}

export function resetFeatureFlags() {
  overrides.value = {}
  try {
    localStorage.removeItem(storageKey)
  }
  catch {
    // The switches still reset for the current session.
  }
}

export function enabledFeatureCount() {
  return FEATURE_SWITCH_GROUPS.flatMap(group => [...group.features]).filter(({ key }) => getFeatureEnabled(key)).length
}

export function isFeatureRetired(key: RetiredFeatureKey): boolean {
  return !getFeatureEnabled(key)
}

/** 不再出现在任何主题选择器里的主题（packages/core 里的定义保留，已有稿子照常渲染）。 */
export const RETIRED_THEME_IDS: readonly string[] = [
  `blueprint`,
  `terminal`,
  `neon`,
]

/** 不再出现在板块库和其他插入选择器里的板块预设（定义保留，已有内容照常渲染）。 */
export const RETIRED_BLOCK_PRESET_IDS: readonly string[] = [
  // data（17）
  `data-percent-poster`,
  `data-progress-track`,
  `data-dual-balance`,
  `data-trend-signal`,
  `data-kpi-terminal`,
  `data-podium-list`,
  `data-triple-window`,
  `data-orbit-progress`,
  `data-bar-comparison`,
  `data-plain-register`,
  `data-milestone-stamp`,
  `data-countdown-board`,
  `data-stacked-share`,
  `data-yoy-pulse`,
  `data-grade-emblem`,
  `data-number-timeline`,
  `data-price-matrix`,
  // divider（16）
  `divider-field-notes`,
  `divider-rain-dots`,
  `divider-ceremony-double`,
  `divider-fading-horizon`,
  `divider-oriental-flourish`,
  `divider-three-breaths`,
  `divider-diamond-axis`,
  `divider-manuscript-stars`,
  `divider-tidal-wave`,
  `divider-cut-zigzag`,
  `divider-compass-mark`,
  `divider-caption-bridge`,
  `divider-spectrum-band`,
  `divider-ornament-ribbon`,
  `divider-offset-balance`,
  `divider-tailor-stitch`,
  // interactive（13）
  `interactive-signal-follow`,
  `interactive-qr-window`,
  `interactive-heartbeat-like`,
  `interactive-echo-wow`,
  `interactive-paper-plane`,
  `interactive-event-ticket`,
  `interactive-reading-origin`,
  `interactive-resource-station`,
  `interactive-community-gate`,
  `interactive-appreciation-note`,
  `interactive-subscription-bell`,
  `interactive-related-reading`,
  `interactive-rights-seal`,
  // quote（8）
  `quote-center-statement`,
  `quote-margin-note`,
  `quote-type-poster`,
  `quote-double-embrace`,
  `quote-author-signature`,
  `quote-hanging-glyph`,
  `quote-color-wash`,
  `quote-ceremony-rules`,
]

const retiredThemeSet = new Set(RETIRED_THEME_IDS)
const retiredBlockPresetSet = new Set(RETIRED_BLOCK_PRESET_IDS)

export function isThemeRetired(id: string): boolean {
  return isFeatureRetired(`extraThemesAndBlocks`) && retiredThemeSet.has(id)
}

export function isBlockPresetRetired(id: string): boolean {
  return isFeatureRetired(`extraThemesAndBlocks`) && retiredBlockPresetSet.has(id)
}

/** 选择器里这个主题要不要显示：没退场的都显示；退场的只有「正在用的那套」（keepIds）还留着。 */
export function isThemeVisible(id: string, keepIds: readonly string[] = []): boolean {
  return !isThemeRetired(id) || keepIds.includes(id)
}

/** 选择器里这个板块预设要不要显示：同上，正在编辑的那块（keepIds）还留着。 */
export function isBlockPresetVisible(id: string, keepIds: readonly string[] = []): boolean {
  return !isBlockPresetRetired(id) || keepIds.includes(id)
}

/** 板块预设列表只留还在用的；keepIds 是正在编辑、正在试穿的那块，哪怕退场了也留着。 */
export function filterVisibleBlockPresets<T extends { id: string }>(
  presets: readonly T[],
  keepIds: ReadonlyArray<string | null | undefined> = [],
): T[] {
  return presets.filter(preset => !isBlockPresetRetired(preset.id) || keepIds.includes(preset.id))
}

/** 复制格式：只留复制到公众号（txt）。 */
export function isCopyModeRetired(mode: string): boolean {
  return isFeatureRetired(`copyOtherFormats`) && mode !== `txt`
}

/** 导出格式：只留 Markdown（id 为 md）。 */
export function isExportFormatRetired(id: string): boolean {
  return isFeatureRetired(`extraExports`) && id !== `md`
}

/** 主题库悬停 / 聚焦时要不要开始「试穿」。退场后一律不开始，点卡片仍直接换主题。 */
export function shouldStartThemeTrial(retired = isFeatureRetired(`themeHoverTrial`)): boolean {
  return !retired
}

/** 库页的搜索框占位文案：退场时给空串，LibraryColumn 看到空串就不画搜索框。 */
export function librarySearchPlaceholder(text: string, retired = isFeatureRetired(`librarySearch`)): string {
  return retired ? `` : text
}

/**
 * 「图床设置 / 我的图片」菜单项要不要显示。
 * 退场后只剩一条路：桌面且图片空间开着，直接去「我的图片」页，不弹对话框。
 * 其余（手机、图片空间关着）都会落到图床设置对话框，那条入口藏起来。
 */
export function canOpenImageHostSettings(input: { isMobile: boolean, assetLibraryEnabled: boolean }, retired = isFeatureRetired(`uploadImgDialog`)): boolean {
  return !retired || (input.assetLibraryEnabled && !input.isMobile)
}

/** 「高级：自定义图床」（图片空间模式下改显示图床设置）：退场后不显示。 */
export function canOpenCustomHostSettings(assetLibraryEnabled: boolean, retired = isFeatureRetired(`uploadImgDialog`)): boolean {
  return assetLibraryEnabled && !retired
}

/** 手机上「我的图片」按钮原本打开图片对话框；退场后手机不画它，桌面仍去素材页。 */
export function canOpenMobileImageSpaceDialog(isMobile: boolean, retired = isFeatureRetired(`uploadImgDialog`)): boolean {
  return !(isMobile && retired)
}
