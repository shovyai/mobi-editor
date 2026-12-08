import { hasRiskyMarkup } from './segment'
import { DEFAULT_PREFIX, placeholderLineIndex, placeholderMentions, placeholderTokens, trimEdges } from './whole-mask'

export type WholeAccept = { ok: true, text: string } | { ok: false }

export interface WholeAcceptOptions {
  /** 是不是第一块：requireTitle 只对第一块生效 */
  first: boolean
  /** 必须补出一级标题（选区从文章开头开始，且范围内没有任何一级标题，包括被遮罩的）：输出第一个非空、非占位符的行必须是一级标题 */
  requireTitle: boolean
  /** 占位符前缀，默认 KEEP；用 maskArticle 返回的 prefix */
  prefix?: string
}

const REJECT: WholeAccept = { ok: false }
const MIN_CHECKED_INPUT = 100
const MIN_OUTPUT_RATIO = 0.3
const MAX_OUTPUT_CHARS = 20000

const FENCE_START = /^ {0,3}(`{3,}|~{3,})/u
const WRAPPER_INFO = /^(?:markdown|md|text)$/iu
const H1_LINE = /^#[ \t]+\S/u
const INLINE_CODE = /(`[^`\n]*`)/u

/** 行首的围栏标记和后面的说明文字（语言名等）；不是围栏行返回 null */
function parseFence(line: string) {
  const marker = line.match(FENCE_START)?.[1]
  return marker ? { marker, info: line.slice(line.indexOf(marker) + marker.length) } : null
}

/** 逐行标出哪些行在围栏里（含围栏标记行本身）；到结尾还没闭合的围栏返回它的标记，全部成对返回 null */
function scanFences(lines: string[]) {
  const fenced: boolean[] = []
  let open: string | null = null
  for (const line of lines) {
    const fence = parseFence(line)
    if (open === null) {
      // 反引号围栏的说明文字里不能有反引号（那是行内代码，不是围栏）
      const opens = fence !== null && (fence.marker[0] === `~` || !fence.info.includes(`\``))
      fenced.push(opens)
      if (opens)
        open = fence.marker
    }
    else {
      fenced.push(true)
      if (fence && fence.marker[0] === open[0] && fence.marker.length >= open.length && !fence.info.trim())
        open = null
    }
  }
  return { fenced, unclosed: open }
}

/**
 * 整个输出被一对代码围栏从头包到尾才剥掉：首行是围栏，末行是同种、不短于首行的单独围栏。
 * 首行没有说明文字时，里面不能再有任何围栏行（否则是两个代码块，不是外层包装）；
 * 有说明文字时只认 markdown、md、text，里面的围栏要成对。
 */
function stripOuterFence(text: string) {
  const lines = text.split(`\n`)
  if (lines.length < 2)
    return text
  const open = parseFence(lines[0])
  const close = parseFence(lines[lines.length - 1])
  if (!open || !close || close.info.trim() || close.marker[0] !== open.marker[0] || close.marker.length < open.marker.length)
    return text
  if (open.marker[0] === `\`` && open.info.includes(`\``))
    return text

  const interior = lines.slice(1, -1)
  const info = open.info.trim()
  const wrapper = info === ``
    ? interior.every(line => parseFence(line) === null)
    : WRAPPER_INFO.test(info) && scanFences(interior).unclosed === null
  return wrapper ? interior.join(`\n`) : text
}

/** 首行是 ```markdown / ```md / ```text：基本就是模型想把全文包起来，没包好（剥不掉）的一律不要 */
function startsWithWrapperFence(text: string) {
  const fence = parseFence(text.split(`\n`)[0])
  return fence !== null && WRAPPER_INFO.test(fence.info.trim())
}

/** 占位符必须和输入一一对应：不缺、不重、不多，各自独占一行 */
function placeholdersIntact(input: string, lines: string[], prefix: string) {
  const output = lines.join(`\n`)
  const expected = new Set(input.match(placeholderTokens(prefix)) ?? [])
  const found = output.match(placeholderTokens(prefix)) ?? []
  if (found.length !== expected.size || new Set(found).size !== expected.size || found.some(token => !expected.has(token)))
    return false
  // 括号缺了、中间多个空格、小写之类被改坏的写法，不会被上面的完整匹配数到
  if ((output.match(placeholderMentions(prefix)) ?? []).length !== found.length)
    return false
  return lines.filter(line => placeholderLineIndex(line, prefix) !== null).length === found.length
}

/** 占位符行以外、行内代码和围栏代码以外：单个 $ 换成全角 ＄，半角 ~ 换成全角 ～（成对的 ~~ 删除线不动） */
function sanitizeLine(line: string) {
  return line
    .split(INLINE_CODE)
    .map((part, index) => index % 2 === 1 ? part : part.replace(/\$/gu, `＄`).replace(/(?<!~)~(?!~)/gu, `～`))
    .join(``)
}

/** 一级标题行的个数（围栏里的 # 注释不算） */
export function countTitleLines(text: string) {
  const lines = text.split(`\n`)
  const { fenced } = scanFences(lines)
  return lines.filter((line, index) => !fenced[index] && H1_LINE.test(line)).length
}

/**
 * 校验一块的整篇重写结果。input、返回的 text 都是遮罩文本（占位符还在）。
 * 返回的 text 已经消毒（见 sanitizeLine），调用方直接用它。
 * 不合格返回 { ok: false }，调用方用 input 代替这一块。
 */
export function acceptWholeChunk(input: string, output: string, options: WholeAcceptOptions): WholeAccept {
  const prefix = options.prefix ?? DEFAULT_PREFIX
  const stripped = trimEdges(stripOuterFence(trimEdges(output.replace(/\r\n?/gu, `\n`))))
  if (!stripped || startsWithWrapperFence(stripped))
    return REJECT

  const lines = stripped.split(`\n`)
  const { fenced, unclosed } = scanFences(lines)
  // 围栏没闭合（常见于被截断）：拒收，免得留下残余围栏把后面的内容变成代码
  if (unclosed !== null)
    return REJECT
  if (!placeholdersIntact(input, lines, prefix))
    return REJECT
  if (lines.some((line, index) => fenced[index] && placeholderMentions(prefix).test(line)))
    return REJECT

  const isPlaceholder = lines.map(line => placeholderLineIndex(line, prefix) !== null)
  const clean = lines.map((line, index) => fenced[index] || isPlaceholder[index] ? line : sanitizeLine(line))
  if (hasRiskyMarkup(clean.filter((_, index) => !isPlaceholder[index]).join(`\n`)))
    return REJECT

  const text = clean.join(`\n`)
  if (input.length >= MIN_CHECKED_INPUT && text.length < input.length * MIN_OUTPUT_RATIO)
    return REJECT
  if (text.length > MAX_OUTPUT_CHARS)
    return REJECT

  const titles = countTitleLines(text)
  const inputTitles = countTitleLines(input)
  if (options.requireTitle && options.first) {
    const head = lines.findIndex((line, index) => line.trim() && !isPlaceholder[index])
    if (head < 0 || fenced[head] || !H1_LINE.test(lines[head]) || titles > Math.max(1, inputTitles))
      return REJECT
  }
  else if (titles > inputTitles) {
    return REJECT
  }

  return { ok: true, text }
}
