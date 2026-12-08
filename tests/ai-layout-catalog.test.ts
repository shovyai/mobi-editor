import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import {
  blankPresetState,
  buildCandidateCatalogText,
  getLayoutPreset,
  isLayoutSafePreset,
  isLayoutThemeId,
  isTextField,
  layoutFieldSignature,
  layoutPresets,
  layoutThemeColor,
  layoutThemes,
  visibleFieldKeys,
} from '@/utils/ai/layout-catalog'
import { buildCandidates } from '@/utils/ai/layout-tags/candidates'
import { blockCategories, buildBlockMarkup, getBlockPreset } from '@/utils/blocks/registry'

function visibleText(html: string) {
  const holder = document.createElement(`div`)
  holder.innerHTML = html
  for (const element of Array.from(holder.querySelectorAll<HTMLElement>(`*`))) {
    if (element.hasAttribute(`hidden`) || element.style.display === `none`)
      element.remove()
  }
  return (holder.textContent ?? ``).replace(/\s+/gu, ``)
}

describe(`排版的可选板块`, () => {
  it(`恰好 90 个：标题 20、引用 17、列表 19、卡片 16、分隔线 18`, () => {
    const counts: Record<string, number> = {}
    for (const preset of layoutPresets())
      counts[preset.category] = (counts[preset.category] ?? 0) + 1
    expect(counts).toEqual({ heading: 20, quote: 17, list: 19, card: 16, divider: 18 })
    expect(layoutPresets()).toHaveLength(90)
  })

  it(`不含互动类、数据类，也不含审计排除的 13 个预设`, () => {
    const ids = new Set(layoutPresets().map(preset => preset.id))
    expect([...ids].some(id => id.startsWith(`interactive-`) || id.startsWith(`data-`))).toBe(false)
    const excluded = [
      `card-profile-note`,
      `card-product-window`,
      `card-reading-shelf`,
      `card-reader-review`,
      `card-image-feature`,
      `divider-chapter-index`,
      `divider-caption-bridge`,
      `quote-interview-exchange`,
      `card-quoted-voice`,
      `heading-vertical-mark`,
      `list-balance-sheet`,
      `quote-seal-imprint`,
      `quote-text-commentary`,
    ]
    for (const id of excluded)
      expect(ids.has(id), `${id} 不该进名单`).toBe(false)
  })

  it(`blankPresetState 清空文字和链接字段，其余沿用默认`, () => {
    const preset = getBlockPreset(`card-key-points`)!
    const state = blankPresetState(preset)
    for (const field of preset.fields) {
      if (isTextField(field) || field.type === `url`)
        expect(state[field.key], field.key).toBe(``)
    }
    expect(state.imageUrl).toBe(``)
    expect(state.linkUrl).toBe(``)
  })

  it(`每个可选板块：清空后只填必填字段，成品没有 <img、必填字段可见、不漏默认示例文字`, () => {
    for (const preset of layoutPresets()) {
      const state = blankPresetState(preset)
      const required = preset.fields.filter(field => isTextField(field) && field.required)
      if (preset.category === `divider`) {
        expect(preset.fields.filter(isTextField), preset.id).toEqual([])
        expect(/<img/iu.test(buildBlockMarkup(preset, state)), preset.id).toBe(false)
        continue
      }
      expect(required.length, preset.id).toBeGreaterThan(0)
      const primary = required[0].key
      const html = buildBlockMarkup(preset, { ...state, [primary]: `ZQPRIMARYQZ` })
      expect(/<img/iu.test(html), `${preset.id} 含 <img`).toBe(false)
      const shown = visibleText(html)
      expect(shown.includes(`ZQPRIMARYQZ`), `${preset.id} 的 ${primary} 不显示`).toBe(true)
      for (const field of preset.fields.filter(isTextField)) {
        const fallback = field.defaultValue
        if (field.key !== primary && typeof fallback === `string` && fallback.length >= 2)
          expect(shown.includes(fallback.replace(/\s+/gu, ``)), `${preset.id} 漏出默认文字 ${field.key}=${fallback}`).toBe(false)
      }
    }
  })

  it(`每个可选板块：清空后只填必填字段，去掉探针后没有残留汉字`, () => {
    for (const preset of layoutPresets()) {
      if (preset.category === `divider`)
        continue
      const required = preset.fields.find(field => isTextField(field) && field.required)!
      const shown = visibleText(buildBlockMarkup(preset, { ...blankPresetState(preset), [required.key]: `ZQPRIMARYQZ` }))
      const residue = shown.split(`ZQPRIMARYQZ`).join(``)
      expect(/\p{Script=Han}/u.test(residue), `${preset.id} 自带固定文字：${residue}`).toBe(false)
    }
  })

  it(`分隔线清空后没有汉字`, () => {
    for (const preset of layoutPresets().filter(item => item.category === `divider`))
      expect(/\p{Script=Han}/u.test(visibleText(buildBlockMarkup(preset, blankPresetState(preset)))), preset.id).toBe(false)
  })

  it(`visibleFieldKeys：只返回真正显示出来的文字字段`, () => {
    const opening = visibleFieldKeys(getBlockPreset(`quote-opening-mark`)!)
    expect(opening).toContain(`quote`)
    expect(opening).not.toContain(`question`)
    expect(visibleFieldKeys(getBlockPreset(`heading-signal-banner`)!)).toContain(`title`)
    for (const preset of layoutPresets()) {
      const required = preset.fields.filter(field => isTextField(field) && field.required)
      const shown = visibleFieldKeys(preset)
      if (preset.category === `divider`) {
        expect(shown, preset.id).toEqual([])
        continue
      }
      for (const field of required)
        expect(shown, `${preset.id} 的必填字段 ${field.key} 不显示`).toContain(field.key)
    }
  })

  it(`守卫能识别不合格的预设：带图的、带文字的分隔线`, () => {
    expect(isLayoutSafePreset(getBlockPreset(`card-image-feature`)!)).toBe(false)
    expect(isLayoutSafePreset(getBlockPreset(`divider-chapter-index`)!)).toBe(false)
    expect(isLayoutSafePreset(getBlockPreset(`interactive-signal-follow`)!)).toBe(false)
    expect(isLayoutSafePreset(getBlockPreset(`quote-paper-card`)!)).toBe(true)
    expect(isLayoutSafePreset(getBlockPreset(`divider-retina-hairline`)!)).toBe(true)
  })

  it(`守卫能识别自带固定中文文字的预设`, () => {
    for (const id of [`heading-vertical-mark`, `list-balance-sheet`, `quote-seal-imprint`, `quote-text-commentary`])
      expect(isLayoutSafePreset(getBlockPreset(id)!), id).toBe(false)
  })

  it(`getLayoutPreset 只认名单内的 id`, () => {
    expect(getLayoutPreset(`quote-paper-card`)?.id).toBe(`quote-paper-card`)
    expect(getLayoutPreset(`card-image-feature`)).toBeUndefined()
    expect(getLayoutPreset(`no-such`)).toBeUndefined()
  })

  it(`没有预设被漏算：名单是全部预设的子集`, () => {
    const all = new Set(blockCategories.flatMap(category => category.presets.map(preset => preset.id)))
    for (const preset of layoutPresets())
      expect(all.has(preset.id)).toBe(true)
  })

  it(`24 套主题都在目录里`, () => {
    expect(layoutThemes()).toHaveLength(24)
    expect(layoutThemes().map(theme => theme.id)).toEqual(themeOptions.map(option => option.value))
    expect(isLayoutThemeId(`ink`)).toBe(true)
    expect(isLayoutThemeId(`no-such-theme`)).toBe(false)
  })

  it(`主题强调色取 defaultPrimaryColor，未知主题没有`, () => {
    expect(layoutThemeColor(`ink`)).toBe(themeOptions.find(option => option.value === `ink`)!.defaultPrimaryColor)
    expect(layoutThemeColor(`no-such-theme`)).toBeUndefined()
  })

  it(`候选目录里每个预设都挂在自己的可见字段签名下，看不见的字段不出现`, () => {
    const candidates = buildCandidates({ genre: [`观点评论`, `情感散文`], topic: [], tone: [`克制`, `文艺`], mood: [], density: `适中` })
    const fieldLineOf = new Map<string, string>()
    let current = ``
    for (const line of buildCandidateCatalogText(candidates).split(`\n`)) {
      if (line.startsWith(`字段：`))
        current = line
      else if (line === ``)
        current = ``
      else if (line.startsWith(`- `))
        fieldLineOf.set(line.slice(2).split(`｜`)[0], current)
    }
    expect(fieldLineOf.size).toBe(candidates.presetIds.size)
    for (const id of candidates.presetIds)
      expect(fieldLineOf.get(id), id).toBe(`字段：${layoutFieldSignature(getLayoutPreset(id)!)}`)
    expect(candidates.blocks.divider.length).toBeGreaterThan(0)
    for (const id of candidates.blocks.divider.map(item => item.id))
      expect(fieldLineOf.get(id), id).toBe(`字段：无字段`)
    // 没有候选的预设不出现
    expect([...fieldLineOf.keys()].every(id => candidates.presetIds.has(id))).toBe(true)
    expect(layoutFieldSignature(getBlockPreset(`heading-signal-banner`)!)).toContain(`title（`)
  })
})
