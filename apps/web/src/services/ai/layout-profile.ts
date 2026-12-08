import type { RequestOptions } from './client'
import type { AiConfig } from './config-store'
import type { Density, LayoutProfile } from '@/utils/ai/layout-tags/vocabulary'
import type { TextUnit } from '@/utils/ai/segment'
import { isDensity, isGenre, isMood, isScheme, isTone, isTopic, isVividness, isWarmth } from '@/utils/ai/layout-tags/vocabulary'
import { AiRequestError, chatCompletion } from './client'
import { extractJson } from './json'
import { buildProfileMessages } from './prompts'

const MAX_GENRES = 2
const MAX_TOPICS = 2
const MAX_TONES = 3
const MAX_MOODS = 2
// 段落平均字数的分档：模型没给出有效密度时用它兜底
const COMPACT_BELOW = 60
const AIRY_ABOVE = 140

function pick<T extends string>(value: unknown, valid: (item: unknown) => item is T, max: number): T[] {
  // 模型常把只有一个词的数组写成字符串，当成单元素数组
  const list = typeof value === `string` ? [value] : value
  if (!Array.isArray(list))
    return []
  const result: T[] = []
  for (const item of list) {
    if (valid(item) && !result.includes(item))
      result.push(item)
    if (result.length >= max)
      break
  }
  return result
}

// 模型常漏填密度，按正文实际的段落长度推，比随机默认值可靠
function inferDensity(units: TextUnit[]): Density {
  const paragraphs = units.filter(unit => unit.kind === `paragraph`)
  if (paragraphs.length === 0)
    return `适中`
  const average = paragraphs.reduce((sum, unit) => sum + unit.text.length, 0) / paragraphs.length
  if (average < COMPACT_BELOW)
    return `紧凑`
  if (average > AIRY_ABOVE)
    return `疏朗`
  return `适中`
}

/** 解析第一次请求的回复；词表外的词丢弃，没有任何有效的文章类型就返回 null，不用默认值糊弄 */
export function parseProfile(raw: string, units: TextUnit[]): LayoutProfile | null {
  const root = extractJson(raw)
  if (!root || typeof root !== `object` || Array.isArray(root))
    return null
  const data = root as Record<string, unknown>
  const genre = pick(data.genre, isGenre, MAX_GENRES)
  if (genre.length === 0)
    return null
  const profile: LayoutProfile = {
    genre,
    topic: pick(data.topic, isTopic, MAX_TOPICS),
    tone: pick(data.tone, isTone, MAX_TONES),
    mood: pick(data.mood, isMood, MAX_MOODS),
    density: isDensity(data.density) ? data.density : inferDensity(units),
  }
  // 冷暖、鲜明度、明暗偏好缺省表示文章没有明确倾向，词表外的值同样当作没说
  if (isWarmth(data.warmth))
    profile.warmth = data.warmth
  if (isVividness(data.vividness))
    profile.vividness = data.vividness
  if (isScheme(data.scheme))
    profile.scheme = data.scheme
  return profile
}

export async function requestProfile(config: AiConfig, units: TextUnit[], options: RequestOptions = {}): Promise<LayoutProfile> {
  const raw = await chatCompletion({ config, messages: buildProfileMessages(units), signal: options.signal, fetchImpl: options.fetchImpl })
  const profile = parseProfile(raw, units)
  if (!profile)
    throw new AiRequestError(`bad-output`)
  return profile
}
