import type { TextEdit } from './edits'
import type { HarmonyBlock } from './layout-tags/harmony'
import type { LayoutProfile } from './layout-tags/vocabulary'
import type { TextUnit, UnitKind } from './segment'
import type { BlockState } from '@/utils/blocks/types'
import { extractJson } from '@/services/ai/json'
import { buildBlockMarkup } from '@/utils/blocks/registry'
import { blankPresetState, getLayoutPreset, isLayoutThemeId, isTextField, layoutThemeColor, visibleFieldKeys, visibleText } from './layout-catalog'
import { themeIsDark } from './layout-tags'
import { checkHarmony } from './layout-tags/harmony'

export interface PlanBlock {
  /** replace：替换第 unit 个单元；divider：插在第 unit 个单元后面 */
  type: `replace` | `divider`
  unit: number
  preset: string
  state: BlockState
}

export interface RejectedItem {
  label: string
  reason: string
}

export interface LayoutPlan {
  theme: { id: string, reason: string } | null
  blocks: PlanBlock[]
  rejected: RejectedItem[]
  /** 第一次请求识别出的文章画像，界面展示用 */
  profile?: LayoutProfile
  /** 所选主题的强调色，界面画色点用 */
  themeColor?: string
}

export interface ValidateOptions {
  /** 候选范围：只有两段式流程会传，没传就不做范围检查 */
  candidates?: { presetIds: Set<string> }
  /** 代码选定的主题：写进 plan.theme，搭配规则（撞色、互补、明暗）按它检查；没传就跳过依赖主题的规则。模型给的 theme 一律忽略 */
  theme?: { id: string, reason: string }
}

export type PlanResult = { ok: true, plan: LayoutPlan } | { ok: false }

const NOT_CANDIDATE = `不在候选范围内`

/** 字段合起来至少要盖住原文这么多的有意义字符，防止模型悄悄删字 */
export const MIN_COVERAGE = 0.95

/** 不管原文多长，最多允许丢这么多个有意义字符 */
export const MAX_MISSING_CHARS = 8

const UNIT_PRESET_CATEGORIES: Record<Exclude<UnitKind, `protected`>, string[]> = {
  heading: [`heading`],
  list: [`list`],
  paragraph: [`quote`, `card`],
  quote: [`quote`, `card`],
}

const KIND_LABEL: Record<UnitKind, string> = {
  heading: `标题单元`,
  paragraph: `段落单元`,
  list: `列表单元`,
  quote: `引用单元`,
  protected: `受保护单元`,
}

/** 只有空白和装饰性标点可以不被字段覆盖；% - + ¥ $ ° = @ # & 这类符号必须保留 */
const IGNORABLE = /[\s\u200B-\u200D，。、；：！？,.;:!?…—·“”‘’"'《》〈〉「」『』（）()【】[\]]/u

export function squash(text: string) {
  return text.replace(/[\s\u200B-\u200D]+/gu, ``)
}

/** 去掉所有空白，并记下 compact 的每个字符在原文里的下标 */
export function compactWithMap(text: string): { compact: string, map: number[] } {
  let compact = ``
  const map: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    if (/[\s\u200B-\u200D]/u.test(text[index]))
      continue
    compact += text[index]
    map.push(index)
  }
  return { compact, map }
}

/** needle 在 compact 里第一个不与已占用区间重叠的出现位置；exists 表示原文里有没有出现过 */
function findFree(compact: string, needle: string, occupied: boolean[]) {
  let exists = false
  let from = compact.indexOf(needle)
  while (from >= 0) {
    exists = true
    if (!occupied.slice(from, from + needle.length).some(Boolean))
      return { at: from, exists }
    from = compact.indexOf(needle, from + 1)
  }
  return { at: -1, exists }
}

/** compact[from, to) 里有意义的字符总数，以及其中没被占用的个数 */
function countMeaningful(compact: string, occupied: boolean[], from = 0, to = compact.length) {
  let total = 0
  let missing = 0
  for (let index = from; index < to; index += 1) {
    if (IGNORABLE.test(compact[index]))
      continue
    total += 1
    if (!occupied[index])
      missing += 1
  }
  return { total, missing }
}

function allowedMissing(total: number) {
  return Math.min(MAX_MISSING_CHARS, Math.floor(total * (1 - MIN_COVERAGE) + 1e-9))
}

/** 各字段在原文里匹配到的区间取并集（互不重叠地分配），返回覆盖率（空白和装饰性标点不计） */
export function coverageOf(unitText: string, values: string[]) {
  const { compact } = compactWithMap(unitText)
  if (!compact)
    return 0
  const occupied = Array.from({ length: compact.length }, () => false)
  for (const value of values) {
    const needle = squash(value)
    if (!needle)
      continue
    let at = findFree(compact, needle, occupied).at
    if (at < 0)
      at = compact.indexOf(needle)
    if (at >= 0)
      occupied.fill(true, at, at + needle.length)
  }
  const { total, missing } = countMeaningful(compact, occupied)
  return total === 0 ? 1 : 1 - missing / total
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === `object` && !Array.isArray(value) ? value as Record<string, unknown> : null
}

/**
 * 校验模型返回的排版方案。任何一条不合格就丢弃这一条并记录原因，
 * 不合格的内容不会进入后面的写回。整体无法解析时返回 { ok: false }。
 */
export function validateLayoutPlan(rawText: string, units: TextUnit[], options: ValidateOptions = {}): PlanResult {
  const root = asRecord(extractJson(rawText))
  if (!root || !Array.isArray(root.blocks))
    return { ok: false }

  const rejected: RejectedItem[] = []
  const blocks: PlanBlock[] = []
  // 每个块对应的「第 N 条」序号，搭配规则丢弃时沿用同样的写法
  const labels = new Map<PlanBlock, string>()
  const usedUnits = new Set<number>()
  const dividerAfter = new Set<number>()
  const rawBlocks: unknown[] = root.blocks

  rawBlocks.forEach((item, position) => {
    const label = `第 ${position + 1} 条`
    const reject = (reason: string) => {
      rejected.push({ label, reason })
    }
    const entry = asRecord(item)
    if (!entry)
      return reject(`格式不对`)

    const preset = typeof entry.preset === `string` ? getLayoutPreset(entry.preset) : undefined
    if (!preset)
      return reject(`板块 ${String(entry.preset)} 不存在或不在可用范围内`)
    if (options.candidates && !options.candidates.presetIds.has(preset.id))
      return reject(NOT_CANDIDATE)

    if (preset.category === `divider`) {
      const after = entry.after
      if (typeof after !== `number` || !Number.isInteger(after) || !units[after])
        return reject(`分隔线要插在哪个单元后面没写对`)
      if (dividerAfter.has(after))
        return reject(`同一个位置重复插入分隔线`)
      dividerAfter.add(after)
      const divider: PlanBlock = { type: `divider`, unit: after, preset: preset.id, state: blankPresetState(preset) }
      blocks.push(divider)
      labels.set(divider, label)
      return
    }

    const unitIndex = entry.unit
    const unit = typeof unitIndex === `number` && Number.isInteger(unitIndex) ? units[unitIndex] : undefined
    if (!unit)
      return reject(`单元 ${String(unitIndex)} 不存在`)
    if (unit.kind === `protected`)
      return reject(`单元 ${unit.index} 受保护，不能改动`)
    if (usedUnits.has(unit.index))
      return reject(`单元 ${unit.index} 被重复选用`)
    if (!UNIT_PRESET_CATEGORIES[unit.kind].includes(preset.category))
      return reject(`${preset.name} 不适合用在${KIND_LABEL[unit.kind]}上`)

    const fields = asRecord(entry.fields)
    if (!fields)
      return reject(`没有给出字段`)

    const textFields = new Map(preset.fields.filter(isTextField).map(field => [field.key, field]))
    const visibleKeys = new Set(visibleFieldKeys(preset))
    const state = blankPresetState(preset)
    const { compact, map } = compactWithMap(unit.text)
    const occupied = Array.from({ length: compact.length }, () => false)
    for (const [key, value] of Object.entries(fields)) {
      if (!textFields.has(key))
        return reject(`字段 ${key} 不属于 ${preset.name}`)
      // 模型常对用不到的字段写 null 或空串，这些不算填了内容，先跳过再查是否可见
      if (value === null || value === undefined)
        continue
      if (typeof value !== `string`)
        return reject(`字段 ${key} 不是文字`)
      const needle = squash(value)
      if (!needle)
        continue
      if (!visibleKeys.has(key))
        return reject(`字段 ${key} 在「${preset.name}」里不会显示出来，文字会丢掉`)
      const { at, exists } = findFree(compact, needle, occupied)
      if (at < 0)
        return reject(exists ? `字段 ${key} 重复使用了原文里的同一段文字` : `字段 ${key} 的内容不是原文里的原句`)
      occupied.fill(true, at, at + needle.length)
      // 写入的是原文切片，不是模型给的字符串
      state[key] = unit.text.slice(map[at], map[at + needle.length - 1] + 1).trim()
    }
    for (const field of textFields.values()) {
      if (field.required && !String(state[field.key]).trim())
        return reject(`必填字段 ${field.key} 没有填`)
    }
    const rendered = visibleText(buildBlockMarkup(preset, state))
    for (const field of textFields.values()) {
      const filled = String(state[field.key]).trim()
      if (filled && !rendered.includes(squash(filled)))
        return reject(`字段 ${field.key} 在「${preset.name}」里不会显示出来，文字会丢掉`)
    }
    if (unit.kind === `list` && unit.items) {
      let offset = 0
      for (const [itemIndex, item] of unit.items.entries()) {
        const length = compactWithMap(item).compact.length
        const { total, missing } = countMeaningful(compact, occupied, offset, offset + length)
        offset += length
        if (missing > allowedMissing(total))
          return reject(`列表的第 ${itemIndex + 1} 条没有填进字段，有文字被丢掉`)
      }
    }
    const overall = countMeaningful(compact, occupied)
    if (overall.missing > allowedMissing(overall.total))
      return reject(`字段内容没有覆盖原文，有文字被丢掉`)

    usedUnits.add(unit.index)
    const replaced: PlanBlock = { type: `replace`, unit: unit.index, preset: preset.id, state }
    blocks.push(replaced)
    labels.set(replaced, label)
  })

  // 主题由代码按标签定好，不认识的 id 当没传
  const theme = options.theme && isLayoutThemeId(options.theme.id) ? options.theme : null
  const kept = applyHarmony(blocks, labels, theme?.id, rejected)
  return { ok: true, plan: { theme, blocks: kept, rejected } }
}

/**
 * 搭配规则是硬规则，不管有没有候选范围都要执行。
 * 规则按文章顺序判断（同一单元里分隔线在板块之后），但返回的块保持模型给出的原有顺序。
 */
function applyHarmony(blocks: PlanBlock[], labels: Map<PlanBlock, string>, themeId: string | undefined, rejected: RejectedItem[]): PlanBlock[] {
  const ordered = blocks
    .map((block, position) => ({ block, position }))
    .sort((a, b) => a.block.unit - b.block.unit || Number(a.block.type === `divider`) - Number(b.block.type === `divider`) || a.position - b.position)
  const input: HarmonyBlock[] = ordered.map(({ block }, index) => {
    const preset = getLayoutPreset(block.preset)!
    return { index, preset: preset.id, category: preset.category, color: preset.palette.primary, surface: preset.palette.surface }
  })
  const themeColor = themeId ? layoutThemeColor(themeId) : undefined
  const verdicts = checkHarmony(input, themeId && themeColor ? { color: themeColor, dark: themeIsDark(themeId) } : null)

  const dropped = new Set<PlanBlock>()
  ordered.forEach(({ block }, index) => {
    const verdict = verdicts[index]
    if (verdict.keep)
      return
    dropped.add(block)
    rejected.push({ label: labels.get(block) ?? `第 ? 条`, reason: verdict.reason ?? `搭配不协调` })
  })
  return blocks.filter(block => !dropped.has(block))
}

/** 单元前面紧挨着上一行（中间没有空行）时，板块前要补一个换行 */
function needsBlankBefore(content: string, from: number) {
  return from >= 2 && content[from - 1] === `\n` && content[from - 2] !== `\n`
}

/** 单元后面紧挨着下一行（中间没有空行）时，板块后要补一个换行，否则下一行会被 HTML 块吞掉 */
function needsBlankAfter(content: string, to: number) {
  return content[to] === `\n` && to + 1 < content.length && content[to + 1] !== `\n`
}

/** 把通过校验的方案变成带原文核对的编辑；板块 HTML 一律由 buildBlockMarkup 生成 */
export function buildLayoutEdits(blocks: PlanBlock[], units: TextUnit[], content: string): TextEdit[] {
  const edits: TextEdit[] = []
  for (const block of blocks) {
    const preset = getLayoutPreset(block.preset)
    const unit = units[block.unit]
    if (!preset || !unit)
      continue
    const markup = buildBlockMarkup(preset, block.state)
    if (block.type === `replace`) {
      const insert = (needsBlankBefore(content, unit.from) ? `\n` : ``) + markup + (needsBlankAfter(content, unit.to) ? `\n` : ``)
      edits.push({ from: unit.from, to: unit.to, expected: unit.raw, insert })
    }
    else {
      const insert = `\n\n${markup}${needsBlankAfter(content, unit.to) ? `\n` : ``}`
      edits.push({ from: unit.to, to: unit.to, expected: ``, insert, before: unit.raw })
    }
  }
  return edits
}
