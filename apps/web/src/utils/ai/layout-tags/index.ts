// 标签数据的汇总：把主题、板块的定义和标签数据拼成打分用的条目。
import type { BlockEntry, ThemeEntry } from './select'
import type { BlockTags } from './vocabulary'
import { themeOptions } from '@mobi/shared/configs'
import { layoutPresets } from '../layout-catalog'
import { CARD_BLOCK_TAGS } from './block-tags-card'
import { DIVIDER_BLOCK_TAGS } from './block-tags-divider'
import { HEADING_BLOCK_TAGS } from './block-tags-heading'
import { LIST_BLOCK_TAGS } from './block-tags-list'
import { QUOTE_BLOCK_TAGS } from './block-tags-quote'
import { THEME_TAGS } from './theme-tags'

export { THEME_TAGS }

export const BLOCK_TAGS: Record<string, BlockTags> = {
  ...HEADING_BLOCK_TAGS,
  ...QUOTE_BLOCK_TAGS,
  ...LIST_BLOCK_TAGS,
  ...CARD_BLOCK_TAGS,
  ...DIVIDER_BLOCK_TAGS,
}

// 没有标签的主题不参与打分，数据测试保证 24 个都有
export function themeEntries(): ThemeEntry[] {
  return themeOptions.flatMap((option) => {
    const tags = THEME_TAGS[option.value]
    return tags ? [{ id: option.value, tags, color: option.defaultPrimaryColor }] : []
  })
}

// 只取通过安全审计的预设；没有标签的预设跳过
export function blockEntries(): BlockEntry[] {
  return layoutPresets().flatMap((preset) => {
    const tags = BLOCK_TAGS[preset.id]
    return tags
      ? [{ id: preset.id, category: preset.category, tags, color: preset.palette.primary, surface: preset.palette.surface }]
      : []
  })
}

export function themeIsDark(id: string): boolean {
  return THEME_TAGS[id]?.dark === true
}
