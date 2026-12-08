import type { TelemetryProps } from '@/utils/telemetry'
import type { ThemeRecommendationInput, ThemeRecommendationStructure } from '@/utils/theme-recommendation'
import { themeOptions } from '@mobi/shared/configs'
import { isThemeRecommendationEndpoint } from '@/config/theme-recommendation'
import {
  extractRecommendationInput,
  themeRecommendationCatalog,
  TYPESAFE_THEME_MODEL,
} from '@/utils/theme-recommendation'

export const THEME_RECOMMEND_TIMEOUT_MS = 8000
export const THEME_RECOMMEND_CONFIRM_TEXT = `会发送标题、最多前六段正文和文章结构，用来给现有主题排序。不会发送图片、代码块正文、文件路径、号配置，也不会写入墨笔遥测。`
export const THEME_RECOMMEND_LOADING = `正在判断适合这篇的主题…`
export const THEME_RECOMMEND_STALE = `稿子已变化，请重新推荐`
export const THEME_RECOMMEND_ERROR = `这次没判断出来。可以再试。编辑、换主题和复制不受影响。`

const THEME_IDS = new Set(themeRecommendationCatalog.map(entry => entry.id))
const THEME_LABELS = new Map(themeOptions.map(option => [option.value, option.label]))

const GENRE_LABELS: Record<string, string> = {
  technical_tutorial: `技术教程`,
  opinion_column: `观点专栏`,
  brand_story: `品牌故事`,
  culture_essay: `文化随笔`,
  research_report: `研究报告`,
  event_promotion: `活动宣传`,
  list_education: `清单科普`,
  sports_ranking: `赛事榜单`,
  emotional_lifestyle: `生活情感`,
  other: `其他`,
}

export interface ThemeRecommendationThemeScore {
  id: string
  probability: number
}

export interface ThemeRecommendationResult {
  model: string
  themes: ThemeRecommendationThemeScore[]
  confidence: number
  genre: string
  formality: number
  hasEnoughSignal: number
  usage: {
    input_tokens: number
    output_tokens: number
  }
}

export type ThemeRecommendationFailure = 'stale' | 'timeout' | 'abort' | 'http' | 'invalid' | 'network'

export type ThemeRecommendationCall
  = | { ok: true, result: ThemeRecommendationResult }
    | { ok: false, reason: ThemeRecommendationFailure, status?: number }

export interface ThemeRecommendationView {
  phase: 'idle' | 'loading' | 'ready' | 'error' | 'stale'
  statusText: string
  diagnostic: string
  showRecommendedSub: boolean
  themeIds: string[]
  explanations: Record<string, string>
}

/** 稿子变了就对不上。签名不是正文，也不留在结果里。 */
export function recommendationContentSignature(markdown: string): string {
  let hash = 2166136261
  const text = markdown ?? ``
  let length = 0
  for (const char of text) {
    length += 1
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  return `${length}:${(hash >>> 0).toString(16)}`
}

export function genreLabel(genre: string): string {
  return GENRE_LABELS[genre] ?? `其他`
}

export function formalityLabel(score: number): string {
  const level = Math.round(score)
  if (level <= 0)
    return `口语`
  if (level === 1)
    return `平实`
  return `正式`
}

/** 解释只拼现成标签和主题名，不接收模型写的句子。 */
export function formatRecommendationReason(genre: string, formality: number, themeLabel: string): string {
  return `${genreLabel(genre)} · ${formalityLabel(formality)} → ${themeLabel}`
}

export function formatRecommendationDiagnostic(
  result: Pick<ThemeRecommendationResult, 'confidence' | 'hasEnoughSignal' | 'formality'>,
  isDev = import.meta.env.DEV,
): string {
  if (!isDev)
    return `按文章类型排序 · 仅供参考`
  return `按文章类型排序 · 仅供参考 · confidence ${result.confidence.toFixed(2)} · signal ${result.hasEnoughSignal.toFixed(2)} · formality ${result.formality.toFixed(2)}`
}

function structureCountBucket(count: number): string {
  if (count <= 0)
    return `0`
  if (count === 1)
    return `1`
  if (count <= 3)
    return `2-3`
  if (count <= 7)
    return `4-7`
  return `8+`
}

function paragraphCountBucket(count: number): string {
  if (count <= 0)
    return `0`
  if (count === 1)
    return `1`
  if (count <= 3)
    return `2-3`
  return `4-6`
}

/** 分桶只给遥测。低信号和分散的 confidence 都不拿来隐藏结果。 */
export function themeRecommendRequestProps(input: ThemeRecommendationInput): TelemetryProps {
  const structure: ThemeRecommendationStructure = input.structure
  return {
    chars: structure.charsBucket,
    paragraphs: paragraphCountBucket(input.paragraphs.length),
    headings: structureCountBucket(structure.headingCount),
    images: structureCountBucket(structure.imageCount),
    codeBlocks: structureCountBucket(structure.codeBlockCount),
    lists: structureCountBucket(structure.listCount),
  }
}

export function themeRecommendResultProps(result: ThemeRecommendationResult): TelemetryProps {
  return {
    model: result.model,
    confidence: metricBucket(result.confidence),
    hasSignal: metricBucket(result.hasEnoughSignal),
    top1: result.themes[0]?.id ?? ``,
  }
}

export function themeRecommendApplyProps(theme: string, rank: number): TelemetryProps {
  return { theme, rank }
}

function metricBucket(value: number): string {
  if (!Number.isFinite(value) || value < 0.25)
    return `0-0.24`
  if (value < 0.5)
    return `0.25-0.49`
  if (value < 0.75)
    return `0.50-0.74`
  return `0.75-1`
}

function recommendUrl(endpoint: string): string {
  return `${endpoint.replace(/\/+$/u, ``)}/recommend/themes`
}

function isUnitInterval(value: unknown): value is number {
  return typeof value === `number` && Number.isFinite(value) && value >= 0 && value <= 1
}

export function validateThemeRecommendationResult(body: unknown): ThemeRecommendationResult | null {
  if (!body || typeof body !== `object` || Array.isArray(body))
    return null
  const record = body as Record<string, unknown>
  if (record.model !== TYPESAFE_THEME_MODEL)
    return null
  if (!Array.isArray(record.themes) || record.themes.length !== 3)
    return null
  const themes: ThemeRecommendationThemeScore[] = []
  const seen = new Set<string>()
  for (const item of record.themes) {
    if (!item || typeof item !== `object` || Array.isArray(item))
      return null
    const theme = item as Record<string, unknown>
    if (typeof theme.id !== `string` || !THEME_IDS.has(theme.id) || seen.has(theme.id) || !isUnitInterval(theme.probability))
      return null
    seen.add(theme.id)
    themes.push({ id: theme.id, probability: theme.probability })
  }
  if (typeof record.genre !== `string` || record.genre.length > 64 || /[\r\n]/u.test(record.genre))
    return null
  if (!isUnitInterval(record.confidence) || !isUnitInterval(record.hasEnoughSignal))
    return null
  if (typeof record.formality !== `number` || !Number.isFinite(record.formality))
    return null
  const usage = record.usage
  if (!usage || typeof usage !== `object` || Array.isArray(usage))
    return null
  const tokens = usage as Record<string, unknown>
  if (typeof tokens.input_tokens !== `number` || !Number.isFinite(tokens.input_tokens) || tokens.input_tokens < 0)
    return null
  if (typeof tokens.output_tokens !== `number` || !Number.isFinite(tokens.output_tokens) || tokens.output_tokens < 0)
    return null
  return {
    model: TYPESAFE_THEME_MODEL,
    themes,
    confidence: record.confidence,
    genre: record.genre,
    formality: record.formality,
    hasEnoughSignal: record.hasEnoughSignal,
    usage: {
      input_tokens: tokens.input_tokens,
      output_tokens: tokens.output_tokens,
    },
  }
}

function postedInput(input: ThemeRecommendationInput) {
  return {
    title: input.title,
    paragraphs: [...input.paragraphs],
    structure: { ...input.structure },
  }
}

export async function requestThemeRecommendation(options: {
  markdown: string
  endpoint: string
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  timeoutMs?: number
  readSignature?: () => string
}): Promise<ThemeRecommendationCall> {
  if (!isThemeRecommendationEndpoint(options.endpoint))
    return { ok: false, reason: `invalid` }

  const signature = recommendationContentSignature(options.markdown)
  const input = extractRecommendationInput(options.markdown)
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs ?? THEME_RECOMMEND_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener(`abort`, onAbort, { once: true })
  if (options.signal?.aborted)
    controller.abort()
  if (controller.signal.aborted) {
    clearTimeout(timer)
    options.signal?.removeEventListener(`abort`, onAbort)
    return { ok: false, reason: timedOut ? `timeout` : `abort` }
  }

  try {
    const response = await (options.fetchImpl ?? fetch)(recommendUrl(options.endpoint), {
      method: `POST`,
      headers: { 'content-type': `application/json` },
      body: JSON.stringify(postedInput(input)),
      signal: controller.signal,
    })
    if (timedOut)
      return { ok: false, reason: `timeout` }
    if (controller.signal.aborted)
      return { ok: false, reason: `abort` }
    if (options.readSignature && options.readSignature() !== signature) {
      await response.body?.cancel().catch(() => {})
      return { ok: false, reason: `stale` }
    }
    if (!response.ok)
      return { ok: false, reason: `http`, status: response.status }
    const parsed = validateThemeRecommendationResult(await response.json())
    if (!parsed)
      return { ok: false, reason: `invalid` }
    if (options.readSignature && options.readSignature() !== signature)
      return { ok: false, reason: `stale` }
    return { ok: true, result: parsed }
  }
  catch {
    if (timedOut)
      return { ok: false, reason: `timeout` }
    if (controller.signal.aborted)
      return { ok: false, reason: `abort` }
    return { ok: false, reason: `network` }
  }
  finally {
    clearTimeout(timer)
    options.signal?.removeEventListener(`abort`, onAbort)
  }
}

function emptyView(): ThemeRecommendationView {
  return {
    phase: `idle`,
    statusText: ``,
    diagnostic: ``,
    showRecommendedSub: false,
    themeIds: [],
    explanations: {},
  }
}

function explanationsFor(result: ThemeRecommendationResult): Record<string, string> {
  const explanations: Record<string, string> = {}
  for (const theme of result.themes) {
    explanations[theme.id] = formatRecommendationReason(
      result.genre,
      result.formality,
      THEME_LABELS.get(theme.id as typeof themeOptions[number][`value`]) ?? theme.id,
    )
  }
  return explanations
}

export function recommendationScopeAction(
  previous: {
    postId: string
    profileId: string
    signature: string
    phase: ThemeRecommendationView['phase']
  },
  next: {
    postId: string
    profileId: string
    signature: string
  },
): 'keep' | 'clear-post' | 'clear-profile' | 'content' {
  if (next.postId !== previous.postId)
    return `clear-post`
  if (next.profileId !== previous.profileId)
    return `clear-profile`
  if (next.signature !== previous.signature && previous.phase === `ready`)
    return `content`
  return `keep`
}

function failureCode(reason: ThemeRecommendationFailure, status?: number): string {
  if (reason === `http`)
    return `http ${status ?? 0}`
  return reason
}

export function createThemeRecommendationSession(options: {
  enabled: boolean
  endpoint: string
  readMarkdown: () => string
  confirm?: (message: string) => boolean
  fetchImpl?: typeof fetch
  track?: (event: string, props: TelemetryProps) => void
  trackError?: (kind: string, message?: string) => void
  timeoutMs?: number
}) {
  let generation = 0
  let phase: ThemeRecommendationView[`phase`] = `idle`
  let controller: AbortController | null = null
  let view = emptyView()
  const listeners = new Set<() => void>()

  function emit(next: ThemeRecommendationView) {
    view = next
    phase = next.phase
    for (const listener of listeners)
      listener()
  }

  function snapshot(): ThemeRecommendationView {
    return {
      phase: view.phase,
      statusText: view.statusText,
      diagnostic: view.diagnostic,
      showRecommendedSub: view.showRecommendedSub,
      themeIds: [...view.themeIds],
      explanations: { ...view.explanations },
    }
  }

  function clear() {
    generation += 1
    controller?.abort()
    controller = null
    emit(emptyView())
  }

  async function request() {
    if (!options.enabled || phase === `loading`)
      return
    const confirmed = (options.confirm ?? (() => false))(THEME_RECOMMEND_CONFIRM_TEXT)
    if (!confirmed)
      return

    const token = ++generation
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    const markdown = options.readMarkdown()
    const input = extractRecommendationInput(markdown)
    options.track?.(`theme_recommend_request`, themeRecommendRequestProps(input))
    emit({
      phase: `loading`,
      statusText: THEME_RECOMMEND_LOADING,
      diagnostic: ``,
      showRecommendedSub: false,
      themeIds: [],
      explanations: {},
    })

    const outcome = await requestThemeRecommendation({
      markdown,
      endpoint: options.endpoint,
      signal,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      readSignature: () => recommendationContentSignature(options.readMarkdown()),
    })
    if (token !== generation)
      return
    if (!outcome.ok) {
      if (outcome.reason === `abort`)
        return
      if (outcome.reason === `stale`) {
        emit({
          phase: `stale`,
          statusText: THEME_RECOMMEND_STALE,
          diagnostic: ``,
          showRecommendedSub: false,
          themeIds: [],
          explanations: {},
        })
        return
      }
      options.trackError?.(`theme_recommend`, failureCode(outcome.reason, outcome.status))
      emit({
        phase: `error`,
        statusText: outcome.status === 429 ? `今天的 AI 推荐额度已用完或请求过于频繁，请稍后再试。编辑和复制仍可使用。` : outcome.status === 503 ? `AI 推荐暂时不可用，请稍后再试。` : THEME_RECOMMEND_ERROR,
        diagnostic: ``,
        showRecommendedSub: false,
        themeIds: [],
        explanations: {},
      })
      return
    }

    options.track?.(`theme_recommend_result`, themeRecommendResultProps(outcome.result))
    emit({
      phase: `ready`,
      statusText: ``,
      diagnostic: formatRecommendationDiagnostic(outcome.result),
      showRecommendedSub: true,
      themeIds: outcome.result.themes.map(theme => theme.id),
      explanations: explanationsFor(outcome.result),
    })
  }

  return {
    view: snapshot,
    request,
    clear,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
