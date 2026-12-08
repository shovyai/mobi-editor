// 候选：先由代码按画像定主题，再在已定主题下筛各类板块。
// 模型只在这些板块里搭配，校验时也据此核对「是否在候选范围内」。
import type { BlockEntry, Scored, ThemeEntry } from './select'
import type { LayoutProfile } from './vocabulary'
import { blockEntries, themeEntries } from './index'
import { selectBlocks, selectTheme } from './select'

export interface ThemeCandidate {
  entry: ThemeEntry
  // 面向用户的选择理由，如「匹配：教程指南、科技感、紧凑」
  reason: string
  score: number
}

export interface LayoutCandidates {
  profile: LayoutProfile
  theme: ThemeCandidate
  themeId: string
  blocks: Record<string, Array<Scored<BlockEntry>>>
  presetIds: Set<string>
}

// 理由里最多列几个命中的标签，再多读不下去
const REASON_TAGS = 5

export interface CandidateSource {
  themes: ThemeEntry[]
  blocks: BlockEntry[]
}

/** source 默认是真实标签数据；单元测试可以传内联夹具 */
export function buildCandidates(
  profile: LayoutProfile,
  source: CandidateSource = { themes: themeEntries(), blocks: blockEntries() },
): LayoutCandidates {
  const choice = selectTheme(profile, source.themes)
  const blocks = selectBlocks(profile, choice.theme, source.blocks)
  const reason = choice.matched.length > 0 ? `匹配：${choice.matched.slice(0, REASON_TAGS).join(`、`)}` : `默认主题`
  return {
    profile,
    theme: { entry: choice.theme, reason, score: choice.score },
    themeId: choice.theme.id,
    blocks,
    presetIds: new Set(Object.values(blocks).flat().map(block => block.id)),
  }
}
