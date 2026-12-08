// 搭配规则：校验模型给出的板块组合在配色和节奏上是否协调。
// 按规则顺序逐条过滤，前一条丢弃的块不进入后面规则的计数，
// 否则一个本来就要被丢的块会白白挤掉后面合格的块。
//
// 「重复」与「种类」的语义因板块类别而异：
// - quote、card：同一个预设全篇只用一次，重复的只保留第一次。
// - heading、divider：同一个预设可以重复使用（全篇二级标题就该用同一种，保持一致），
//   但种类（不同 preset）最多保留最先出现的 2 种；保留的那 2 种的所有出现都保留，
//   第 3 种及以后的所有出现都丢弃。
// - list：既不限重复也不限种类。
// 互补色限量按「不同预设的种数」计数：第一次出现的预设占一个名额，
// 它被保留后所有重复出现都保留，它被丢弃后所有重复出现也丢弃。
// 明暗规则只管 quote、card：只有这两类有深底变体，其余三类全是浅底，
// 放进来会让深色主题把标题、列表、分隔线整类丢光。
import { colorRelation, isDarkSurface } from './color'

export interface HarmonyBlock {
  index: number
  preset: string
  category: string
  color: string
  surface: string
}

export interface HarmonyVerdict {
  keep: boolean
  reason?: string
}

export interface HarmonyTheme {
  color: string
  dark: boolean
}

// 互补色板块最多保留的个数
const MAX_COMPLEMENT = 2
// 与主题明暗不一致的板块最多保留的个数
const MAX_DARK_MISMATCH = 1
// 需要「只用一次」的类别，同时也是唯一参与明暗规则的类别
const UNIQUE_CATEGORIES = new Set([`quote`, `card`])
// 种类有上限的类别及其丢弃原因
const KIND_LIMITED: Record<string, string> = {
  heading: `标题类板块种类过多`,
  divider: `分隔线种类过多`,
}
// 这些类别最多保留的种类数
const MAX_KINDS = 2

export function checkHarmony(blocks: HarmonyBlock[], theme: HarmonyTheme | null): HarmonyVerdict[] {
  // 被丢弃的块写入 reason；没有 reason 的就是仍然保留
  const dropped: Array<string | undefined> = blocks.map(() => undefined)

  // 在尚未被丢弃、且满足 match 的块里，按「不同预设的种数」限量：
  // 先到的 max 种预设连同它们的所有重复出现保留，其余预设的所有出现都丢弃
  function limitKinds(match: (block: HarmonyBlock) => boolean, max: number, reason: string): void {
    const verdicts = new Map<string, boolean>()
    blocks.forEach((block, i) => {
      if (dropped[i] !== undefined || !match(block))
        return
      let keep = verdicts.get(block.preset)
      if (keep === undefined) {
        keep = verdicts.size < max
        verdicts.set(block.preset, keep)
      }
      if (!keep)
        dropped[i] = reason
    })
  }

  // 在尚未被丢弃、且满足 match 的块里，超出 max 的按顺序丢弃（按出现次数）
  function limit(match: (block: HarmonyBlock) => boolean, max: number, reason: string): void {
    let count = 0
    blocks.forEach((block, i) => {
      if (dropped[i] !== undefined || !match(block))
        return
      count += 1
      if (count > max)
        dropped[i] = reason
    })
  }

  // 1. quote、card 的同一个板块只用一次
  const seen = new Set<string>()
  blocks.forEach((block, i) => {
    if (!UNIQUE_CATEGORIES.has(block.category))
      return
    if (seen.has(block.preset))
      dropped[i] = `重复使用同一个板块`
    else
      seen.add(block.preset)
  })

  if (theme) {
    // 2. 与主题撞色
    blocks.forEach((block, i) => {
      if (dropped[i] === undefined && colorRelation(block.color, theme.color) === `clash`)
        dropped[i] = `与主题撞色`
    })

    // 3. 互补色限量，按预设种数计
    limitKinds(block => colorRelation(block.color, theme.color) === `complement`, MAX_COMPLEMENT, `互补色板块过多`)

    // 4. 明暗与主题不一致的限量，只管 quote、card；深色主题要求板块底色是深底
    limit(
      block => UNIQUE_CATEGORIES.has(block.category) && isDarkSurface(block.surface) !== theme.dark,
      MAX_DARK_MISMATCH,
      `与主题明暗不一致的板块过多`,
    )
  }

  // 5. heading、divider 的种类上限：保留最先出现的 2 种，其所有出现都保留
  const kinds = new Map<string, string[]>()
  blocks.forEach((block, i) => {
    const reason = KIND_LIMITED[block.category]
    if (dropped[i] !== undefined || reason === undefined)
      return
    const list = kinds.get(block.category) ?? []
    kinds.set(block.category, list)
    if (!list.includes(block.preset))
      list.push(block.preset)
    if (list.indexOf(block.preset) >= MAX_KINDS)
      dropped[i] = reason
  })

  return dropped.map(reason => reason === undefined ? { keep: true } : { keep: false, reason })
}
