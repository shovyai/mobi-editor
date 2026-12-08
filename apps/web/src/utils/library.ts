import type { IThemeOption } from '@mobi/shared/configs'
import type { BlockPreset } from '@/utils/blocks/types'
import type { MediaLayoutFamily, MediaLayoutPreset } from '@/utils/image-layouts'
import { themeCategoryOptions, themeOptions } from '@mobi/shared/configs'
import {
  filterVisibleBlockPresets,
  isBlockPresetRetired,
  isFeatureRetired,
  isThemeRetired,
  isThemeVisible,
} from '@/config/retired-features'
import { rankPresetsByRecent } from '@/utils/account-profile'
import { blockCategories, getBlockCategory, getBlockPreset } from '@/utils/blocks/registry'
import { mediaLayoutFamilyLabels, mediaLayoutPresets } from '@/utils/image-layouts'

export const LIBRARY_COLLAPSED_KEY = `mobi_library_collapsed`
export const RECENT_THEMES_KEY = `mobi_recentThemes`
export const RECENT_THEMES_LIMIT = 8
export const LIBRARY_ACTIVITY_KEY = `mobi_library_activity`
export const LIBRARY_RIGHT_SLIDER_MAX_WIDTH = 1366
export const LIBRARY_COEXIST_MIN_WIDTH = 1440
export const LIBRARY_EDITOR_MIN_PX = 360
export const LIBRARY_EDITOR_TOO_NARROW_TOAST = `窗口太窄，编辑区放不下，先把库列收起来`
export const RECENT_PAGE_LIMIT = 24
export const IMAGE_FAMILY_ORDER: readonly MediaLayoutFamily[] = [`quiet`, `focus`, `contrast`, `editorial`]
export const WORKSPACE_MODE_STORAGE_KEYS = {
  mode: `MOBI__workspace_mode`,
  chosen: `MOBI__workspace_mode_chosen`,
} as const

// image 是图文排版（现在归在组件库里）；myimages 才是用户自己上传的图片
export type LibraryPage = `theme` | `block` | `image` | `myimages` | `recent` | `mine`
export type LibrarySubFilter = `recommended` | `recent` | `favorite` | `all`
export type ThemeChangeSource = `library` | `quickbar` | `more` | `recommendation`
export type LibraryCollapseReason = `right-slider` | `editor-min` | null
export type OverlayDrawerName = `blocks` | `posts` | `folder` | `style`
export type RecentItemKind = `theme` | `block` | `image`
export type RecentActivityVia = `recent` | `favorite`

export interface RecentActivity {
  kind: RecentItemKind
  id: string
  at: number
  via: RecentActivityVia
}

export type RecentActivityTarget
  = | { action: `theme`, id: IThemeOption[`value`] }
    | { action: `library`, page: `block`, category: string, presetId: string }
    | { action: `library`, page: `image`, category: `image`, presetId: string }

export type PreviewLibraryFocus
  = | { action: `none` }
    | { action: `switch`, page: `block`, category?: string }
    | { action: `switch`, page: `image` }

export type LooksLibraryOpen
  = | { action: `library`, page: `block` }
    | { action: `dialog` }
    | { action: `none` }

export const THEME_CHANGE_SOURCES: readonly ThemeChangeSource[] = [`library`, `quickbar`, `more`, `recommendation`]

/** 推荐结果里的卡走试穿；其余主题卡仍是库里的普通切换。 */
export function libraryCardThemeSource(sub: LibrarySubFilter): ThemeChangeSource {
  return sub === `recommended` ? `recommendation` : `library`
}

export function resolvePreviewLibraryFocus(input: {
  libraryCollapsed: boolean
  kind: `block` | `image`
  category?: string
}): PreviewLibraryFocus {
  if (input.libraryCollapsed)
    return { action: `none` }
  if (input.kind === `image`) {
    // 图文排版已退场：点图片不再把库列切到图排版页
    return isFeatureRetired(`imageLayout`) ? { action: `none` } : { action: `switch`, page: `image` }
  }
  return { action: `switch`, page: `block`, category: input.category }
}

/** 手机上「换样子」原本打开图文排版对话框；它退场后手机没有这个入口，桌面仍是展开组件库。 */
export function resolveLooksLibraryOpen(isMobile: boolean, imageLayoutRetired = isFeatureRetired(`imageLayout`)): LooksLibraryOpen {
  if (isMobile)
    return imageLayoutRetired ? { action: `none` } : { action: `dialog` }
  return { action: `library`, page: `block` }
}

/** 「换样子」菜单项要不要渲染：和 resolveLooksLibraryOpen 同一个判断，免得出现点了没反应的菜单项。 */
export function canOpenLooksLibrary(isMobile: boolean, imageLayoutRetired = isFeatureRetired(`imageLayout`)): boolean {
  return resolveLooksLibraryOpen(isMobile, imageLayoutRetired).action !== `none`
}

/** 图排版页退场后，所有指向它的跳转落到板块页。 */
export function resolveLibraryPage(page: LibraryPage, imageLayoutRetired = isFeatureRetired(`imageLayout`)): LibraryPage {
  return page === `image` && imageLayoutRetired ? `block` : page
}

export function discardLegacyWorkspaceMode(storage: Pick<Storage, `getItem` | `removeItem`> = localStorage) {
  const raw = storage.getItem(WORKSPACE_MODE_STORAGE_KEYS.mode)
  storage.removeItem(WORKSPACE_MODE_STORAGE_KEYS.mode)
  storage.removeItem(WORKSPACE_MODE_STORAGE_KEYS.chosen)
  // 以前切到专业会顺手打开右栏；模式删掉后不要让旧开关把首屏撑开
  if (raw && String(raw).includes(`professional`))
    storage.removeItem(`MOBI__is_open_right_slider`)
}

export function readLibraryCollapsed(storage: Pick<Storage, `getItem`> = localStorage): boolean {
  const raw = storage.getItem(LIBRARY_COLLAPSED_KEY)
  if (raw == null)
    return true
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed === `boolean`)
      return parsed
  }
  catch {
    // 旧值可能是裸的 true/false 字符串
  }
  return raw !== `false`
}

export function writeLibraryCollapsed(collapsed: boolean, storage: Pick<Storage, `setItem`> = localStorage) {
  storage.setItem(LIBRARY_COLLAPSED_KEY, JSON.stringify(collapsed))
}

export function rememberRecentTheme(list: readonly string[], id: string, limit = RECENT_THEMES_LIMIT): string[] {
  return [id, ...list.filter(item => item !== id)].slice(0, limit)
}

export function toggleFavoriteTheme(list: readonly string[], id: string): { list: string[], on: boolean } {
  if (list.includes(id))
    return { list: list.filter(item => item !== id), on: false }
  return { list: [...list, id], on: true }
}

/** 选择器里能看到的主题：退场的不在，除非是正在用的那套（keepIds）。 */
export function visibleThemeOptions(
  options: readonly IThemeOption[] = themeOptions,
  keepIds: readonly string[] = [],
): IThemeOption[] {
  return options.filter(option => isThemeVisible(option.value, keepIds))
}

export function countThemesByCategory(
  options: readonly IThemeOption[] = themeOptions,
  categories = themeCategoryOptions,
  keepIds: readonly string[] = [],
) {
  const visible = visibleThemeOptions(options, keepIds)
  const visibleIds = new Set<string>(visible.map(option => option.value))
  return [
    { id: `all`, label: `全部`, count: visible.length },
    ...categories
      .map(category => ({
        id: category.category,
        label: category.category,
        count: category.themes.filter(theme => visibleIds.has(theme.value)).length,
      }))
      .filter(category => category.count > 0),
  ]
}

export function themeCategoryOf(value: string, categories = themeCategoryOptions): string | undefined {
  return categories.find(category => category.themes.some(theme => theme.value === value))?.category
}

export function filterThemeLibrary(input: {
  category?: string
  sub?: LibrarySubFilter
  query?: string
  recent?: readonly string[]
  favorites?: readonly string[]
  recommendedIds?: readonly string[]
  options?: readonly IThemeOption[]
  /** 退场了、但此刻还在用的主题 id，选择器里继续显示它 */
  keepIds?: readonly string[]
} = {}): IThemeOption[] {
  const options = visibleThemeOptions(input.options ?? themeOptions, input.keepIds)
  const category = input.category ?? `all`
  const sub = input.sub ?? `all`
  const query = (input.query ?? ``).trim()
  const byId = new Map<string, IThemeOption>(options.map(option => [option.value, option]))

  let list = options.slice()
  if (category !== `all`)
    list = list.filter(option => themeCategoryOf(option.value) === category)

  if (query.length >= 1) {
    list = list.filter(option => option.label.includes(query) || option.desc.includes(query))
  }

  if (sub === `recent`) {
    const allowed = new Set<string>(list.map(option => option.value))
    return (input.recent ?? [])
      .filter(id => allowed.has(id))
      .map(id => byId.get(id))
      .filter((option): option is IThemeOption => Boolean(option))
  }

  if (sub === `favorite`) {
    const favorites = new Set(input.favorites ?? [])
    return list.filter(option => favorites.has(option.value))
  }

  if (sub === `recommended`) {
    const allowed = new Set<string>(list.map(option => option.value))
    return (input.recommendedIds ?? [])
      .filter(id => allowed.has(id))
      .map(id => byId.get(id))
      .filter((option): option is IThemeOption => Boolean(option))
  }

  return list
}

export function bucketSearchLength(length: number): string {
  if (length <= 0)
    return `0`
  if (length === 1)
    return `1`
  if (length <= 3)
    return `2-3`
  if (length <= 7)
    return `4-7`
  return `8+`
}

export function resolveLibraryCollapse(input: {
  windowWidth: number
  rightSliderOpen: boolean
  libraryOpen: boolean
  editorWidth: number
}): { shouldCollapse: boolean, reason: LibraryCollapseReason } {
  if (!input.libraryOpen)
    return { shouldCollapse: false, reason: null }

  if (input.rightSliderOpen && input.windowWidth <= LIBRARY_RIGHT_SLIDER_MAX_WIDTH)
    return { shouldCollapse: true, reason: `right-slider` }

  if (input.editorWidth < LIBRARY_EDITOR_MIN_PX)
    return { shouldCollapse: true, reason: `editor-min` }

  return { shouldCollapse: false, reason: null }
}

export function canLibraryCoexistWithRightSlider(windowWidth: number) {
  return windowWidth >= LIBRARY_COEXIST_MIN_WIDTH
}

export function countBlocksByCategory(keepIds: ReadonlyArray<string | null | undefined> = []) {
  return blockCategories.map(category => ({
    id: category.id,
    label: category.name,
    count: filterVisibleBlockPresets(category.presets, keepIds).length,
  }))
}

function matchesBlockQuery(preset: BlockPreset, query: string) {
  return preset.name.includes(query)
    || preset.description.includes(query)
    || preset.cue.includes(query)
}

export function filterBlockLibrary(input: {
  category?: string
  sub?: LibrarySubFilter
  query?: string
  recent?: readonly string[]
  favorites?: readonly string[]
  /** 退场了、但正在编辑的那块的预设 id，列表里继续显示它 */
  keepIds?: ReadonlyArray<string | null | undefined>
} = {}): BlockPreset[] {
  const category = getBlockCategory(input.category ?? `heading`)
  const presets = filterVisibleBlockPresets(category?.presets ?? [], input.keepIds)
  const query = (input.query ?? ``).trim()
  const byId = new Map(presets.map(preset => [preset.id, preset]))
  let list = presets.slice()

  if (query.length >= 1)
    list = list.filter(preset => matchesBlockQuery(preset, query))

  if (input.sub === `recent`) {
    const allowed = new Set(list.map(preset => preset.id))
    return (input.recent ?? [])
      .filter(id => allowed.has(id))
      .map(id => byId.get(id))
      .filter((preset): preset is BlockPreset => Boolean(preset))
  }

  if (input.sub === `favorite`) {
    const favorites = new Set(input.favorites ?? [])
    return list.filter(preset => favorites.has(preset.id))
  }

  if (input.sub === `all`)
    return list

  return rankPresetsByRecent(list, input.recent)
}

export function countImageLayoutsByFamily() {
  return IMAGE_FAMILY_ORDER.map(family => ({
    id: family,
    label: mediaLayoutFamilyLabels[family],
    count: mediaLayoutPresets.filter(preset => preset.family === family).length,
  }))
}

function matchesImageQuery(preset: MediaLayoutPreset, query: string) {
  return preset.name.includes(query)
    || preset.description.includes(query)
    || preset.cue.includes(query)
}

export function filterImageLibrary(input: {
  family?: string
  sub?: LibrarySubFilter
  query?: string
  recent?: readonly string[]
  favorites?: readonly string[]
} = {}): MediaLayoutPreset[] {
  const family = input.family ?? `all`
  const query = (input.query ?? ``).trim()
  const byId = new Map(mediaLayoutPresets.map(preset => [preset.id, preset]))
  let list = mediaLayoutPresets.slice()

  if (family !== `all`)
    list = list.filter(preset => preset.family === family)

  if (query.length >= 1)
    list = list.filter(preset => matchesImageQuery(preset, query))

  if (input.sub === `recent`) {
    const allowed = new Set(list.map(preset => preset.id))
    return (input.recent ?? [])
      .filter(id => allowed.has(id))
      .map(id => byId.get(id))
      .filter((preset): preset is MediaLayoutPreset => Boolean(preset))
  }

  if (input.sub === `favorite`) {
    const favorites = new Set(input.favorites ?? [])
    return list.filter(preset => favorites.has(preset.id))
  }

  return list
}

export function rememberLibraryActivity(
  list: readonly RecentActivity[],
  entry: Omit<RecentActivity, `at`> & { at?: number },
  limit = 64,
): RecentActivity[] {
  const id = entry.id.trim()
  if (!id)
    return [...list]
  const next: RecentActivity = {
    kind: entry.kind,
    id,
    at: entry.at ?? Date.now(),
    via: entry.via,
  }
  return [
    next,
    ...list.filter(item => !(item.kind === next.kind && item.id === next.id && item.via === next.via)),
  ].slice(0, limit)
}

export function buildRecentPageItems(
  activities: readonly RecentActivity[],
  limit = RECENT_PAGE_LIMIT,
): RecentActivity[] {
  const latest = new Map<string, RecentActivity>()
  for (const item of activities) {
    const key = `${item.kind}:${item.id}`
    const previous = latest.get(key)
    if (!previous || item.at >= previous.at)
      latest.set(key, item)
  }
  return [...latest.values()]
    .sort((left, right) => right.at - left.at || left.id.localeCompare(right.id))
    .slice(0, limit)
}

export function readLibraryActivity(storage: Pick<Storage, `getItem`> = localStorage): RecentActivity[] {
  const raw = storage.getItem(LIBRARY_ACTIVITY_KEY)
  if (!raw)
    return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed))
      return []
    return parsed.flatMap((item) => {
      if (!item || typeof item !== `object`)
        return []
      const row = item as Partial<RecentActivity>
      if ((row.kind !== `theme` && row.kind !== `block` && row.kind !== `image`) || typeof row.id !== `string` || !row.id)
        return []
      return [{
        kind: row.kind,
        id: row.id,
        at: typeof row.at === `number` ? row.at : 0,
        via: row.via === `favorite` ? `favorite` : `recent`,
      }]
    })
  }
  catch {
    return []
  }
}

export function writeLibraryActivity(list: readonly RecentActivity[], storage: Pick<Storage, `setItem`> = localStorage) {
  storage.setItem(LIBRARY_ACTIVITY_KEY, JSON.stringify(list))
}

export function collectRecentActivities(input: {
  activities?: readonly RecentActivity[]
  recentThemes?: readonly string[]
  recentBlocks?: readonly string[]
  recentImages?: readonly string[]
  favoriteThemes?: readonly string[]
  favoriteBlocks?: readonly string[]
  favoriteImages?: readonly string[]
  now?: number
}): RecentActivity[] {
  const now = input.now ?? Date.now()
  const merged = [...(input.activities ?? [])]
  const push = (kind: RecentItemKind, ids: readonly string[] | undefined, via: RecentActivityVia, offset: number) => {
    ;(ids ?? []).forEach((id, index) => {
      if (!merged.some(item => item.kind === kind && item.id === id)) {
        merged.push({
          kind,
          id,
          via,
          at: now - offset - index,
        })
      }
    })
  }

  push(`theme`, input.recentThemes, `recent`, 10)
  push(`block`, input.recentBlocks, `recent`, 20)
  push(`image`, input.recentImages, `recent`, 30)
  push(`theme`, input.favoriteThemes, `favorite`, 40)
  push(`block`, input.favoriteBlocks, `favorite`, 50)
  push(`image`, input.favoriteImages, `favorite`, 60)
  return buildRecentPageItems(merged)
}

/** 最近页里不再列出退场的主题、板块和图排版。 */
export function filterRetiredRecentActivities(
  items: readonly RecentActivity[],
  keep: { themeIds?: readonly string[], blockPresetIds?: readonly string[] } = {},
  imageLayoutRetired = isFeatureRetired(`imageLayout`),
): RecentActivity[] {
  return items.filter((item) => {
    if (item.kind === `theme`)
      return !isThemeRetired(item.id) || (keep.themeIds ?? []).includes(item.id)
    if (item.kind === `block`)
      return !isBlockPresetRetired(item.id) || (keep.blockPresetIds ?? []).includes(item.id)
    return !imageLayoutRetired
  })
}

export function resolveRecentActivityTarget(item: RecentActivity): RecentActivityTarget | null {
  if (item.kind === `theme`) {
    const theme = themeOptions.find(option => option.value === item.id)
    return theme ? { action: `theme`, id: theme.value } : null
  }

  if (item.kind === `block`) {
    const preset = getBlockPreset(item.id)
    return preset
      ? { action: `library`, page: `block`, category: preset.category, presetId: preset.id }
      : null
  }

  const preset = mediaLayoutPresets.find(option => option.id === item.id)
  return preset
    ? { action: `library`, page: `image`, category: `image`, presetId: preset.id }
    : null
}
