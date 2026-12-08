import type { ChatMessage } from './client'
import type { LayoutCandidates } from '@/utils/ai/layout-tags/candidates'
import type { TextUnit } from '@/utils/ai/segment'
import { buildCandidateCatalogText, layoutThemes } from '@/utils/ai/layout-catalog'
import { hueName } from '@/utils/ai/layout-tags/color'
import { DENSITIES, GENRES, MOODS, SCHEMES, TONES, TOPICS, VIVIDNESSES, WARMTHS } from '@/utils/ai/layout-tags/vocabulary'

function system(task: string, body: string): ChatMessage {
  return { role: `system`, content: `任务代号：${task}\n${body}` }
}

const UNIT_LABEL = { heading: `标题`, paragraph: `段落`, list: `列表`, quote: `引用`, protected: `受保护` } as const

/** 发给模型的单元列表：受保护的不给内容，列表按条编号，方便模型把每条填进 item1、item2… */
export function describeUnits(units: TextUnit[]): string {
  return units.map((unit) => {
    if (unit.kind === `protected`)
      return `[${unit.index}] ${UNIT_LABEL.protected}`
    if (unit.kind === `list`)
      return `[${unit.index}] ${UNIT_LABEL.list}：${(unit.items ?? []).map((item, index) => `${index + 1}) ${item}`).join(` `)}`
    return `[${unit.index}] ${UNIT_LABEL[unit.kind]}：${unit.text.replace(/\n/gu, ` / `)}`
  }).join(`\n`)
}

/** 画像请求给模型看的概要总字数上限；文章再长也只看个大概，风格判断用不着全文 */
export const PROFILE_SUMMARY_LIMIT = 4000
/** 每个段落、列表、引用只给开头这么多字 */
const PROFILE_UNIT_CHARS = 120

/** 文章概要：标题完整给，其余单元给开头一段，受保护的不给内容；超出总量就截断并说明 */
function summarizeUnits(units: TextUnit[]): string {
  const lines = units.map((unit) => {
    if (unit.kind === `protected`)
      return `[${unit.index}] ${UNIT_LABEL.protected}`
    const text = (unit.kind === `list` ? (unit.items ?? []).join(` / `) : unit.text).replace(/\n/gu, ` / `)
    const shown = unit.kind === `heading` || text.length <= PROFILE_UNIT_CHARS ? text : `${text.slice(0, PROFILE_UNIT_CHARS)}…`
    return `[${unit.index}] ${UNIT_LABEL[unit.kind]}：${shown}`
  })
  const prefix = `文章概要：\n`
  // 给「省略」说明留出位置，保证整条用户消息不超过上限
  const reserve = 40
  const budget = PROFILE_SUMMARY_LIMIT - prefix.length - reserve
  const kept: string[] = []
  let used = 0
  for (const line of lines) {
    const cost = line.length + (kept.length > 0 ? 1 : 0)
    if (used + cost > budget)
      break
    kept.push(line)
    used += cost
  }
  const omitted = lines.length - kept.length
  const note = omitted > 0 ? `\n（后面还有 ${omitted} 个单元，已省略）` : ``
  return `${prefix}${kept.join(`\n`)}${note}`
}

export function buildProfileMessages(units: TextUnit[]): ChatMessage[] {
  return [
    system(`layout-profile`, [
      `你是公众号文章的风格分析师。你只判断这篇文章的类型、话题、气质、情绪、信息密度和色彩倾向，不做别的。`,
      `输入是文章概要，格式 [序号] 类型：文字（段落只给开头）。`,
      ``,
      `文章类型词表（选 1 到 2 个）：${GENRES.join(`、`)}`,
      `话题词表（选 0 到 2 个，文章不属于这些行业或题材就不选）：${TOPICS.join(`、`)}`,
      `气质词表（选 1 到 3 个）：${TONES.join(`、`)}`,
      `情绪词表（选 0 到 2 个，读完文章读者的状态）：${MOODS.join(`、`)}`,
      `信息密度词表（选 1 个）：${DENSITIES.join(`、`)}`,
      `冷暖词表（选 1 个，文章没有明显色彩倾向就不填）：${WARMTHS.join(`、`)}`,
      `鲜明度词表（选 1 个，没有明显倾向就不填）：${VIVIDNESSES.join(`、`)}`,
      `明暗偏好词表（选 1 个）：${SCHEMES.join(`、`)}。除非文章明确要求暗黑、夜间、极客风，否则不填。`,
      ``,
      `输出：只输出一个 JSON 对象，不要任何解释，不要代码围栏。格式：`,
      `{"genre":["文章类型"],"topic":["话题"],"tone":["气质"],"mood":["情绪"],"density":"信息密度","warmth":"冷暖","vividness":"鲜明度","scheme":"明暗偏好"}`,
      `所有词必须逐字来自上面的词表，不要自造词；不填的项写空数组或空字符串。`,
    ].join(`\n`)),
    { role: `user`, content: summarizeUnits(units) },
  ]
}

function describeProfile(profile: LayoutCandidates[`profile`]): string {
  const parts = [`类型 ${profile.genre.join(`、`)}`]
  if (profile.topic.length > 0)
    parts.push(`话题 ${profile.topic.join(`、`)}`)
  parts.push(`气质 ${profile.tone.join(`、`) || `未识别`}`)
  if (profile.mood.length > 0)
    parts.push(`情绪 ${profile.mood.join(`、`)}`)
  parts.push(`密度 ${profile.density}`)
  return `文章画像：${parts.join(`；`)}`
}

/** 主题已由代码选定，这里只告诉模型主题长什么样（名称、色相、气质），板块要与它协调 */
function describeTheme(candidates: LayoutCandidates): string {
  const entry = candidates.theme.entry
  const label = layoutThemes().find(theme => theme.id === candidates.themeId)?.label ?? candidates.themeId
  const tone = entry.tags.tone.join(`、`)
  return `本次主题已定：${label}（色相 ${hueName(entry.color)}；气质 ${tone}${entry.tags.dark ? `；深色底` : ``}）。你只负责决定哪些单元套用哪些板块，不选主题。`
}

export function buildLayoutMessages(units: TextUnit[], candidates: LayoutCandidates): ChatMessage[] {
  return [
    system(`layout`, [
      `你是公众号文章的版式设计师。你只做版式选择：决定哪些单元套用哪个板块。不改写、不增加、不删除任何文字。`,
      `输入是文章切出的「单元」列表，格式 [序号] 类型：文字。类型有 标题、段落、列表、引用、受保护（受保护的单元不能使用）。`,
      ``,
      describeProfile(candidates.profile),
      describeTheme(candidates),
      ``,
      `候选板块目录（每行：id｜名称｜色相名｜版面作用｜视觉特征｜描述）：`,
      buildCandidateCatalogText(candidates),
      ``,
      `输出：只输出一个 JSON 对象，不要任何解释，不要代码围栏。格式：`,
      `{"blocks":[{"unit":序号,"preset":"板块 id","fields":{"字段名":"文字"}},{"after":序号,"preset":"分隔线板块 id"}]}`,
      ``,
      `规则：`,
      `1. 板块只能用上面候选目录里的 id，不在目录里的一律不要用。`,
      `2. fields 里的文字必须逐字抄自该单元的原文，不能改写、不能补字；一个单元的文字要尽量全部分配到字段里，不要丢字。列表单元的每一条依次填进 item1、item2……`,
      `3. 标题类板块只用于标题单元，列表类板块只用于列表单元，引用类和卡片类板块只用于段落或引用单元，一个单元最多用一个板块。`,
      `4. 分隔线用 after 指明插在哪个单元后面，不带 fields。`,
      `5. 配色：板块的色相名要和主题的色相名同色系、邻近或中性；互补色的板块全篇最多用 2 处；不要用与主题撞色的板块。引用类、卡片类板块的底色要和主题明暗一致：深色底主题配深色底的引用或卡片，浅色主题不要配深色底的引用或卡片；标题、列表、分隔线不受此限。`,
      `6. 标题类板块、分隔线全篇各最多用 2 种，同一种可以重复使用，保持前后一致；引用类、卡片类的同一个板块全篇只用一次。`,
      `7. 节奏：只挑真正值得突出的单元，全篇 3 到 8 处，疏密有致，宁缺毋滥；不要连续堆叠卡片。`,
    ].join(`\n`)),
    { role: `user`, content: `文章单元：\n${describeUnits(units)}` },
  ]
}
