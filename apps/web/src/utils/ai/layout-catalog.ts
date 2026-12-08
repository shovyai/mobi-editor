import type { LayoutCandidates } from './layout-tags/candidates'
import type { BlockFieldSchema, BlockPreset, BlockState } from '@/utils/blocks/types'
import { themeOptions } from '@mobi/shared/configs'
import { blockCategories, buildBlockMarkup, getBlockCategory } from '@/utils/blocks/registry'
import { isDarkSurface } from './layout-tags/color'

/**
 * AI 排版只在这五类里选：互动类要二维码、链接、公众号名，数据类要从正文里抽数字，
 * 这些信息正文里没有，落地后会是空壳；带图卡片默认标记里有 <img。
 */
export const LAYOUT_CATEGORY_IDS = [`heading`, `quote`, `list`, `card`, `divider`] as const

export function isTextField(field: BlockFieldSchema) {
  return field.type === `text` || field.type === `textarea`
}

/**
 * AI 填字的起点：文字字段和链接字段全部清空，其余字段沿用默认值。
 * 卡片类板块默认带示例图和 example.com 链接，不清空会带进成品。
 */
export function blankPresetState(preset: BlockPreset): BlockState {
  const state: BlockState = { ...(getBlockCategory(preset.category)?.createDefaultState(preset) ?? {}) }
  for (const field of preset.fields) {
    if (isTextField(field) || field.type === `url`)
      state[field.key] = ``
  }
  return state
}

export function visibleText(html: string) {
  const holder = document.createElement(`div`)
  holder.innerHTML = html
  for (const element of Array.from(holder.querySelectorAll<HTMLElement>(`*`))) {
    if (element.hasAttribute(`hidden`) || element.style.display === `none`)
      element.remove()
  }
  return (holder.textContent ?? ``).replace(/\s+/gu, ``)
}

const visibleKeysCache = new Map<string, string[]>()

/**
 * 预设里真正会显示出来的文字字段（按字段定义的顺序）。
 * 做法：每个文字字段填一个不同的探针，渲染后看哪些探针出现在可见文字里。
 */
export function visibleFieldKeys(preset: BlockPreset): string[] {
  const cached = visibleKeysCache.get(preset.id)
  if (cached)
    return cached
  const textFields = preset.fields.filter(isTextField)
  const state = blankPresetState(preset)
  for (const field of textFields)
    state[field.key] = `ZQ${field.key}QZ`
  const shown = visibleText(buildBlockMarkup(preset, state))
  const keys = textFields.filter(field => shown.includes(`ZQ${field.key}QZ`)).map(field => field.key)
  visibleKeysCache.set(preset.id, keys)
  return keys
}

/** 探针用纯 ASCII，方便判断板块是否自带固定汉字 */
const PRIMARY_PROBE = `ZQPRIMARYQZ`
const HAN = /\p{Script=Han}/u

/**
 * 一个预设能不能交给 AI 选用，按字段审计的结果运行时判定：
 * - 分隔线必须没有文字字段（没有原文可以填），清空后不带固定汉字；
 * - 其余类别必须有必填文字字段，默认标记和清空后的标记都不含 <img；
 * - 只填必填字段、其余清空时，必填字段的内容必须显示出来，不漏出其他字段的默认示例文字，
 *   也不带「评注」「章节」这类固定汉字（会给文章加字）。
 */
export function isLayoutSafePreset(preset: BlockPreset): boolean {
  if (!(LAYOUT_CATEGORY_IDS as readonly string[]).includes(preset.category))
    return false
  const category = getBlockCategory(preset.category)
  if (!category)
    return false
  const textFields = preset.fields.filter(isTextField)
  if (preset.category === `divider`)
    return textFields.length === 0 && !HAN.test(visibleText(buildBlockMarkup(preset, blankPresetState(preset))))

  const required = textFields.filter(field => field.required)
  if (required.length === 0)
    return false
  if (/<img/iu.test(buildBlockMarkup(preset, category.createDefaultState(preset))))
    return false
  const blank = blankPresetState(preset)
  if (/<img/iu.test(buildBlockMarkup(preset, blank)))
    return false

  const primary = required[0].key
  if (!visibleFieldKeys(preset).includes(primary))
    return false
  const shown = visibleText(buildBlockMarkup(preset, { ...blank, [primary]: PRIMARY_PROBE }))
  if (!shown.includes(PRIMARY_PROBE))
    return false
  if (HAN.test(shown.split(PRIMARY_PROBE).join(``)))
    return false
  return textFields.every((field) => {
    const fallback = field.defaultValue
    if (field.key === primary || typeof fallback !== `string` || fallback.length < 2)
      return true
    return !shown.includes(fallback.replace(/\s+/gu, ``))
  })
}

let cache: BlockPreset[] | null = null
let cacheMap: Map<string, BlockPreset> | null = null

export function layoutPresets(): BlockPreset[] {
  if (!cache) {
    cache = blockCategories
      .filter(category => (LAYOUT_CATEGORY_IDS as readonly string[]).includes(category.id))
      .flatMap(category => category.presets)
      .filter(isLayoutSafePreset)
    cacheMap = new Map(cache.map(preset => [preset.id, preset]))
  }
  return cache
}

export function getLayoutPreset(id: string) {
  layoutPresets()
  return cacheMap?.get(id)
}

export interface LayoutTheme {
  id: string
  label: string
  desc: string
}

export function layoutThemes(): LayoutTheme[] {
  return themeOptions.map(({ value, label, desc }) => ({ id: value, label, desc }))
}

export function isLayoutThemeId(id: string) {
  return themeOptions.some(option => option.value === id)
}

const CATEGORY_TITLES: Record<(typeof LAYOUT_CATEGORY_IDS)[number], string> = {
  heading: `标题类（只配标题单元）`,
  list: `列表类（只配列表单元）`,
  quote: `引用类（配段落或引用单元）`,
  card: `卡片类（配段落或引用单元）`,
  divider: `分隔线（用 after 插在某个单元后面，不带字段）`,
}

/** 预设里会显示的字段的文字描述，同一类里签名相同的预设共用一行「字段：」 */
export function layoutFieldSignature(preset: BlockPreset): string {
  const visible = new Set(visibleFieldKeys(preset))
  const fields = preset.fields.filter(field => isTextField(field) && visible.has(field.key))
  if (fields.length === 0)
    return `无字段`
  return fields.map(field => `${field.key}（${field.label}${field.required ? `，必填` : ``}）`).join(`、`)
}

/** 发给模型的板块目录：只列候选，每类里按可见字段分组，每组先写一次「字段：」，再列该组的候选 */
export function buildCandidateCatalogText(candidates: LayoutCandidates): string {
  return (Object.keys(CATEGORY_TITLES) as Array<keyof typeof CATEGORY_TITLES>).flatMap((categoryId) => {
    const groups = new Map<string, string[]>()
    for (const candidate of candidates.blocks[categoryId] ?? []) {
      const preset = getLayoutPreset(candidate.id)
      if (!preset)
        continue
      const signature = layoutFieldSignature(preset)
      // 深底板块单独标出，模型才能按「明暗与主题一致」的规则选
      const dark = isDarkSurface(candidate.surface) ? `｜深色底` : ``
      const line = `- ${preset.id}｜${preset.name}｜${candidate.hue}｜${candidate.tags.roles.join(`、`)}｜${candidate.tags.looks.join(`、`)}｜${preset.description}${dark}`
      groups.set(signature, [...(groups.get(signature) ?? []), line])
    }
    // 这一类没有候选就不写标题，免得模型以为还有得选
    if (groups.size === 0)
      return []
    const lines = [...groups].flatMap(([signature, items]) => [`字段：${signature}`, ...items])
    return [[CATEGORY_TITLES[categoryId], ...lines].join(`\n`)]
  }).join(`\n\n`)
}

/** 主题的强调色，选了主题后画色点和做配色校验都用它 */
export function layoutThemeColor(id: string): string | undefined {
  return themeOptions.find(option => option.value === id)?.defaultPrimaryColor
}
