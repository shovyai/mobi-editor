// 离线评测和以后的本地推荐共用这里的抽取与问题定义。
// 送出的文本只有标题和最多 6 段普通正文。代码块正文、图片、链接 URL、HTML、文件路径都不进文本。
// charsBucket 按清洗后的全量可读字数分桶，不受 6 段和 6000 字发送上限影响。
// 同分排序用目录顺序。目录顺序被测试锁定为 themeOptions 的原顺序。
import catalogJson from '../../../../packages/shared/src/configs/theme-recommendation.json' with { type: 'json' }

export interface ThemeRecommendationCatalogEntry {
  id: string
  label: string
  criteria: string
}

export const themeRecommendationCatalog: readonly ThemeRecommendationCatalogEntry[] = catalogJson.map(entry => ({
  id: entry.id,
  label: entry.label,
  criteria: entry.criteria,
}))

export const CHARS_BUCKETS = [`empty`, `fragment`, `short`, `standard`, `long`, `extended`] as const

export type CharsBucket = typeof CHARS_BUCKETS[number]

export interface ThemeRecommendationStructure {
  charsBucket: CharsBucket
  headingCount: number
  imageCount: number
  codeBlockCount: number
  listCount: number
}

export interface ThemeRecommendationInput {
  title: string
  paragraphs: string[]
  structure: ThemeRecommendationStructure
}

export interface RankedThemeProbability {
  id: string
  probability: number
}

export const TYPESAFE_SYSTEMONE_ENDPOINT = `https://api.typesafe.ai/v1/systemone`
export const TYPESAFE_THEME_MODEL = `jev-1.13.0`
export const DEFAULT_THEME_EVAL_OUTPUT = `/tmp/mobi-typesafe-theme-eval.json`
export const THEME_EVAL_DOCS_REVIEWED_ON = `2026-09-22`

export const THEME_CHOICE_INSTRUCTIONS = `Choose the existing visual theme that best fits the article's subject, genre, tone, and structure. Judge semantic fit only. Do not infer CSS details from theme ids. Every listed option is available.`
export const GENRE_CHOICE_INSTRUCTIONS = `Classify the article into the single closest editorial genre.`
export const FORMALITY_SCORE_INSTRUCTIONS = `Rate the article's editorial formality.`
export const SIGNAL_NOUL_INSTRUCTIONS = `Does the article contain enough topic, genre, and tone information to make a meaningful preference among the available visual themes?`

export const GENRE_CRITERIA = {
  technical_tutorial: `Technical tutorial, software guide, engineering explanation, or step-by-step technical instruction`,
  opinion_column: `Opinion, commentary, argument, interview, or editorial column`,
  brand_story: `Brand story, product narrative, company profile, or commercial storytelling`,
  culture_essay: `Culture, history, literature, philosophy, biography, or traditional arts`,
  research_report: `Research, evidence-heavy analysis, methodology, market report, or formal findings`,
  event_promotion: `Event, campaign, launch, promotion, recruitment, or strong call to action`,
  list_education: `Checklist, beginner education, parenting, light science, or practical tips`,
  sports_ranking: `Sports, competition, rankings, scores, or performance recap`,
  emotional_lifestyle: `Relationships, beauty, wellness, personal life, or emotional narrative`,
  other: `None of the listed genres is a meaningful fit`,
} as const

export const FORMALITY_CRITERIA = [
  `Conversational or personal writing with an informal voice.`,
  `Standard edited public-account article with a clear but accessible voice.`,
  `Formal report, research, policy, legal, or highly professional writing.`,
] as const

export const SIGNAL_CRITERIA = {
  true: `The article has a recognizable subject and editorial tone.`,
  false: `The text is too short, generic, fragmentary, or ambiguous to support a meaningful visual-theme preference.`,
} as const

export const THEME_EVAL_QUESTION_IDS = [`theme`, `genre`, `formality`, `has_enough_signal`] as const

const TEXT_CHAR_BUDGET = 6000
const MAX_PARAGRAPHS = 6
const MAX_QUOTE_DEPTH = 6

interface Draft {
  title: string
  hasTitle: boolean
  paragraphs: string[]
  headingTexts: string[]
  listTexts: string[]
  headingCount: number
  imageCount: number
  codeBlockCount: number
  listCount: number
}

interface FenceMark {
  char: string
  length: number
}

export function unicodeLength(text: string): number {
  return Array.from(text).length
}

export function charsBucketFor(count: number): CharsBucket {
  if (count <= 0)
    return `empty`
  if (count <= 40)
    return `fragment`
  if (count <= 280)
    return `short`
  if (count <= 1200)
    return `standard`
  if (count <= 6000)
    return `long`
  return `extended`
}

export function themeRecommendationCatalogError(): string | null {
  if (themeRecommendationCatalog.length !== 24)
    return `catalog must contain 24 themes`
  const ids = new Set<string>()
  for (const entry of themeRecommendationCatalog) {
    if (!entry.id || !entry.label || !entry.criteria)
      return `catalog entry is incomplete`
    if (ids.has(entry.id))
      return `catalog has a duplicate id`
    ids.add(entry.id)
  }
  return null
}

export function extractRecommendationInput(markdown: string): ThemeRecommendationInput {
  const draft = createDraft()
  scan(markdown ?? ``, draft, 0)
  const readable = unicodeLength(draft.headingTexts.join(``) + draft.paragraphs.join(``) + draft.listTexts.join(``))
  let budget = TEXT_CHAR_BUDGET
  const title = clipUnicode(draft.title, budget)
  budget -= unicodeLength(title)
  const paragraphs: string[] = []
  for (const paragraph of draft.paragraphs.slice(0, MAX_PARAGRAPHS)) {
    if (budget <= 0)
      break
    const clipped = clipUnicode(paragraph, budget)
    if (!clipped)
      continue
    paragraphs.push(clipped)
    budget -= unicodeLength(clipped)
  }
  return {
    title,
    paragraphs,
    structure: {
      charsBucket: charsBucketFor(readable),
      headingCount: draft.headingCount,
      imageCount: draft.imageCount,
      codeBlockCount: draft.codeBlockCount,
      listCount: draft.listCount,
    },
  }
}

export function sortThemeProbabilities(probabilities: Readonly<Record<string, number>>): RankedThemeProbability[] {
  const ranked = themeRecommendationCatalog.map((entry, index) => ({
    id: entry.id,
    probability: finiteOrZero(probabilities?.[entry.id]),
    index,
  }))
  ranked.sort((left, right) => {
    if (left.probability !== right.probability)
      return right.probability - left.probability
    return left.index - right.index
  })
  return ranked.map(({ id, probability }) => ({ id, probability }))
}

export interface ThemeRecommendationRequest {
  state: {
    title: string
    paragraphs: string[]
    structure: ThemeRecommendationStructure
    themeCriteria: Record<string, string>
  }
  model: typeof TYPESAFE_THEME_MODEL
  questions: {
    theme: { type: `choice`, instructions: string, criteria: Record<string, string> }
    genre: { type: `choice`, instructions: string, criteria: Record<string, string> }
    formality: { type: `score`, instructions: string, criteria: string[] }
    has_enough_signal: {
      type: `noul`
      instructions: string
      criteria: { true: string, false: string }
    }
  }
}

export function themeCriteriaRecord(): Record<string, string> {
  return Object.fromEntries(themeRecommendationCatalog.map(entry => [entry.id, entry.criteria]))
}

export function buildThemeRecommendationRequest(input: ThemeRecommendationInput): ThemeRecommendationRequest {
  const themeCriteria = themeCriteriaRecord()
  return {
    state: {
      title: input.title,
      paragraphs: [...input.paragraphs],
      structure: { ...input.structure },
      themeCriteria,
    },
    model: TYPESAFE_THEME_MODEL,
    questions: {
      theme: {
        type: `choice`,
        instructions: THEME_CHOICE_INSTRUCTIONS,
        criteria: { ...themeCriteria },
      },
      genre: {
        type: `choice`,
        instructions: GENRE_CHOICE_INSTRUCTIONS,
        criteria: { ...GENRE_CRITERIA },
      },
      formality: {
        type: `score`,
        instructions: FORMALITY_SCORE_INSTRUCTIONS,
        criteria: [...FORMALITY_CRITERIA],
      },
      has_enough_signal: {
        type: `noul`,
        instructions: SIGNAL_NOUL_INSTRUCTIONS,
        criteria: { ...SIGNAL_CRITERIA },
      },
    },
  }
}

export interface ThemeRecommendationRequestShape {
  endpoint: string
  model: string
  stateKeys: string[]
  titleChars: number
  paragraphCount: number
  paragraphChars: number[]
  totalTextChars: number
  structure: ThemeRecommendationStructure
  themeCriteriaCount: number
  questions: Array<{ id: string, type: string, criteriaCount: number }>
}

export function describeThemeRecommendationRequest(markdown: string): ThemeRecommendationRequestShape {
  const input = extractRecommendationInput(markdown)
  const request = buildThemeRecommendationRequest(input)
  return {
    endpoint: TYPESAFE_SYSTEMONE_ENDPOINT,
    model: request.model,
    stateKeys: Object.keys(request.state),
    titleChars: unicodeLength(input.title),
    paragraphCount: input.paragraphs.length,
    paragraphChars: input.paragraphs.map(paragraph => unicodeLength(paragraph)),
    totalTextChars: unicodeLength(input.title) + input.paragraphs.reduce((sum, paragraph) => sum + unicodeLength(paragraph), 0),
    structure: input.structure,
    themeCriteriaCount: Object.keys(request.state.themeCriteria).length,
    questions: THEME_EVAL_QUESTION_IDS.map(id => ({
      id,
      type: request.questions[id].type,
      criteriaCount: Array.isArray(request.questions[id].criteria)
        ? request.questions[id].criteria.length
        : Object.keys(request.questions[id].criteria).length,
    })),
  }
}

export function scrubEvalText(text: string, secret?: string): string {
  let out = text
  if (secret)
    out = out.split(secret).join(`[redacted]`)
  out = out.replace(/Authorization\s*:\s*Bearer\s+\S+/gi, `[redacted]`)
  out = out.replace(/Bearer\s+\S+/gi, `[redacted]`)
  out = out.replace(/Authorization/gi, `[redacted]`)
  return out
}

export interface ParsedSystemOne {
  model: string
  themeChoice: string
  themeProbabilities: Record<string, number>
  themeConfidence: number
  genre: string
  formality: number
  hasEnoughSignal: number
  inputTokens: number
  outputTokens: number
}

export function parseSystemOneResponse(body: unknown): { value: ParsedSystemOne } | { error: string } {
  if (!isRecord(body))
    return { error: `response is not an object` }
  if (typeof body.model !== `string` || body.model.length === 0)
    return { error: `missing model` }
  if (!isRecord(body.answers))
    return { error: `missing answers` }
  const theme = body.answers.theme
  const themeProbabilities = isRecord(theme) ? numberMap(theme.probabilities) : null
  if (!isRecord(theme) || theme.type !== `choice` || typeof theme.choice !== `string` || !isFiniteNumber(theme.confidence) || !themeProbabilities)
    return { error: `theme answer missing choice, probabilities, or confidence` }
  const genre = body.answers.genre
  if (!isRecord(genre) || genre.type !== `choice` || typeof genre.choice !== `string`)
    return { error: `genre answer missing choice` }
  const formality = body.answers.formality
  if (!isRecord(formality) || formality.type !== `score` || !isFiniteNumber(formality.score))
    return { error: `formality answer missing score` }
  const signal = body.answers.has_enough_signal
  if (!isRecord(signal) || signal.type !== `noul` || !isFiniteNumber(signal.noul))
    return { error: `has_enough_signal answer missing noul` }
  if (!isRecord(body.usage) || !isFiniteNumber(body.usage.input_tokens) || !isFiniteNumber(body.usage.output_tokens))
    return { error: `usage missing input_tokens or output_tokens` }
  return {
    value: {
      model: body.model,
      themeChoice: theme.choice,
      themeProbabilities,
      themeConfidence: theme.confidence,
      genre: genre.choice,
      formality: formality.score,
      hasEnoughSignal: signal.noul,
      inputTokens: body.usage.input_tokens,
      outputTokens: body.usage.output_tokens,
    },
  }
}

export function systemOneShapeError(body: unknown): string | null {
  const parsed = parseSystemOneResponse(body)
  return `error` in parsed ? parsed.error : null
}

export function responseKeySummary(body: unknown): string {
  if (!isRecord(body))
    return `not-object`
  const answers = isRecord(body.answers) ? Object.keys(body.answers).join(`,`) : `missing`
  const theme = isRecord(body.answers) && isRecord(body.answers.theme) ? Object.keys(body.answers.theme).join(`,`) : `missing`
  const usage = isRecord(body.usage) ? Object.keys(body.usage).join(`,`) : `missing`
  return `top=${Object.keys(body).join(`,`)} answers=${answers} theme=${theme} usage=${usage}`
}

export interface ThemeEvalCaseResult {
  id: string
  repeat: number
  attempts: number
  model: string | null
  top3: RankedThemeProbability[]
  confidence: number | null
  hasEnoughSignal: number | null
  genre: string | null
  formality: number | null
  inputTokens: number | null
  outputTokens: number | null
  latencyMs: number | null
  top3Hit: boolean | null
  acceptableTop3: string[]
  error: string | null
}

export function readThemeEvalCase(input: {
  id: string
  repeat: number
  attempts: number
  acceptableTop3: readonly string[]
  latencyMs: number | null
  body?: unknown
  error?: string | null
  secret?: string
}): ThemeEvalCaseResult {
  const result: ThemeEvalCaseResult = {
    id: input.id,
    repeat: input.repeat,
    attempts: input.attempts,
    model: null,
    top3: [],
    confidence: null,
    hasEnoughSignal: null,
    genre: null,
    formality: null,
    inputTokens: null,
    outputTokens: null,
    latencyMs: input.latencyMs,
    top3Hit: null,
    acceptableTop3: [...input.acceptableTop3],
    error: input.error ? scrubEvalText(input.error, input.secret) : null,
  }
  if (result.error)
    return result
  const parsed = parseSystemOneResponse(input.body)
  if (`error` in parsed)
    return { ...result, error: parsed.error }
  const top3 = sortThemeProbabilities(parsed.value.themeProbabilities).slice(0, 3)
  return {
    ...result,
    model: scrubEvalText(parsed.value.model, input.secret),
    top3,
    confidence: parsed.value.themeConfidence,
    hasEnoughSignal: parsed.value.hasEnoughSignal,
    genre: parsed.value.genre,
    formality: parsed.value.formality,
    inputTokens: parsed.value.inputTokens,
    outputTokens: parsed.value.outputTokens,
    top3Hit: top3.some(item => input.acceptableTop3.includes(item.id)),
  }
}

export interface ThemeEvalSummary {
  overallTop3Hit: { hits: number, of: number }
  clearTop3Hit: { hits: number, of: number }
  ambiguousHasEnoughSignal: { mean: number | null, of: number }
  byGenre: Array<{ genre: string, hits: number, of: number }>
  latencyMs: { mean: number | null, median: number | null, of: number }
  totalInputTokens: number
  errors: number
  models: string[]
}

export function isAmbiguousThemeCase(id: string): boolean {
  return id.startsWith(`ambiguous-`)
}

export function summarizeThemeEval(cases: readonly ThemeEvalCaseResult[]): ThemeEvalSummary {
  const decided = cases.filter(item => item.error == null && item.top3Hit != null)
  const clear = decided.filter(item => !isAmbiguousThemeCase(item.id))
  const ambiguous = cases.filter(item => isAmbiguousThemeCase(item.id) && isFiniteNumber(item.hasEnoughSignal))
  const latencies = cases.map(item => item.latencyMs).filter(isFiniteNumber)
  const genreHits = new Map<string, { hits: number, of: number }>()
  for (const item of decided) {
    const key = item.genre ?? `missing`
    const bucket = genreHits.get(key) ?? { hits: 0, of: 0 }
    bucket.of += 1
    if (item.top3Hit)
      bucket.hits += 1
    genreHits.set(key, bucket)
  }
  return {
    overallTop3Hit: {
      hits: decided.filter(item => item.top3Hit).length,
      of: decided.length,
    },
    clearTop3Hit: {
      hits: clear.filter(item => item.top3Hit).length,
      of: clear.length,
    },
    ambiguousHasEnoughSignal: {
      mean: mean(ambiguous.map(item => item.hasEnoughSignal).filter(isFiniteNumber)),
      of: ambiguous.length,
    },
    byGenre: [...genreHits.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([genre, bucket]) => ({ genre, hits: bucket.hits, of: bucket.of })),
    latencyMs: {
      mean: mean(latencies),
      median: median(latencies),
      of: latencies.length,
    },
    totalInputTokens: cases.reduce((sum, item) => sum + (isFiniteNumber(item.inputTokens) ? item.inputTokens : 0), 0),
    errors: cases.filter(item => item.error).length,
    models: [...new Set(decided.map(item => item.model).filter((model): model is string => !!model))].sort(),
  }
}

export interface ThemeEvalReport {
  evaluatedAt: string
  endpoint: string
  requestedModel: string
  docsReviewedOn: string
  repeat: number
  stopped: string | null
  summary: ThemeEvalSummary
  cases: ThemeEvalCaseResult[]
}

export function buildThemeEvalReport(input: {
  evaluatedAt: string
  repeat: number
  stopped?: string | null
  cases: readonly ThemeEvalCaseResult[]
  secret?: string
}): ThemeEvalReport {
  const stopped = input.stopped ? scrubEvalText(input.stopped, input.secret) : null
  return {
    evaluatedAt: input.evaluatedAt,
    endpoint: TYPESAFE_SYSTEMONE_ENDPOINT,
    requestedModel: TYPESAFE_THEME_MODEL,
    docsReviewedOn: THEME_EVAL_DOCS_REVIEWED_ON,
    repeat: input.repeat,
    stopped,
    summary: summarizeThemeEval(input.cases),
    cases: input.cases.map(item => ({
      ...item,
      top3: item.top3.map(theme => ({ ...theme })),
      acceptableTop3: [...item.acceptableTop3],
      error: item.error ? scrubEvalText(item.error, input.secret) : null,
      model: item.model ? scrubEvalText(item.model, input.secret) : null,
    })),
  }
}

export interface ThemeEvalArgs {
  dryRun: boolean
  caseId: string | null
  repeat: number
  outPath: string
}

export function parseThemeEvalArgs(argv: readonly string[]): ThemeEvalArgs {
  const args: ThemeEvalArgs = {
    dryRun: false,
    caseId: null,
    repeat: 1,
    outPath: DEFAULT_THEME_EVAL_OUTPUT,
  }
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === `--dry-run`) {
      args.dryRun = true
      continue
    }
    if (token === `--case`) {
      const value = argv[++index]
      if (!value || value.startsWith(`--`))
        throw new Error(`--case 需要 case-id`)
      args.caseId = value
      continue
    }
    if (token === `--repeat`) {
      const value = argv[++index]
      if (!value || !/^[1-3]$/.test(value))
        throw new Error(`--repeat 需要 1 到 3 的整数`)
      args.repeat = Number(value)
      continue
    }
    if (token === `--out`) {
      const value = argv[++index]
      if (!value || value.startsWith(`--`))
        throw new Error(`--out 需要路径`)
      args.outPath = value
      continue
    }
    throw new Error(`未知参数 ${token}`)
  }
  return args
}

export function isPathInsideRoot(absPath: string, absRoot: string): boolean {
  if (absPath === absRoot)
    return true
  const prefix = absRoot.endsWith(`/`) ? absRoot : `${absRoot}/`
  return absPath.startsWith(prefix)
}

export function mean(values: readonly number[]): number | null {
  if (values.length === 0)
    return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0)
    return null
  const sorted = [...values].sort((left, right) => left - right)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1)
    return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

function createDraft(): Draft {
  return {
    title: ``,
    hasTitle: false,
    paragraphs: [],
    headingTexts: [],
    listTexts: [],
    headingCount: 0,
    imageCount: 0,
    codeBlockCount: 0,
    listCount: 0,
  }
}

function scan(markdown: string, draft: Draft, depth: number) {
  const normalized = normalizeNewlines(markdown)
  const source = depth === 0 ? stripFrontMatter(normalized) : normalized
  if (depth >= MAX_QUOTE_DEPTH) {
    const text = cleanInline(source)
    if (text)
      draft.paragraphs.push(text)
    return
  }
  const lines = source.split(`\n`)
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (isBlank(line)) {
      index++
      continue
    }
    const fence = readFence(line)
    if (fence) {
      draft.codeBlockCount += 1
      index = consumeFence(lines, index, fence)
      continue
    }
    if (isBlockquote(line)) {
      const quote = consumeQuote(lines, index)
      scan(quote.text, draft, depth + 1)
      index = quote.next
      continue
    }
    if (isAtxHeading(line)) {
      recordHeading(draft, line)
      index++
      continue
    }
    if (isListItem(line)) {
      index = consumeList(lines, index, draft)
      continue
    }
    if (isThematicBreak(line) || isRefDef(line)) {
      index++
      continue
    }
    if (isTableRow(line)) {
      draft.imageCount += countImages(line)
      index++
      continue
    }
    if (isHtmlStart(line)) {
      const html = consumeHtml(lines, index)
      draft.imageCount += countImages(html.raw)
      const text = cleanInline(html.raw)
      if (text)
        draft.paragraphs.push(text)
      index = html.next
      continue
    }
    const paragraph = collectParagraph(lines, index)
    draft.imageCount += countImages(paragraph.raw)
    const text = cleanInline(paragraph.raw)
    if (text)
      draft.paragraphs.push(text)
    index = paragraph.next
  }
}

function recordHeading(draft: Draft, line: string) {
  draft.headingCount += 1
  draft.imageCount += countImages(line)
  const text = cleanInline(line.replace(/^\s{0,3}#{1,6}\s*/, ``))
  if (!draft.hasTitle) {
    draft.title = text
    draft.hasTitle = true
  }
  if (text)
    draft.headingTexts.push(text)
}

function consumeFence(lines: string[], start: number, open: FenceMark): number {
  for (let index = start + 1; index < lines.length; index++) {
    if (isFenceClose(lines[index], open))
      return index + 1
  }
  return lines.length
}

function consumeQuote(lines: string[], start: number): { text: string, next: number } {
  const buf: string[] = []
  let index = start
  while (index < lines.length) {
    if (isBlockquote(lines[index])) {
      buf.push(lines[index].replace(/^\s{0,3}>\s?/, ``))
      index++
      continue
    }
    if (isBlank(lines[index]) && index + 1 < lines.length && isBlockquote(lines[index + 1])) {
      buf.push(``)
      index++
      continue
    }
    break
  }
  return { text: buf.join(`\n`), next: index }
}

function consumeList(lines: string[], start: number, draft: Draft): number {
  let index = start
  while (index < lines.length && isListItem(lines[index])) {
    const parts = [lines[index].replace(/^\s*(?:[-+*]|\d{1,9}[.)])\s+/, ``)]
    index++
    while (index < lines.length && !isBlank(lines[index]) && !isListItem(lines[index]) && !isBlockStart(lines[index]) && /^\s+\S/.test(lines[index])) {
      parts.push(lines[index].trim())
      index++
    }
    const raw = parts.join(`\n`)
    draft.listCount += 1
    draft.imageCount += countImages(raw)
    const text = cleanInline(raw)
    if (text)
      draft.listTexts.push(text)
  }
  return index
}

function consumeHtml(lines: string[], start: number): { raw: string, next: number } {
  const first = lines[start]
  const buf = [first]
  let index = start + 1
  const scriptOpen = /<script\b/i.test(first) && !/<\/script>/i.test(first)
  const styleOpen = /<style\b/i.test(first) && !/<\/style>/i.test(first)
  const end = scriptOpen ? /<\/script>/i : styleOpen ? /<\/style>/i : null
  if (!end)
    return { raw: first, next: index }
  while (index < lines.length) {
    buf.push(lines[index])
    const closed = end.test(lines[index])
    index++
    if (closed)
      break
  }
  return { raw: buf.join(`\n`), next: index }
}

function collectParagraph(lines: string[], start: number): { raw: string, next: number } {
  const buf = [lines[start]]
  let index = start + 1
  while (index < lines.length && !isBlank(lines[index]) && !isBlockStart(lines[index])) {
    buf.push(lines[index])
    index++
  }
  return { raw: buf.join(`\n`), next: index }
}

function cleanInline(text: string): string {
  const stripped = stripUnsafe(decodeEntities(stripUnsafe(text)))
  return stripped.replace(/\s+/g, ` `).trim()
}

function stripUnsafe(text: string): string {
  let out = text
  out = out.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ``)
  out = out.replace(/<!--[\s\S]*?-->/g, ``)
  out = out.replace(/!\[[^\]]*\]\([^)\n]*\)/g, ``)
  out = out.replace(/!\[[^\]]*\]\[[^\]]*\]/g, ``)
  out = out.replace(/<img\b[^>]*>/gi, ``)
  out = out.replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, `$1`)
  out = out.replace(/\[([^\]]*)\]\[[^\]]*\]/g, `$1`)
  out = out.replace(/<https?:\/\/[^>\s]+>/gi, ``)
  out = stripBareUrls(out)
  out = out.replace(/file:\/\/\S+/gi, ``)
  out = out.replace(/\/(?:Users|home|tmp|private|var|Volumes)\/[^\s，。；、）)]+|[A-Za-z]:\\[^\s，。；、）)]+/g, ``)
  out = out.replace(/<[^>]+>/g, ``)
  out = out.replace(/`([^`\n]*)`/g, `$1`)
  out = out.replace(/\*\*([^*]+)\*\*/g, `$1`)
  out = out.replace(/__([^_]+)__/g, `$1`)
  return out
}

function stripBareUrls(text: string): string {
  return text.replace(/https?:\/\/\S+/gi, (url) => {
    const end = [...url].findIndex(char => !isUrlChar(char))
    return end === -1 ? `` : [...url].slice(end).join(``)
  })
}

function isUrlChar(char: string): boolean {
  return /[\w.~:/?#@[\]!$&'*+,;=%-]/.test(char)
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ` `)
    .replace(/&amp;/g, `&`)
    .replace(/&lt;/g, `<`)
    .replace(/&gt;/g, `>`)
    .replace(/&quot;/g, `"`)
    .replace(/&#39;/g, `'`)
}

function countImages(raw: string): number {
  const markdown = raw.match(/!\[[^\]]*\]\([^)\n]*\)|!\[[^\]]*\]\[[^\]]*\]/g)
  const html = raw.match(/<img\b[^>]*>/gi)
  return (markdown?.length ?? 0) + (html?.length ?? 0)
}

function clipUnicode(text: string, budget: number): string {
  if (budget <= 0)
    return ``
  const chars = Array.from(text)
  if (chars.length <= budget)
    return text
  return chars.slice(0, budget).join(``)
}

function finiteOrZero(value: unknown): number {
  return isFiniteNumber(value) ? value : 0
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === `number` && Number.isFinite(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === `object` && !Array.isArray(value)
}

function numberMap(value: unknown): Record<string, number> | null {
  if (!isRecord(value))
    return null
  const out: Record<string, number> = {}
  for (const [key, item] of Object.entries(value)) {
    if (!isFiniteNumber(item))
      return null
    out[key] = item
  }
  return out
}

function normalizeNewlines(text: string): string {
  return text.replace(/^\uFEFF/, ``).replace(/\r\n?/g, `\n`)
}

function stripFrontMatter(text: string): string {
  const match = /^---\n[\s\S]*?\n---(?:\n|$)/.exec(text)
  return match ? text.slice(match[0].length) : text
}

function isBlank(line: string): boolean {
  return /^\s*$/.test(line)
}

const BACKTICK = String.fromCharCode(96)

function readFence(line: string): FenceMark | null {
  const match = /^ {0,3}([`~]{3,})([^`~]*)$/.exec(line)
  if (!match || !allSameChar(match[1]))
    return null
  if (match[1][0] === BACKTICK && match[2].includes(BACKTICK))
    return null
  return { char: match[1][0], length: match[1].length }
}

function allSameChar(value: string): boolean {
  return [...value].every(char => char === value[0])
}

function isFenceClose(line: string, open: FenceMark): boolean {
  const match = /^ {0,3}([`~]+)\s*$/.exec(line)
  if (!match)
    return false
  return match[1].length >= open.length && [...match[1]].every(char => char === open.char)
}

function isBlockquote(line: string): boolean {
  return /^\s{0,3}>/.test(line)
}

function isAtxHeading(line: string): boolean {
  return /^\s{0,3}#{1,6}(?:\s|$)/.test(line)
}

function isListItem(line: string): boolean {
  return /^\s{0,3}(?:[-+*]|\d{1,9}[.)])\s+\S/.test(line)
}

function isThematicBreak(line: string): boolean {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)
}

function isRefDef(line: string): boolean {
  return /^\s{0,3}\[[^\]\n]+\]:\s+\S/.test(line)
}

function isTableRow(line: string): boolean {
  return /^\s{0,3}\|/.test(line)
}

function isHtmlStart(line: string): boolean {
  return /^\s{0,3}<\/?[a-z!]/i.test(line)
}

function isBlockStart(line: string): boolean {
  return readFence(line) !== null
    || isBlockquote(line)
    || isAtxHeading(line)
    || isListItem(line)
    || isThematicBreak(line)
    || isRefDef(line)
    || isTableRow(line)
    || isHtmlStart(line)
}
