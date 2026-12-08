import type { ChatMessage } from './client'

export type RewriteIntensity = `light` | `medium` | `heavy`
export type RewriteLength = `keep` | `shrink` | `expand`

export interface RewritePreset {
  id: string
  name: string
  prompt: string
  builtin: boolean
  /** 只纠错：提示词里不带力度和篇幅 */
  proofreadOnly?: boolean
}

export const BUILTIN_PRESETS: RewritePreset[] = [
  { id: `blunt`, name: `直言不讳`, builtin: true, prompt: `去掉客套、铺垫和含糊的措辞（如「可能」「某种程度上」「或许」），观点先行，多用短句，直接下判断。` },
  { id: `plain`, name: `通俗易懂`, builtin: true, prompt: `换掉术语和长句，像讲给外行朋友听。必要的术语保留，只用原文已有的信息去解释它。` },
  { id: `rigorous`, name: `专业严谨`, builtin: true, prompt: `用词准确，逻辑衔接清楚，不用口语和夸张的说法，结论表述克制。` },
  { id: `casual`, name: `轻松口语`, builtin: true, prompt: `像聊天一样写，可以用第一人称和设问，语气自然，不油腻，不堆网络流行语。` },
  { id: `concise`, name: `精炼干货`, builtin: true, prompt: `删掉冗余，把说同一件事的句子合并，每句话都要有信息量。` },
  { id: `proofread`, name: `只纠错`, builtin: true, proofreadOnly: true, prompt: `只改错别字、语病和标点误用，不改说法和风格；没有错误的段落原样返回。` },
]

export const INTENSITY_OPTIONS: Array<{ id: RewriteIntensity, label: string }> = [
  { id: `light`, label: `轻改` },
  { id: `medium`, label: `适中` },
  { id: `heavy`, label: `大改` },
]

export const LENGTH_OPTIONS: Array<{ id: RewriteLength, label: string }> = [
  { id: `keep`, label: `保持` },
  { id: `shrink`, label: `精简` },
  { id: `expand`, label: `扩写` },
]

const INTENSITY_TEXT: Record<RewriteIntensity, string> = {
  light: `力度：轻改。只改错误和明显不通顺的地方，句子结构基本不动。`,
  medium: `力度：适中。可以调整语序、换词、拆句、合句，原意不变。`,
  heavy: `力度：大改。可以按风格要求重写句子和段落内部的结构，保留每段的要点和事实。`,
}

const LENGTH_TEXT: Record<RewriteLength, string> = {
  keep: `篇幅：保持，每段字数上下浮动约一成。`,
  shrink: `篇幅：精简到原来的约 2/3，先删重复和铺垫。`,
  expand: `篇幅：扩写到原来的约 1.5 倍，只展开原文已有的意思，不编造事实、数据和案例。`,
}

const NOT_TIMID = `用户明确要求改写。不要为了保险只改一两个字；某段确实已经很好，可以原样返回。`
export const AI_TABOOS = `不用「值得注意的是」「总而言之」「赋能」「此外」这类 AI 腔连接词；不堆砌排比和破折号。`
export const TABOOS = `不增加原文没有的事实和数据；${AI_TABOOS}`
const FORMAT = [
  `输入是一个 JSON 数组，每个元素是文章里的一个单元（标题、段落、列表或引用），保留了 Markdown 标记。`,
  `标题行首 # 的个数不能变；列表和引用每一行的行首标记（"- "、"1. "、"> "）和行数不能变；**加粗**、*斜体*、~~删除线~~ 和行内代码的标记保留。`,
  `只输出一个 JSON 数组，元素是改写后的字符串，个数和顺序必须与输入完全一致。不要输出任何解释，不要使用代码围栏。`,
].join(`\n`)

export interface RewriteRequest {
  preset: RewritePreset
  intensity: RewriteIntensity
  length: RewriteLength
  extra: string
  /** 文章大标题，给模型当上下文 */
  title: string
  units: string[]
}

export function buildRewriteMessages(request: RewriteRequest): ChatMessage[] {
  const { preset } = request
  const lines = [`任务代号：rewrite`, `你是中文公众号文章的编辑，负责改写用户给出的文章片段。`]
  if (!preset.proofreadOnly && request.intensity !== `light`)
    lines.push(NOT_TIMID)
  lines.push(`风格要求（${preset.name}）：${preset.prompt.trim()}`)
  if (!preset.proofreadOnly)
    lines.push(INTENSITY_TEXT[request.intensity], LENGTH_TEXT[request.length])
  lines.push(TABOOS, FORMAT)
  const extra = request.extra.trim()
  if (extra)
    lines.push(`本次补充要求：${extra}`)
  const title = request.title.trim() || `（无）`
  return [
    { role: `system`, content: lines.join(`\n`) },
    { role: `user`, content: [`文章标题：${title}`, `输入（JSON 数组）：`, JSON.stringify(request.units)].join(`\n`) },
  ]
}

export function resolvePreset(id: string, custom: RewritePreset[]): RewritePreset {
  return [...BUILTIN_PRESETS, ...custom].find(item => item.id === id) ?? BUILTIN_PRESETS[0]
}
