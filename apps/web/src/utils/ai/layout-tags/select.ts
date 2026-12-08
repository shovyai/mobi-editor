// 选择：先按文章画像给 24 个主题打分，由代码定下主题；再按「画像 + 已定主题」给各类板块打分裁出候选。
// 权重用逆文档频率，人人都有的标签（如「简洁」）得分低，等于没有区分度的词不起作用。
import type { BlockTags, ItemTags, LayoutProfile, LayoutTag, ThemeTags, Warmth } from './vocabulary'
import { colorRelation, hueName, isDarkSurface, vividnessOf, warmthOf } from './color'
import { allTags } from './vocabulary'

export interface ThemeEntry {
  id: string
  tags: ThemeTags
  // 主题 defaultPrimaryColor
  color: string
}

export interface BlockEntry {
  id: string
  category: string
  tags: BlockTags
  // palette.primary
  color: string
  // palette.surface
  surface: string
}

export type Scored<T> = T & { score: number, hue: string }

export interface ThemeChoice {
  theme: ThemeEntry
  score: number
  // 命中的标签，用来生成「为什么选这个主题」的理由
  matched: string[]
}

// 每类板块给模型的候选上限
export const DEFAULT_BLOCK_LIMITS: Record<string, number> = {
  heading: 6,
  quote: 6,
  list: 5,
  card: 6,
  divider: 4,
}

// 主题对画像的权重
const THEME_WEIGHT = { genre: 3, topic: 3, tone: 2, mood: 1.5, density: 1 }
const THEME_WARMTH_BONUS = 1.5
const THEME_VIVIDNESS_BONUS = 1
const THEME_DARK_BONUS = 3

// 板块对画像的权重
const BLOCK_PROFILE_WEIGHT = { genre: 3, topic: 2, tone: 2, mood: 1, density: 1 }
// 板块对主题的权重
const BLOCK_THEME_WEIGHT = { tone: 2, looks: 1.5, density: 1 }
// 颜色权重要大到能压过标签得分：标签分动辄二三十，颜色不对的板块再贴题也不该排前面（用户反馈过选色不匹配）
const RELATION_BONUS = { same: 10, neutral: 6, complement: -8, clash: 0 }
const BLOCK_WARMTH_BONUS = 3
const BLOCK_VIVIDNESS_BONUS = 1.5
// 每类候选里互补色板块最多留几个：互补色只做点缀，搭配规则里全篇也只允许 2 种
const MAX_COMPLEMENT_PER_CATEGORY = 2
// 低于这个数量就不再因明暗排除板块，免得一类被挖空
const MIN_AFTER_SURFACE_FILTER = 2
// 只有引用、卡片有深底变体，明暗排除只管这两类
const SURFACE_CATEGORIES = new Set([`quote`, `card`])

const WARMTH_TEXT: Record<Warmth, string> = { 暖: `偏暖`, 冷: `偏冷`, 中性色: `中性色` }

export function idf(tag: LayoutTag, entries: ReadonlyArray<{ tags: ItemTags }>): number {
  const hits = entries.filter(entry => allTags(entry.tags).includes(tag)).length
  // 没有条目含该标签时按 1 算，避免除以零
  return Math.log(1 + entries.length / Math.max(hits, 1))
}

// Array.prototype.sort 是稳定排序，分数并列时保持输入顺序
function rankByScore<T extends { score: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.score - a.score)
}

interface ThemeEvaluation {
  score: number
  matched: string[]
}

function evaluateTheme(profile: LayoutProfile, theme: ThemeEntry, themes: ReadonlyArray<ThemeEntry>): ThemeEvaluation {
  // 深色底主题只在画像明确要深色时才参与：公众号阅读以浅色为主，不能因为「科技感」就默认深色
  if (theme.tags.dark && profile.scheme !== `深色`)
    return { score: Number.NEGATIVE_INFINITY, matched: [] }

  let score = 0
  const matched: string[] = []
  const hit = (tag: LayoutTag, weight: number) => {
    score += idf(tag, themes) * weight
    matched.push(tag)
  }
  for (const genre of new Set(profile.genre)) {
    if (theme.tags.genre.includes(genre))
      hit(genre, THEME_WEIGHT.genre)
  }
  for (const topic of new Set(profile.topic)) {
    if (theme.tags.topic.includes(topic))
      hit(topic, THEME_WEIGHT.topic)
  }
  for (const tone of new Set(profile.tone)) {
    if (theme.tags.tone.includes(tone))
      hit(tone, THEME_WEIGHT.tone)
  }
  for (const mood of new Set(profile.mood)) {
    if (theme.tags.mood.includes(mood))
      hit(mood, THEME_WEIGHT.mood)
  }
  if (theme.tags.density === profile.density)
    hit(profile.density, THEME_WEIGHT.density)

  // 颜色倾向不乘逆文档频率：冷暖、鲜明度是由色值推出的，不是手写标签
  if (profile.warmth && warmthOf(theme.color) === profile.warmth) {
    score += THEME_WARMTH_BONUS
    matched.push(WARMTH_TEXT[profile.warmth])
  }
  if (profile.vividness && vividnessOf(theme.color) === profile.vividness) {
    score += THEME_VIVIDNESS_BONUS
    matched.push(`色彩${profile.vividness}`)
  }
  if (theme.tags.dark) {
    score += THEME_DARK_BONUS
    matched.push(`深色`)
  }
  return { score, matched }
}

/** 主题得分；深色底主题在画像没要深色时是 -Infinity（不参与排名） */
export function scoreTheme(profile: LayoutProfile, theme: ThemeEntry, themes: ReadonlyArray<ThemeEntry>): number {
  return evaluateTheme(profile, theme, themes).score
}

/** 取得分最高的主题；并列按输入顺序。全部 0 分时取第一个非深色主题（即默认主题） */
export function selectTheme(profile: LayoutProfile, themes: ReadonlyArray<ThemeEntry>): ThemeChoice {
  const evaluated = themes.map(theme => ({ theme, ...evaluateTheme(profile, theme, themes) }))
  const best = rankByScore(evaluated.filter(item => Number.isFinite(item.score)))[0]
  if (best && best.score > 0)
    return { theme: best.theme, score: best.score, matched: best.matched }
  const fallback = themes.find(theme => !theme.tags.dark) ?? themes[0]
  if (!fallback)
    throw new Error(`no themes to select from`)
  return { theme: fallback, score: 0, matched: [] }
}

function groupByCategory(blocks: BlockEntry[]): Map<string, BlockEntry[]> {
  const groups = new Map<string, BlockEntry[]>()
  for (const block of blocks) {
    const group = groups.get(block.category)
    if (group)
      group.push(block)
    else
      groups.set(block.category, [block])
  }
  return groups
}

// 先剔除撞色；引用、卡片再剔除明暗与主题不一致的，剔完不足 2 个就放宽明暗（撞色不放宽）
function eligible(category: string, group: BlockEntry[], theme: ThemeEntry): BlockEntry[] {
  const notClash = group.filter(block => colorRelation(block.color, theme.color) !== `clash`)
  if (!SURFACE_CATEGORIES.has(category))
    return notClash
  const sameSurface = notClash.filter(block => isDarkSurface(block.surface) === Boolean(theme.tags.dark))
  return sameSurface.length >= MIN_AFTER_SURFACE_FILTER ? sameSurface : notClash
}

function scoreBlock(profile: LayoutProfile, theme: ThemeEntry, block: BlockEntry, pool: BlockEntry[]): number {
  const tags = block.tags
  let total = 0

  // 与文章画像的匹配
  for (const genre of new Set(profile.genre)) {
    if (tags.genre.includes(genre))
      total += idf(genre, pool) * BLOCK_PROFILE_WEIGHT.genre
  }
  for (const topic of new Set(profile.topic)) {
    if (tags.topic.includes(topic))
      total += idf(topic, pool) * BLOCK_PROFILE_WEIGHT.topic
  }
  for (const tone of new Set(profile.tone)) {
    if (tags.tone.includes(tone))
      total += idf(tone, pool) * BLOCK_PROFILE_WEIGHT.tone
  }
  for (const mood of new Set(profile.mood)) {
    if (tags.mood.includes(mood))
      total += idf(mood, pool) * BLOCK_PROFILE_WEIGHT.mood
  }
  if (tags.density === profile.density)
    total += idf(profile.density, pool) * BLOCK_PROFILE_WEIGHT.density

  // 与已定主题的适配：气质、视觉特征重合越多越像一路，疏密一致
  for (const tone of tags.tone) {
    if (theme.tags.tone.includes(tone))
      total += idf(tone, pool) * BLOCK_THEME_WEIGHT.tone
  }
  for (const look of tags.looks) {
    if (theme.tags.looks.includes(look))
      total += idf(look, pool) * BLOCK_THEME_WEIGHT.looks
  }
  if (tags.density === theme.tags.density)
    total += idf(tags.density, pool) * BLOCK_THEME_WEIGHT.density

  // 颜色：与主题色的关系，冷暖、鲜明度优先跟画像，画像没说就跟主题
  total += RELATION_BONUS[colorRelation(block.color, theme.color)]
  if (warmthOf(block.color) === (profile.warmth ?? warmthOf(theme.color)))
    total += BLOCK_WARMTH_BONUS
  if (vividnessOf(block.color) === (profile.vividness ?? vividnessOf(theme.color)))
    total += BLOCK_VIVIDNESS_BONUS
  return total
}

/**
 * 在已定主题下为每类板块筛候选：先排除撞色和明暗不一致的，再按画像、主题、颜色打分取前 limit 个。
 * 不用 0 分的板块补位，也不再强行引入别的色相：候选就该和主题同一路数。
 */
export function selectBlocks(
  profile: LayoutProfile,
  theme: ThemeEntry,
  blocks: BlockEntry[],
  limits: Record<string, number> = DEFAULT_BLOCK_LIMITS,
): Record<string, Array<Scored<BlockEntry>>> {
  const result: Record<string, Array<Scored<BlockEntry>>> = {}
  for (const [category, group] of groupByCategory(blocks)) {
    // 逆文档频率只在同一类别、排除之后的池子里算，引用类的「金句」不该被列表类拉低
    const pool = eligible(category, group, theme)
    const scored = pool.map(block => ({
      ...block,
      score: scoreBlock(profile, theme, block, pool),
      hue: hueName(block.color),
    }))
    const limit = limits[category] ?? pool.length
    let complements = 0
    result[category] = rankByScore(scored)
      .filter(item => item.score > 0)
      .filter((item) => {
        if (colorRelation(item.color, theme.color) !== `complement`)
          return true
        complements += 1
        return complements <= MAX_COMPLEMENT_PER_CATEGORY
      })
      .slice(0, limit)
  }
  return result
}
