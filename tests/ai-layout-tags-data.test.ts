import type { BlockTags, ItemTags, LayoutTag, ThemeTags } from '@/utils/ai/layout-tags/vocabulary'
import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { layoutPresets } from '@/utils/ai/layout-catalog'
import { BLOCK_TAGS, blockEntries, THEME_TAGS, themeEntries, themeIsDark } from '@/utils/ai/layout-tags'
import { parseColor } from '@/utils/ai/layout-tags/color'
import { allTags, DENSITIES, GENRES, LOOKS, MOODS, ROLES, TONES, TOPICS } from '@/utils/ai/layout-tags/vocabulary'
import { blockCategories } from '@/utils/blocks/registry'

const CATEGORIES = [`heading`, `quote`, `list`, `card`, `divider`]
const themeIds = themeOptions.map(option => option.value as string)
const registryPresets = blockCategories
  .filter(category => CATEGORIES.includes(category.id))
  .flatMap(category => category.presets)

const VOCABULARY: ReadonlyArray<readonly string[]> = [GENRES, TOPICS, TONES, MOODS, DENSITIES, LOOKS, ROLES]
const MIN_TAGS = 10
// 每个标签在同类条目里的出现比例上限；视觉特征和密度的取值本来就少，放宽到 50%
const SHARE_LIMIT = 0.4
const LOOKS_DENSITY_SHARE_LIMIT = 0.5
const MIN_TOPICS_PER_CATEGORY = 8

function inVocabulary(tag: string) {
  return VOCABULARY.some(words => words.includes(tag))
}

/** 一个标签集合的稳定签名，用来比较两个条目的标签是否完全相同 */
function signature(tags: ItemTags) {
  return [...allTags(tags)].sort().join(`,`)
}

/** 同一批条目里，标签出现比例超过上限的列表（含具体标签和个数）。looks、density 用放宽的上限 */
function overused(entries: ItemTags[]) {
  const total = entries.length
  const counts = new Map<string, number>()
  const bump = (dimension: string, tag: string) => {
    const key = `${dimension}:${tag}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const tags of entries) {
    tags.genre.forEach(tag => bump(`genre`, tag))
    tags.topic.forEach(tag => bump(`topic`, tag))
    tags.tone.forEach(tag => bump(`tone`, tag))
    tags.mood.forEach(tag => bump(`mood`, tag))
    bump(`density`, tags.density)
    tags.looks.forEach(tag => bump(`looks`, tag))
    ;(tags.roles ?? []).forEach(tag => bump(`roles`, tag))
  }
  return [...counts]
    .filter(([key, count]) => count / total > (/^(?:density|looks):/u.test(key) ? LOOKS_DENSITY_SHARE_LIMIT : SHARE_LIMIT))
    .map(([key, count]) => `${key} ${count}/${total}`)
}

function expectRange(value: number, min: number, max: number, label: string) {
  expect(value, `${label} 个数 ${value}，应在 ${min}~${max}`).toBeGreaterThanOrEqual(min)
  expect(value, `${label} 个数 ${value}，应在 ${min}~${max}`).toBeLessThanOrEqual(max)
}

function usedTopics(entries: ItemTags[]) {
  return new Set(entries.flatMap(tags => tags.topic))
}

describe(`主题标签数据`, () => {
  it(`24 个主题都有标签，也没有指向不存在主题的键`, () => {
    expect(themeIds).toHaveLength(24)
    for (const id of themeIds)
      expect(THEME_TAGS[id], id).toBeDefined()
    expect(Object.keys(THEME_TAGS).filter(id => !themeIds.includes(id))).toEqual([])
  })

  it(`每个主题手写标签不少于 10 个，全部来自词表，没有重复`, () => {
    for (const id of themeIds) {
      const flat = allTags(THEME_TAGS[id])
      expect(flat.length, `${id} 标签数`).toBeGreaterThanOrEqual(MIN_TAGS)
      expect(flat.filter(tag => !inVocabulary(tag)), `${id} 词表外的词`).toEqual([])
      expect(new Set(flat).size, `${id} 有重复标签`).toBe(flat.length)
      expect((DENSITIES as readonly string[]).includes(THEME_TAGS[id].density), `${id} 密度`).toBe(true)
    }
  })

  it(`每个主题各维度个数：文章类型 2~3、话题 2~3、气质 3~4、情绪 1~2、视觉特征 3~4`, () => {
    for (const id of themeIds) {
      const tags = THEME_TAGS[id]
      expectRange(tags.genre.length, 2, 3, `${id} 文章类型`)
      expectRange(tags.topic.length, 2, 3, `${id} 话题`)
      expectRange(tags.tone.length, 3, 4, `${id} 气质`)
      expectRange(tags.mood.length, 1, 2, `${id} 情绪`)
      expectRange(tags.looks.length, 3, 4, `${id} 视觉特征`)
    }
  })

  it(`任意两个主题的标签集合不完全相同`, () => {
    const seen = new Map<string, string>()
    for (const id of themeIds) {
      const key = signature(THEME_TAGS[id])
      expect(seen.get(key), `${id} 与 ${seen.get(key)} 标签相同`).toBeUndefined()
      seen.set(key, id)
    }
  })

  it(`深色底主题恰好是 neon、terminal、blueprint`, () => {
    const dark = themeIds.filter(id => (THEME_TAGS[id] as ThemeTags).dark === true)
    expect(dark.sort()).toEqual([`blueprint`, `neon`, `terminal`])
    expect(themeIsDark(`neon`)).toBe(true)
    expect(themeIsDark(`ink`)).toBe(false)
    expect(themeIsDark(`no-such`)).toBe(false)
  })

  it(`区分度：任一标签不超过 40%（视觉特征、密度不超过 50%）`, () => {
    expect(overused(themeIds.map(id => THEME_TAGS[id])), `主题区分度`).toEqual([])
  })

  it(`20 个话题每个至少被 1 个主题使用`, () => {
    const used = usedTopics(themeIds.map(id => THEME_TAGS[id]))
    expect(TOPICS.filter(topic => !used.has(topic)), `没有主题使用的话题`).toEqual([])
  })

  it(`每个主题的主色都能解析，themeEntries 覆盖全部 24 个`, () => {
    for (const option of themeOptions)
      expect(parseColor(option.defaultPrimaryColor), `${option.value} 主色`).not.toBeNull()
    const entries = themeEntries()
    expect(entries.map(entry => entry.id)).toEqual(themeIds)
    expect(entries.every(entry => entry.color === themeOptions.find(o => o.value === entry.id)!.defaultPrimaryColor)).toBe(true)
  })
})

describe(`板块标签数据`, () => {
  it(`五类板块的全部预设都有标签，也没有指向不存在预设的键`, () => {
    expect(registryPresets.length).toBeGreaterThan(0)
    for (const preset of registryPresets)
      expect(BLOCK_TAGS[preset.id], preset.id).toBeDefined()
    const ids = new Set(registryPresets.map(preset => preset.id))
    expect(Object.keys(BLOCK_TAGS).filter(id => !ids.has(id))).toEqual([])
  })

  it(`每个预设手写标签（含版面作用）不少于 10 个，全部来自词表，没有重复`, () => {
    for (const preset of registryPresets) {
      const tags: BlockTags = BLOCK_TAGS[preset.id]
      const flat: LayoutTag[] = allTags(tags)
      expect(flat.length, `${preset.id} 标签数`).toBeGreaterThanOrEqual(MIN_TAGS)
      expect(flat.filter(tag => !inVocabulary(tag)), `${preset.id} 词表外的词`).toEqual([])
      expect(new Set(flat).size, `${preset.id} 有重复标签`).toBe(flat.length)
      expect((DENSITIES as readonly string[]).includes(tags.density), `${preset.id} 密度`).toBe(true)
    }
  })

  it(`每个预设各维度个数：文章类型 1~3、话题 0~3、气质 2~4、情绪 1~2、视觉特征 2~4、版面作用 1~2`, () => {
    for (const preset of registryPresets) {
      const tags: BlockTags = BLOCK_TAGS[preset.id]
      expectRange(tags.genre.length, 1, 3, `${preset.id} 文章类型`)
      expectRange(tags.topic.length, 0, 3, `${preset.id} 话题`)
      expectRange(tags.tone.length, 2, 4, `${preset.id} 气质`)
      expectRange(tags.mood.length, 1, 2, `${preset.id} 情绪`)
      expectRange(tags.looks.length, 2, 4, `${preset.id} 视觉特征`)
      expectRange(tags.roles.length, 1, 2, `${preset.id} 版面作用`)
    }
  })

  it(`每类内部，任意两个预设的标签集合不完全相同`, () => {
    for (const category of CATEGORIES) {
      const seen = new Map<string, string>()
      for (const preset of registryPresets.filter(item => item.category === category)) {
        const key = signature(BLOCK_TAGS[preset.id])
        expect(seen.get(key), `${category}：${preset.id} 与 ${seen.get(key)} 标签相同`).toBeUndefined()
        seen.set(key, preset.id)
      }
    }
  })

  it(`区分度：每类内任一标签不超过 40%（视觉特征、密度不超过 50%）`, () => {
    for (const category of CATEGORIES) {
      const tags = registryPresets.filter(item => item.category === category).map(item => BLOCK_TAGS[item.id])
      expect(overused(tags), `${category} 区分度`).toEqual([])
    }
  })

  it(`每类板块至少用到 8 个不同的话题`, () => {
    for (const category of CATEGORIES) {
      const tags = registryPresets.filter(item => item.category === category).map(item => BLOCK_TAGS[item.id])
      expect(usedTopics(tags).size, `${category} 话题数`).toBeGreaterThanOrEqual(MIN_TOPICS_PER_CATEGORY)
    }
  })

  it(`通过审计的预设都有标签，blockEntries 与之一一对应`, () => {
    const audited = layoutPresets()
    for (const preset of audited)
      expect(BLOCK_TAGS[preset.id], preset.id).toBeDefined()
    const entries = blockEntries()
    expect(entries.map(entry => entry.id)).toEqual(audited.map(preset => preset.id))
    for (const entry of entries) {
      const preset = audited.find(item => item.id === entry.id)!
      expect(entry.category).toBe(preset.category)
      expect(entry.color).toBe(preset.palette.primary)
      expect(entry.surface).toBe(preset.palette.surface)
    }
  })

  it(`每个预设的主色和底色都能解析`, () => {
    for (const preset of registryPresets) {
      expect(parseColor(preset.palette.primary), `${preset.id} primary`).not.toBeNull()
      expect(parseColor(preset.palette.surface), `${preset.id} surface`).not.toBeNull()
    }
  })
})
