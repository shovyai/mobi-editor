import type { ChatMessage } from './client'
import type { RewriteIntensity, RewriteLength, RewritePreset } from './rewrite-presets'
import { countTitleLines } from '@/utils/ai/whole-accept'
import { DEFAULT_PREFIX, placeholderOf } from '@/utils/ai/whole-mask'
import { AI_TABOOS } from './rewrite-presets'

const ROLE = `你是资深中文公众号编辑兼写手。任务是把用户给的文章重写成更好的一篇，不是润色：读者拿它和原文对照，应该一眼看出结构和表达都变了。只调换句子顺序、同义词替换、给原句加几个修饰语，都等于没改，不允许。原文里平淡、重复、啰嗦、逻辑跳跃的地方必须重写，不能原样保留。`

const PRIORITY = `风格要求只管语气和措辞。凡是涉及能否增加内容、篇幅长短的，以「篇幅」「细节」为准；与「力度」冲突时，篇幅优先。`

const INTENSITY_TEXT: Record<RewriteIntensity, string> = {
  light: `力度：轻改。保持原有的段落顺序和整体结构，逐句润色：理顺不通的句子，删掉赘语，补必要的过渡。大部分句子都应有改动。`,
  medium: `力度：适中。重写句子和段落内部的表达，调整段落顺序，拆分或合并段落，补过渡。长文用二级标题（## ）分小节，没有就补上。几乎每个段落都应有实质改动。`,
  heavy: `力度：大改。先想清楚这篇文章要对谁说什么，再重新组织：重排顺序，拆分、合并、新增段落，补一个让人想读下去的开头和一个收束全文的结尾，长文用二级标题（## ）分成若干小节。句子一律重写，不沿用原文句式。`,
}

/** 精简时不能再叫模型新增段落、补开头结尾，否则和篇幅要求打架 */
const HEAVY_WHEN_SHRINKING = `力度：大改。先想清楚这篇文章要对谁说什么，再重新组织：重排顺序，拆分、合并段落，开头要让人想读下去，结尾要收束全文，长文用二级标题（## ）分成若干小节。句子一律重写，不沿用原文句式。`

const LENGTH_TEXT: Record<RewriteLength, string> = {
  keep: `篇幅：与原文相当，可略长（约 1 到 1.3 倍），不要为了篇幅注水。`,
  shrink: `篇幅：精简到原来的约 2/3，只删重复和铺垫，不补例子，也不加段落。篇幅要求高于「力度」和「细节」里关于新增内容的说法。`,
  expand: `篇幅：扩写到原来的约 1.5 到 2 倍。`,
}

const DETAIL_ON = `细节：可以补充场景、例子、类比、对比和背景解释，让内容更具体。虚构的场景写成设想或举例（「比如」「假设」），不要写成作者亲身经历。不要编造可核查的数据、机构名称、人名、引文和出处，没把握的地方用概括性说法。不改变作者的观点、立场和结论。`
const DETAIL_OFF = `细节：不增加原文没有的事实、数据和例子。要充实，靠把隐含的逻辑讲明白、补过渡和小结、用更具体的表达、重新组织结构。`

const TITLE_REQUIRED = `标题：文章必须以一个一级标题（以 "# " 开头）开头。原文没有标题，请根据内容拟一个。`
const TITLE_KEEP = `标题：保留或优化原有的一级标题，不要再加新的。`
const TITLE_NONE = `标题：不要输出一级标题（这只是文章的一部分）。`

function placeholderRule(prefix: string) {
  return `占位符：文中形如 ${placeholderOf(1, prefix)} 的行是代码块、图片、表格等不能改动的内容。每个占位符必须原样保留，各出现且只出现一次，单独成行，可以随内容调整位置，不要改写、拆分或删除。图、代码、表格要放在它所属的段落附近。`
}

const FORMAT = [
  `输出改写后的完整 Markdown 正文，不要输出 JSON，不要解释，不要用代码围栏包住全文。不要在开头加「以下是……」之类的说明。`,
  `只用标准 Markdown（# 标题、段落、- 列表、> 引用、**加粗**），不要用链接、图片、HTML、表格、代码块；也不要出现反斜杠、==、++ 和 HTML 标签这类特殊符号。金额写成「5 美元」，数值范围写成「5 到 10」。`,
].join(`\n`)

const POSITION_HINT = {
  opening: `这是文章的开头部分，后面还有内容。写好开头，不要收尾，不要总结全文。`,
  middle: `这是文章的中间部分：不要写开场白，不要总结收尾，可以用二级标题分节。`,
  ending: `这是文章的结尾部分，自然收束，不要重复前文。`,
}

export interface WholeRequest {
  preset: RewritePreset
  intensity: RewriteIntensity
  length: RewriteLength
  /** 允许补充细节、例子 */
  allowDetail: boolean
  extra: string
  /** 文章大标题，给模型当上下文 */
  title: string
  /** 这一块的遮罩文本 */
  chunk: string
  /** 是不是第一块 */
  first: boolean
  /** 是不是最后一块 */
  last: boolean
  /** 必须补出一级标题：选区从文章开头开始，且范围内没有任何一级标题（包括被遮罩的） */
  requireTitle: boolean
  /** 占位符前缀，默认 KEEP；用 maskArticle 返回的 prefix，提示词里的示例才和真实占位符一致 */
  prefix?: string
}

function titleRule(request: WholeRequest) {
  if (request.requireTitle)
    return TITLE_REQUIRED
  return countTitleLines(request.chunk) > 0 ? TITLE_KEEP : TITLE_NONE
}

function positionHint(request: WholeRequest) {
  if (request.first && request.last)
    return null
  if (request.first)
    return POSITION_HINT.opening
  return request.last ? POSITION_HINT.ending : POSITION_HINT.middle
}

export function buildWholeMessages(request: WholeRequest): ChatMessage[] {
  const { preset } = request
  const intensity = request.intensity === `heavy` && request.length === `shrink` ? HEAVY_WHEN_SHRINKING : INTENSITY_TEXT[request.intensity]
  const lines = [
    `任务代号：rewrite-whole`,
    ROLE,
    `风格要求（${preset.name}）：${preset.prompt.trim()}`,
    PRIORITY,
    intensity,
    LENGTH_TEXT[request.length],
    request.allowDetail ? DETAIL_ON : DETAIL_OFF,
    titleRule(request),
  ]
  // 没有受保护内容的块不提占位符，免得模型凭空造出来
  const prefix = request.prefix ?? DEFAULT_PREFIX
  if (request.chunk.includes(`[[${prefix}-`))
    lines.push(placeholderRule(prefix))
  lines.push(AI_TABOOS, FORMAT)
  const extra = request.extra.trim()
  if (extra)
    lines.push(`本次补充要求：${extra}`)

  const title = request.title.trim() || `（无）`
  // 位置提示放在头部，正文后面不附话，免得被模型抄进输出
  const hint = positionHint(request)
  const user = [`文章标题：${title}`, ...(hint ? [hint] : []), `待改写的正文：`, request.chunk]
  return [
    { role: `system`, content: lines.join(`\n`) },
    { role: `user`, content: user.join(`\n`) },
  ]
}
