import type { BlockPreset, BlockState } from '@/utils/blocks/types'
import { isFeatureRetired } from '@/config/retired-features'
import { DEFAULT_BLOCK_FONT_SCALE, getBlockCategory, parseBlockEntries } from '@/utils/blocks/registry'
import { listMarkdownSourceRanges } from '@/utils/blocks/source-selection'
import { bucketCount } from '@/utils/telemetry'

export const FOLLOW_THEME_PRESET_NAME = `跟随主题`
export const PASTE_CAVEAT_BADGE = `贴完会变`
export const TRIAL_COUNT_STEPS = [0, 1, 2, 3, 5, 8, 13]

export type TrialSource = `float` | `library` | `inspector`

export interface SameKindTarget {
  from: number
  to: number
  type: `native` | `block`
  raw: string
  state?: BlockState
  presetId?: string
}

const SOURCE_KIND_LABELS: Record<string, string> = {
  'heading-1': `一级标题`,
  'heading-2': `二级标题`,
  'heading-3': `三级标题`,
  'heading-4': `四级标题`,
  'heading-5': `五级标题`,
  'heading-6': `六级标题`,
  'quote': `引用`,
  'list-ul': `列表`,
  'list-ol': `列表`,
  'divider': `分隔线`,
}

const CATEGORY_LABELS: Record<string, string> = {
  heading: `标题`,
  quote: `引用`,
  list: `列表`,
  divider: `分隔线`,
  card: `卡片`,
  data: `数据`,
  interactive: `互动`,
}

export function sourceKindLabel(sourceKind: string | undefined, category: string) {
  if (sourceKind && SOURCE_KIND_LABELS[sourceKind])
    return SOURCE_KIND_LABELS[sourceKind]
  return CATEGORY_LABELS[category] ?? `板块`
}

export function inferSourceKind(selection: { category: string, sourceKind?: string }) {
  if (selection.sourceKind)
    return selection.sourceKind
  if (selection.category === `heading`)
    return `heading-2`
  if (selection.category === `quote`)
    return `quote`
  if (selection.category === `list`)
    return `list-ol`
  if (selection.category === `divider`)
    return `divider`
  return undefined
}

export function floatBarLabel(input: {
  category: string
  sourceKind?: string
  presetId?: string
  presetName?: string
}) {
  const kind = sourceKindLabel(input.sourceKind, input.category)
  const preset = input.presetId ? (input.presetName || input.presetId) : FOLLOW_THEME_PRESET_NAME
  return `${kind} · ${preset}`
}

export function sameKindActionLabel(sourceKind: string | undefined, category: string) {
  return `全篇${sourceKindLabel(sourceKind, category)}都用这个`
}

export function supportsSameKind(category: string, _sourceKind?: string) {
  return category === `heading` || category === `quote` || category === `list`
}

export function canShowFloatingBar(input: {
  isMobile: boolean
  hasBlockSelection: boolean
  hasMediaTarget: boolean
}, imageLayoutRetired = isFeatureRetired(`imageLayout`)) {
  if (input.isMobile)
    return false
  // 图片浮条只有一个「换排版」按钮，图文排版退场后它没有用处
  return input.hasBlockSelection || (input.hasMediaTarget && !imageLayoutRetired)
}

export function shouldHandleFloatHotkey(key: string, input: { floatHasFocus: boolean }) {
  if (key === `Escape`)
    return true
  if (key === `ArrowLeft` || key === `ArrowRight` || key === `Enter`)
    return input.floatHasFocus
  return false
}

export function cyclePresetId(
  rankedIds: readonly string[],
  currentId: string | null,
  direction: -1 | 1,
  includeNative: boolean,
): string | null {
  const slots: Array<string | null> = includeNative ? [null, ...rankedIds] : [...rankedIds]
  if (slots.length === 0)
    return null
  const index = slots.findIndex(id => id === currentId)
  const from = index >= 0 ? index : 0
  const next = (from + direction + slots.length) % slots.length
  return slots[next] ?? null
}

export function visiblePresetWindow(
  ids: readonly string[],
  currentId: string | null,
  size = 5,
  includeNative = false,
): Array<string | null> {
  const slots: Array<string | null> = includeNative ? [null, ...ids] : [...ids]
  if (slots.length <= size)
    return slots.slice()

  let index = slots.findIndex(id => id === currentId)
  if (index < 0)
    index = 0

  const half = Math.floor(size / 2)
  let start = index - half
  if (start < 0)
    start = 0
  if (start + size > slots.length)
    start = slots.length - size
  return slots.slice(start, start + size)
}

export function planTrialWrite() {
  return {
    message: undefined as undefined,
    composeHistory: true as const,
    trackApply: false as const,
  }
}

export function planTrialCommit(session: {
  startPresetId: string | null
  currentPresetId: string | null
  switches: number
  source: TrialSource
}) {
  if (session.currentPresetId === session.startPresetId) {
    return { track: false as const }
  }
  return {
    track: true as const,
    props: {
      source: session.source,
      trials: bucketCount(session.switches, TRIAL_COUNT_STEPS),
    },
  }
}

export function attachBlockSourceKind(markup: string, sourceKind?: string) {
  if (!sourceKind || markup.includes(`data-block-source-kind=`))
    return markup
  return markup.replace(`<section `, `<section data-block-source-kind="${sourceKind}" `)
}

export function nativeMarkdownToState(categoryId: string, raw: string, preset: BlockPreset): BlockState {
  const category = getBlockCategory(categoryId)
  const state: BlockState = category
    ? { ...category.createDefaultState(preset) }
    : {}

  Object.keys(state).forEach((key) => {
    if (typeof state[key] === `string`)
      state[key] = ``
  })

  if (categoryId === `heading`) {
    const line = raw.trim().split(`\n`)[0] ?? ``
    state.title = line.replace(/^#{1,6}\s+/u, ``).trim()
  }
  else if (categoryId === `quote`) {
    const lines = raw.split(`\n`).map(line => line.replace(/^>\s?/u, ``))
    const body = lines.filter(line => (
      !/^\s*$/u.test(line)
      && !/^[-—–]/.test(line.trim())
    ))
    state.quote = body.join(`\n`).trim()
  }
  else if (categoryId === `list`) {
    const items = raw.split(`\n`)
      .map((line) => {
        if (line.startsWith(`- `) || line.startsWith(`* `) || line.startsWith(`+ `))
          return line.slice(2)
        const ordered = line.match(/^\d+[.)] (.*)$/u)
        return ordered?.[1]
      })
      .filter((item): item is string => Boolean(item))
      .slice(0, 6)
    items.forEach((item, index) => {
      state[`item${index + 1}`] = item
    })
  }

  state.fontScale = DEFAULT_BLOCK_FONT_SCALE
  return state
}

export function collectSameKindTargets(content: string, options: {
  category: string
  sourceKind: string
}): SameKindTarget[] {
  const natives = listMarkdownSourceRanges(content)
    .filter(range => range.kind === options.sourceKind)
    .map(range => ({
      from: range.from,
      to: range.to,
      type: `native` as const,
      raw: range.raw,
    }))

  const blocks = parseBlockEntries(content)
    .filter(entry => entry.category === options.category)
    .map(entry => ({
      from: entry.from,
      to: entry.to,
      type: `block` as const,
      raw: entry.raw,
      state: { ...entry.state },
      presetId: entry.presetId,
    }))

  return [...natives, ...blocks].sort((left, right) => right.from - left.from)
}

export function selectionTitle(state: BlockState, presetName: string) {
  return String(state.title ?? state.quote ?? state.item1 ?? presetName)
}
