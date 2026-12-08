import type { EditorState, StateEffect } from '@codemirror/state'
import type { EffectScope } from 'vue'
import type { AiRewriteIntent } from '@/composables/useAiGate'
import type { CustomPreset } from '@/services/ai/config-store'
import type { RewriteOutcome } from '@/services/ai/rewrite'
import type { RewriteIntensity, RewriteLength, RewritePreset } from '@/services/ai/rewrite-presets'
import type { TextEdit } from '@/utils/ai/edits'
import type { AlignRow } from '@/utils/ai/paragraph-align'
import type { HunkRange, RevisionPatch, RevisionScope } from '@/utils/ai/revision-field'
import type { RewriteUnit } from '@/utils/ai/rewrite-units'
import { ChangeSet } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { computed, effectScope, nextTick, ref, shallowRef, toRaw, watch } from 'vue'
import { aiRewriteIntent, ensureAiReady } from '@/composables/useAiGate'
import { useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { AiRequestError } from '@/services/ai/client'
import { loadCustomPresets, PRESET_NAME_MAX, PRESET_PROMPT_MAX, saveCustomPresets } from '@/services/ai/config-store'
import { requestRewrite, REWRITE_TOTAL_LIMIT } from '@/services/ai/rewrite'
import { acceptRewritten } from '@/services/ai/rewrite-parse'
import { BUILTIN_PRESETS, resolvePreset } from '@/services/ai/rewrite-presets'
import { requestWhole } from '@/services/ai/whole-rewrite'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { restoreRowEdit } from '@/utils/ai/compare-edits'
import { insertedRanges } from '@/utils/ai/edits'
import { squash } from '@/utils/ai/layout-plan'
import { alignOutlines } from '@/utils/ai/outline-align'
import { alignParagraphs } from '@/utils/ai/paragraph-align'
import { locatePreviewRanges, previewNeedle } from '@/utils/ai/preview-highlight'
import { describeReviewChange, stepRow } from '@/utils/ai/review-rows'
import {
  aiRevisionTransaction,
  clearRevisionEffect,
  onRevisionChange,
  patchRevisionEffect,
  readRevision,
  removeHunkEffect,
  setHunkActivateHandler,
  setScopeEffect,
  showHunkCard,
} from '@/utils/ai/revision-field'
import { collectRewriteUnits } from '@/utils/ai/rewrite-units'
import { segmentContent } from '@/utils/ai/segment'
import { diffSentences } from '@/utils/ai/sentence-diff'
import { chunkMasked, maskArticle, placeholderTokens, unmaskArticle, WHOLE_CHUNK_CHARS } from '@/utils/ai/whole-mask'
import { firstDraftHeading } from '@/utils/draft-title'
import { playPreviewSettle } from '@/utils/motion'
import { trackEvent } from '@/utils/telemetry'
import { aiReviewProps, aiRewriteProps } from '@/utils/telemetry-events'
import { toast } from '@/utils/toast'

export interface RewriteSettings {
  presetId: string
  intensity: RewriteIntensity
  length: RewriteLength
  extra: string
  /** 整篇重写（whole）还是逐段优化（segment）；缺省按逐段处理 */
  mode: 'whole' | 'segment'
  /** 整篇重写时允许补充细节、例子 */
  allowDetail: boolean
}

interface HunkInfo {
  segmentId: number
  original: string
  revised: string
}

interface Session {
  postId: string
  /** 段 id → 这一段最初的原文 */
  segments: Map<number, string>
  hunks: Map<number, HunkInfo>
  /** 整篇重写的段：段 id → AI 写入的完整新文本，全部撤销时用来整段精确还原 */
  wholeRevised: Map<number, string>
  /** 这个会话是整篇重写还是逐段优化：继续、换一版沿用它，不看设置 */
  mode: 'whole' | 'segment'
  /** 对照栏里「保留」过的行，键见 acceptKey：段、改后文字（trim 后）、同一段里这段文字第几次出现。位置变了也认得，重复的文字不会互相串 */
  accepted: Set<string>
}

/** 对照栏的一行：段落对齐的结果，加上它属于哪个整篇段、段在文档里的起点（行的范围加上它就是文档里的绝对位置） */
export type CompareRow = AlignRow & {
  id: string
  segmentId: number
  segmentFrom: number
  accepted: boolean
}

interface RewritePlan {
  units: RewriteUnit[]
  /** 每个单元的最初原文：继续改时取段里记下的，其余就是现在的文字 */
  originals: string[]
  /** 单元对应的已有段，没有为 null */
  segmentIds: Array<number | null>
  /** 单元压着的所有旧段（匹配不上、多重重叠也记）：单元被改写时这些旧段都要作废 */
  overlapped: number[][]
  scope: RevisionScope | null
  /** 整篇重写：units 只有那一个整篇单元 */
  whole?: boolean
  /** 整篇重写：遮罩再还原之后的原文（空白行等会被规整）。AI 的结果与它相同也算没有变化 */
  wholeBaseline?: string
}

// 模块级状态：面板、修订栏、编辑器卡片共用同一个会话
const settings = ref<RewriteSettings>({ presetId: BUILTIN_PRESETS[0].id, intensity: `heavy`, length: `keep`, extra: ``, mode: `whole`, allowDetail: true })
const customPresets = ref<CustomPreset[]>(loadCustomPresets())
const presets = computed<RewritePreset[]>(() => [...BUILTIN_PRESETS, ...customPresets.value.map(item => ({ ...item, builtin: false }))])
const busy = ref(false)
const progress = ref({ done: 0, total: 0 })
const errorText = ref(``)
const notice = ref(``)
const session = shallowRef<Session | null>(null)
/** 编辑器里还在的处（按位置排序），由修订记录的变化驱动 */
const liveHunks = shallowRef<HunkRange[]>([])
/** 当前会话实际用的改写方式；没有会话时为 null */
const sessionMode = computed(() => session.value?.mode ?? null)
/** 对照栏是否展开；会话结束归 false */
const compareOpen = ref(false)
/** 编辑器里刚点中的改动处所在的对照行，界面据此滚动并突出；会话结束归 null */
const activeRowId = ref<string | null>(null)
/** 对照区头部和对照栏共用：「只看改动」开关（默认开）、选中的行、请求对照栏滚到的行；会话结束复位 */
const onlyChanged = ref(true)
const selectedRowId = ref<string | null>(null)
const scrollRowId = ref<string | null>(null)
/** 「保留」不一定改变 liveHunks（行里可能已经没有处），靠它让对照行重算 */
const rowsVersion = ref(0)
let controller: AbortController | null = null
/** 进行中的请求、或当前会话所在的编辑器视图；换了别的视图，这些都作废 */
let boundView: EditorView | null = null
let watching: { editorStore: ReturnType<typeof useEditorStore>, postStore: ReturnType<typeof usePostStore>, scope: EffectScope } | null = null
let lastId = 0
let subscribed = false
/** 对照栏上一次算出的行：还原前拿它核对文档，用户在界面刷新前改过的话能发现 */
let shownRows: CompareRow[] = []

/** 改写写入正文后，预览像「定稿」一样轻轻落一下，让用户看清是哪些地方变了（只对看得见的预览播） */
function settlePreview() {
  for (const root of document.querySelectorAll<HTMLElement>(`.plain-preview, #output`)) {
    if (root.getClientRects().length > 0)
      playPreviewSettle(root)
  }
}

function newId() {
  lastId += 1
  return lastId
}

/** 行的还原（restoreRow）正在分几步派发事务：期间修订记录是半成品，不能据此判断会话是否结束 */
let restoring = false
/** 对齐结果的缓存：每次文档变化都会重算对照行，没变的段不必重新对齐。键是段 id，值带着它对应的两段文字 */
const alignCache = new Map<number, { original: string, revised: string, rows: AlignRow[] }>()

function endSession() {
  session.value = null
  liveHunks.value = []
  compareOpen.value = false
  activeRowId.value = null
  onlyChanged.value = true
  selectedRowId.value = null
  scrollRowId.value = null
  shownRows = []
  alignCache.clear()
}

/** 按（段、最初原文、段当前文字）缓存 alignParagraphs 的结果；返回的行不可修改 */
function alignCached(segmentId: number, original: string, revised: string): readonly AlignRow[] {
  const hit = alignCache.get(segmentId)
  if (hit && hit.original === original && hit.revised === revised)
    return hit.rows
  const rows = alignParagraphs(original, revised)
  alignCache.set(segmentId, { original, revised, rows })
  return rows
}

function acceptKey(segmentId: number, text: string, nth: number) {
  return `${segmentId}|${nth}|${text}`
}

/** 这一行的「保留」键：同一段里相同的改后文字按出现的先后区分，重复的文字不会同时变成已保留 */
function acceptKeyOf(rows: CompareRow[], row: CompareRow) {
  const text = row.revised.trim()
  let nth = 0
  for (const item of rows) {
    if (item === row)
      break
    if (item.segmentId === row.segmentId && item.revised.trim() === text)
      nth += 1
  }
  return acceptKey(row.segmentId, text, nth)
}

function buildRows(state: EditorState | null, current: Session | null): CompareRow[] {
  if (!state || !current || current.mode !== `whole`)
    return []
  const rows: CompareRow[] = []
  // 段按文档顺序；已经不在编辑器里的段跳过
  for (const segment of readRevision(state).segments) {
    const original = current.segments.get(segment.id)
    if (original === undefined || !current.wholeRevised.has(segment.id))
      continue
    const seen = new Map<string, number>()
    for (const row of alignCached(segment.id, original, state.sliceDoc(segment.from, segment.to))) {
      const text = row.revised.trim()
      const nth = seen.get(text) ?? 0
      if (text)
        seen.set(text, nth + 1)
      rows.push({ ...row, id: `${segment.id}:${row.key}`, segmentId: segment.id, segmentFrom: segment.from, accepted: text !== `` && current.accepted.has(acceptKey(segment.id, text, nth)) })
    }
  }
  return rows
}

/** 多个组件各自调用 useAiRewrite，对照行只算一份 */
const compareRowsRef = computed(() => {
  void liveHunks.value
  void rowsVersion.value
  shownRows = buildRows(boundView?.state ?? null, session.value)
  return shownRows
})

/** 手机审阅卡的一处：整篇会话是一行，逐段会话是一处（id 是 hunk:<处号>） */
export interface ReviewItem {
  id: string
  kind: `changed` | `added` | `removed`
  original: string
  revised: string
  /** 一句话：改了 N 处词句 / 整段改写 / 新增的段 / 删除的段 */
  summary: string
}

/** 还没处理的处：整篇是有改动且没保留的行，逐段是还在编辑器里的处 */
const reviewItemsRef = computed<ReviewItem[]>(() => {
  const current = session.value
  if (!current)
    return []
  if (current.mode === `whole`) {
    return compareRowsRef.value
      .filter(row => row.kind !== `same` && !row.accepted)
      .map(row => ({ id: row.id, kind: row.kind as ReviewItem[`kind`], original: row.original, revised: row.revised, summary: describeReviewChange({ kind: row.kind as ReviewItem[`kind`], original: row.original, revised: row.revised }) }))
  }
  return liveHunks.value.flatMap((hunk) => {
    const info = current.hunks.get(hunk.id)
    return info ? [{ id: `hunk:${hunk.id}`, kind: `changed` as const, original: info.original, revised: info.revised, summary: describeReviewChange({ kind: `changed`, original: info.original, revised: info.revised }) }] : []
  })
})

/**
 * 整篇会话里目录的「原标题 / 改后标题」两列：把各行拼回两篇文字，再按顺序对齐标题。
 * 只含对照的那一段（整篇重写就是全文），跟着行走：还原、保留、手改都会让它重算
 */
const outlinePairsRef = computed(() => {
  const rows = compareRowsRef.value
  if (!rows.length)
    return []
  const join = (pick: (row: CompareRow) => string) => rows.map(pick).filter(Boolean).join(`\n\n`)
  return alignOutlines(join(row => row.original), join(row => row.revised))
})

/**
 * 修订栏、对照栏是否显示。
 * 逐段会话：还有存活的处。整篇会话：对照栏里还有有改动的行，或仍有存活的处——
 * 手改会摘掉整片高亮，但只要还有行没还原完，对照栏和「全部撤销」就该在
 */
const active = computed(() => {
  const current = session.value
  if (!current)
    return false
  if (liveHunks.value.length > 0)
    return true
  return current.mode === `whole` && compareRowsRef.value.some(row => row.kind !== `same`)
})

function rowRange(row: CompareRow) {
  return { from: row.segmentFrom + row.revisedFrom, to: row.segmentFrom + row.revisedTo }
}

/** 区间与哪些处相交；插入点（from === to）只算落在某一处中间的 */
function hunksTouching(view: EditorView, from: number, to: number) {
  return readRevision(view.state).hunks.filter(hunk => (from === to ? hunk.from < from && from < hunk.to : hunk.from < to && hunk.to > from))
}

/**
 * 大改时整篇往往只有一处，处一旦被移除，别的行的高亮和「全部撤销」都跟着没了。
 * 所以处被移除后，它伸出 cut 区间之外的两头仍记成新的处（坐标是文档改动之后的，delta 为改动前后的长度差）。
 * 新处收拢到有改动的行（changed / added）为止：两头没动的段、空白不再高亮，一行不剩时这一处就此消失。
 * 新处的 original 只能取现在的文字：整段精确还原和行级还原都不用它，逐处还原（逐段会话）时等于不动，不会还原错
 */
function remainderHunks(view: EditorView, current: Session, dropped: HunkRange[], cut: { from: number, to: number }, delta: number, rows: CompareRow[]) {
  const result: HunkRange[] = []
  const edited = rows.filter(row => row.kind === `changed` || row.kind === `added`).map(rowRange)
  for (const hunk of dropped) {
    const pieces: Array<[number, number, number]> = []
    if (hunk.from < cut.from)
      pieces.push([hunk.from, Math.min(hunk.to, cut.from), 0])
    if (hunk.to > cut.to)
      pieces.push([Math.max(hunk.from, cut.to), hunk.to, delta])
    for (const [start, end, shift] of pieces) {
      const inside = edited.filter(range => range.from < end && range.to > start)
      if (!inside.length)
        continue
      const from = Math.max(start, Math.min(...inside.map(range => range.from)))
      const to = Math.min(end, Math.max(...inside.map(range => range.to)))
      if (to <= from)
        continue
      const body = view.state.sliceDoc(from, to)
      const id = newId()
      current.hunks.set(id, { segmentId: hunk.segmentId, original: body, revised: body })
      result.push({ id, segmentId: hunk.segmentId, from: from + shift, to: to + shift })
    }
  }
  return result
}

/**
 * 一处可能跨好几段（大改时常常整篇是一处）：对照栏默认折叠没改动的行，所以只认有改动的行。
 * 优先取包含位置（点击位置，没有就取处的起点）的有改动的行，没有就取离它最近的（先在这一处范围内找）
 */
function rowIdForHunk(hunkId: number, pos?: number): string | null {
  const view = boundView
  const hunk = view ? readRevision(view.state).hunks.find(item => item.id === hunkId) : undefined
  if (!hunk)
    return null
  const rows = compareRowsRef.value.filter(row => row.segmentId === hunk.segmentId && row.kind !== `removed`)
  const at = pos ?? hunk.from
  const gap = (row: CompareRow) => {
    const { from, to } = rowRange(row)
    return at < from ? from - at : (at > to ? at - to : 0)
  }
  const nearest = (list: CompareRow[]) => list.reduce<CompareRow | undefined>((best, row) => (best && gap(best) <= gap(row) ? best : row), undefined)
  const edited = rows.filter(row => row.kind !== `same`)
  const inHunk = edited.filter((row) => {
    const { from, to } = rowRange(row)
    return from < hunk.to && to > hunk.from
  })
  const holder = nearest(inHunk.length ? inHunk : edited) ?? nearest(rows)
  return holder?.id ?? null
}

// 编辑器里点黄色高亮：告诉对照栏是哪一行。回调里才碰视图，模块加载时不依赖 DOM
setHunkActivateHandler((hunkId, pos) => {
  activeRowId.value = rowIdForHunk(hunkId, pos)
  // 行内模式没有对照栏来消费 activeRowId：点中的行同时记成选中，操作条才出得来
  if (activeRowId.value)
    selectedRowId.value = activeRowId.value
})

function syncLive(state: EditorState | null) {
  const current = session.value
  liveHunks.value = current && state ? readRevision(state).hunks.filter(hunk => current.hunks.has(hunk.id)) : []
  if (!current)
    return
  if (current.mode === `whole`) {
    if (restoring)
      return
    // 整篇会话看登记的整篇段还在不在：手改会摘掉整片高亮，但对照栏里只要还有行没还原完，会话就留着。
    // 撤销（修订记录清空）、整段文字被删光、所有行都还原完了：会话结束
    const alive = !!state && readRevision(state).segments.some(item => current.wholeRevised.has(item.id))
    if (!alive || (!liveHunks.value.length && buildRows(state, current).every(row => row.kind === `same`)))
      endSession()
    return
  }
  // 逐段会话：撤销、或者每一处都被手改接受了，会话结束
  if (!liveHunks.value.length)
    endSession()
}

function totalChars(units: RewriteUnit[]) {
  return units.reduce((sum, unit) => sum + unit.raw.length, 0)
}

function forgetSegment(target: Session, segmentId: number) {
  alignCache.delete(segmentId)
  target.segments.delete(segmentId)
  target.wholeRevised.delete(segmentId)
  for (const [id, hunk] of target.hunks) {
    if (hunk.segmentId === segmentId)
      target.hunks.delete(id)
  }
}

const LEADING_BLANK_LINES = /^(?:[ \t\r]*\n)+/u
const TOO_LONG_TEXT = `文字太多（超过 4 万字），请先选中一部分再改写。`
const RELOADED_NOTICE = `编辑器已重新载入，这次改写的结果没有写入。`
const RESTORED_HINT = `已还原到最初原文，按编辑器撤销可以找回上一版。`

/** 稿子切换或编辑器换了新视图：进行中的请求作废，会话和修订记录清空。放进独立的 effectScope，不随调用它的组件卸载 */
function watchStores(editorStore: ReturnType<typeof useEditorStore>, postStore: ReturnType<typeof usePostStore>) {
  if (watching?.editorStore === editorStore && watching.postStore === postStore)
    return
  watching?.scope.stop()
  const scope = effectScope(true)
  scope.run(() => {
    watch(() => postStore.currentPostId, () => {
      controller?.abort()
      endSession()
      const view = toRaw(editorStore.editor) as EditorView | null
      view?.dispatch({ effects: clearRevisionEffect.of({ keepScope: false }) })
    })
    // 新视图本来就是空的，不用向它派发
    watch(() => toRaw(editorStore.editor) as EditorView | null, (view) => {
      if (view === boundView)
        return
      controller?.abort()
      endSession()
      boundView = null
    })
  })
  watching = { editorStore, postStore, scope }
}

export function useAiRewrite() {
  const editorStore = useEditorStore()
  const postStore = usePostStore()
  const { changeContent } = useContentChangeConfirm()

  // store 里的 ref 会把 EditorView 展开成只读的代理类型，这里取回原始实例
  function currentView() {
    return toRaw(editorStore.editor) as EditorView | null
  }

  if (!subscribed) {
    subscribed = true
    onRevisionChange(state => syncLive(state))
  }
  watchStores(editorStore, postStore)

  function clearMessages() {
    errorText.value = ``
    notice.value = ``
  }

  function scopeOf(state: EditorState, intent: AiRewriteIntent): RevisionScope | null {
    if (intent !== `fresh`)
      return readRevision(state).scope
    const range = state.selection.main
    return range.empty ? null : { from: range.from, to: range.to }
  }

  function describeScope(intent: AiRewriteIntent) {
    const view = currentView()
    if (!view)
      return `全文`
    const scope = scopeOf(view.state, intent)
    const useWhole = wholeFor(intent)
    const body = useWhole
      ? (wholeRangeOf(view.state, intent)?.raw ?? ``)
      : (scope ? unitsInScope(view.state, scope).map(unit => unit.raw).join(``) : view.state.doc.toString())
    const label = scope ? (intent === `fresh` ? `选中部分所在的段落` : `上一轮选中部分所在的段落`) : `全文`
    return `${label}，约 ${squash(body).length} 字`
  }

  /** 始终对整篇正文分段（围栏、表格等受保护内容的上下文才完整），再留下与范围重叠的单元；只贴边不算 */
  function unitsInScope(state: EditorState, scope: RevisionScope | null) {
    const units = collectRewriteUnits(state.doc.toString())
    return scope ? units.filter(unit => unit.to > scope.from && unit.from < scope.to) : units
  }

  function currentPreset() {
    return resolvePreset(settings.value.presetId, presets.value)
  }

  /**
   * 这一次走不走整篇重写：「只纠错」预设一律逐段；继续和换一版沿用现有会话的模式，重新开始（fresh）才看设置；
   * 设置里 mode 缺省或不是 whole 一律逐段
   */
  function wholeFor(intent: AiRewriteIntent) {
    if (currentPreset().proofreadOnly)
      return false
    const sessionMode = intent === `fresh` ? undefined : session.value?.mode
    return (sessionMode ?? settings.value.mode) === `whole`
  }

  /**
   * 整篇重写要处理的范围，作为一个单元：无选区（且不是继续）取全文，有选区取与选区重叠的所有单元（含受保护的）的并集，
   * 继续沿用上一轮记下的范围。两端的空白不算。没有任何文字返回 null
   */
  function wholeRangeOf(state: EditorState, intent: AiRewriteIntent): RewriteUnit | null {
    const doc = state.doc.toString()
    const scope = scopeOf(state, intent)
    let from = 0
    let to = doc.length
    if (scope) {
      const overlapping = segmentContent(doc).filter(unit => unit.to > scope.from && unit.from < scope.to)
      if (!overlapping.length)
        return null
      from = overlapping[0].from
      to = overlapping[overlapping.length - 1].to
    }
    const body = doc.slice(from, to)
    if (!body.trim())
      return null
    // 只裁掉开头的空白行和结尾的空白，首个非空行的缩进（全角缩进也是）保留，与 trimEdges 一致
    from += body.length - body.replace(LEADING_BLANK_LINES, ``).length
    to -= body.length - body.trimEnd().length
    return { kind: `whole`, level: 0, from, to, raw: doc.slice(from, to) }
  }

  function planFor(state: EditorState, intent: AiRewriteIntent, whole = false): RewritePlan {
    const scope = scopeOf(state, intent)
    const wholeUnit = whole ? wholeRangeOf(state, intent) : null
    const units = whole ? (wholeUnit ? [wholeUnit] : []) : unitsInScope(state, scope)
    const current = session.value
    if (intent !== `continue` || !current)
      return { units, originals: units.map(unit => unit.raw), segmentIds: units.map(() => null), overlapped: units.map(() => []), scope, whole }
    const segments = readRevision(state).segments
    // 手改后段的边界会偏移，所以按重叠匹配：单元只压着一个段、且这个段只被这一个单元压着，才算同一段
    const overlaps = (unit: RewriteUnit) => segments.filter(item => item.from < unit.to && item.to > unit.from)
    const claims = new Map<number, number>()
    for (const unit of units) {
      for (const item of overlaps(unit))
        claims.set(item.id, (claims.get(item.id) ?? 0) + 1)
    }
    const overlapped = units.map(unit => overlaps(unit).map(item => item.id))
    const segmentIds = units.map((_unit, index) => {
      const hits = overlapped[index]
      return hits.length === 1 && claims.get(hits[0]) === 1 ? hits[0] : null
    })
    const originals = units.map((unit, index) => {
      const id = segmentIds[index]
      return (id !== null && current.segments.get(id)) || unit.raw
    })
    return { units, originals, segmentIds, overlapped, scope, whole }
  }

  /** 返回是否真的写入了东西（换一版时据此决定要不要提示「已还原」：写入了就已经不是最初原文） */
  async function applyOutcome(intent: AiRewriteIntent, plan: RewritePlan, outcome: RewriteOutcome): Promise<boolean> {
    const entries = new Map<TextEdit, { text: string, original: string, overlapped: number[] }>()
    let rejected = 0
    plan.units.forEach((unit, index) => {
      const result = outcome.results[index]
      if (result === null)
        return
      if (plan.whole) {
        // 整篇的结果已经在请求层校验、消毒过：与原文（或遮罩往返后的原文）相同就是没有变化，否则整个范围是一处编辑
        if (result.trim() !== unit.raw.trim() && result !== plan.wholeBaseline)
          entries.set({ from: unit.from, to: unit.to, expected: unit.raw, insert: result }, { text: result, original: plan.originals[index], overlapped: plan.overlapped[index] })
        return
      }
      const verdict = acceptRewritten(unit, result)
      if (verdict.kind === `rejected`)
        rejected += 1
      else if (verdict.kind === `changed`)
        entries.set({ from: unit.from, to: unit.to, expected: unit.raw, insert: verdict.text }, { text: verdict.text, original: plan.originals[index], overlapped: plan.overlapped[index] })
    })

    const notes: string[] = []
    if (outcome.failedBatches) {
      notes.push(plan.whole
        ? `有 ${outcome.failedBatches} 部分 AI 返回的内容不可用，保持原样`
        : `有 ${outcome.failedBatches} 批没有得到可用的结果，这些段保持原样`)
    }
    if (rejected)
      notes.push(`有 ${rejected} 段 AI 返回的内容不可用，保持原样`)
    if (outcome.fatal) {
      errorText.value = `${outcome.fatal.message}已完成 ${outcome.doneBatches}/${outcome.totalBatches} 批${entries.size ? `，已写入的部分可以撤销` : ``}。`
    }

    if (!entries.size) {
      notice.value = notes.length ? `${notes.join(`；`)}。` : (outcome.fatal ? `` : `AI 认为这些文字不需要改动。`)
      return false
    }

    const target: Session = intent === `continue` && session.value
      ? session.value
      : { postId: postStore.currentPostId, segments: new Map(), hunks: new Map(), wholeRevised: new Map(), accepted: new Set(), mode: plan.whole ? `whole` : `segment` }

    const effectsFor = (applied: TextEdit[]): StateEffect<unknown>[] => {
      const ranges = insertedRanges(applied)
      const patch: RevisionPatch = { removeSegments: [], segments: [], hunks: [] }
      applied.forEach((edit, index) => {
        const entry = entries.get(edit)!
        for (const oldId of entry.overlapped) {
          if (!patch.removeSegments.includes(oldId))
            patch.removeSegments.push(oldId)
          forgetSegment(target, oldId)
        }
        const hunks = diffSentences(entry.original, entry.text)
        if (!hunks.length)
          return
        const segmentId = newId()
        target.segments.set(segmentId, entry.original)
        if (plan.whole)
          target.wholeRevised.set(segmentId, entry.text)
        patch.segments.push({ id: segmentId, ...ranges[index] })
        for (const hunk of hunks) {
          const id = newId()
          target.hunks.set(id, { segmentId, original: hunk.originalText, revised: hunk.revisedText })
          patch.hunks.push({ id, segmentId, from: ranges[index].from + hunk.revisedFrom, to: ranges[index].from + hunk.revisedTo })
        }
      })
      if (intent === `continue`)
        return [patchRevisionEffect.of(patch)]
      const delta = applied.reduce((sum, edit) => sum + edit.insert.length - (edit.to - edit.from), 0)
      // 范围取被改写单元的并集：单元可能比选区大，不能拿选区边界加长度变化
      const scope = plan.scope && { from: plan.units[0].from, to: plan.units[plan.units.length - 1].to + delta }
      return [clearRevisionEffect.of({ keepScope: false }), setScopeEffect.of(scope), patchRevisionEffect.of(patch)]
    }

    // 重新改写（fresh）要等真正写入才换掉旧会话：之前的失败、不需要改动都不该丢掉上一轮的高亮和还原能力
    const previous = session.value
    session.value = target
    boundView = currentView()
    let stale = 0
    let appliedCount = 0
    await changeContent(null, () => {
      const result = editorStore.applyEdits([...entries.keys()], { annotations: [aiRevisionTransaction.of(true)], effects: effectsFor })
      stale = result.stale.length
      appliedCount = result.applied.length
      if (result.applied.length && postStore.currentPost)
        postStore.updatePostContent(postStore.currentPost.id, editorStore.getContent())
      // 不弹「AI 改了 N 处 · 撤销」：编辑区头部已有计数和全部还原，提示条会在头部上方停 10 秒挡住它
    }, null)
    if (!appliedCount && previous && previous !== target)
      session.value = previous
    syncLive(currentView()?.state ?? null)
    if (stale)
      notes.push(`${stale} 段在 AI 处理期间被你改过，已跳过`)
    notice.value = notes.length ? `${notes.join(`；`)}。` : ``
    if (liveHunks.value.length && !outcome.fatal) {
      aiRewriteIntent.value = null
      // 补充要求只对这一次生效；失败、取消、换一版时保留，方便重试
      settings.value.extra = ``
      // 面板关了，notice 没地方显示：把「有几段保持原样」这类提示改用 toast 告诉用户
      if (notice.value)
        toast.info(notice.value)
    }
    return appliedCount > 0
  }

  /** 换一版已经把正文还原了；这一次没有写入新结果时，告诉用户怎么找回上一版 */
  function addRestoredHint() {
    const target = errorText.value ? errorText : notice
    if (!target.value.includes(RESTORED_HINT))
      target.value += RESTORED_HINT
  }

  async function start(intent: AiRewriteIntent) {
    if (busy.value || !currentView())
      return
    clearMessages()
    busy.value = true
    progress.value = { done: 0, total: 0 }
    // 先建好控制器：确认弹窗阶段点取消也能生效
    const abort = new AbortController()
    controller = abort
    boundView = currentView()
    let reverted = false
    let written = false
    // 埋点：请求真正发出之后才记，配置没填好、超长、没有可改的文字这类前置拒绝不算一次改写
    const startedAt = Date.now()
    let requested = false
    let result: 'ok' | 'error' | 'cancel' | null = null
    // 稿子切换、编辑器换了新视图：撤销历史已经不在，不提示「已还原」
    let historyGone = false
    try {
      const config = await ensureAiReady()
      if (!config)
        return
      const view = currentView()
      if (!view || view !== boundView) {
        notice.value = RELOADED_NOTICE
        historyGone = true
        return
      }
      if (abort.signal.aborted)
        return
      const postId = postStore.currentPostId
      const preset = currentPreset()
      const whole = wholeFor(intent)
      // 换一版会先还原正文：超限要在还原之前报错，不然用户白白丢掉当前的 AI 版本
      // 整篇按遮罩后的长度算：受保护的块（比如 base64 图片）换成占位符，不会发给服务商
      const rangeBefore = whole ? wholeRangeOf(view.state, intent) : null
      const sizeBefore = whole
        ? (rangeBefore ? maskArticle(rangeBefore.raw).masked.length : 0)
        : totalChars(unitsInScope(view.state, scopeOf(view.state, intent)))
      if (intent === `regenerate` && sizeBefore > REWRITE_TOTAL_LIMIT) {
        errorText.value = TOO_LONG_TEXT
        return
      }
      if (intent === `regenerate`)
        reverted = revertAll({ keepScope: true, quiet: true }) > 0
      const plan = planFor(view.state, intent, whole)
      const noText = `没有可改写的文字。代码块、表格、图片、含链接的段落和已有板块不会发送。`
      if (!plan.units.length) {
        errorText.value = noText
        return
      }
      if (!plan.whole && totalChars(plan.units) > REWRITE_TOTAL_LIMIT) {
        errorText.value = TOO_LONG_TEXT
        return
      }
      const title = firstDraftHeading(view.state.doc.toString()) ?? postStore.currentPost?.title ?? ``
      const onProgress = (done: number, total: number) => {
        progress.value = { done, total }
      }
      let outcome: RewriteOutcome
      requested = true
      if (plan.whole) {
        const unit = plan.units[0]
        const masked = maskArticle(unit.raw)
        // 遮罩之后只剩占位符和空白：没有可以改写的文字
        if (!masked.masked.replace(placeholderTokens(masked.prefix), ``).trim()) {
          errorText.value = noText
          return
        }
        if (masked.masked.length > REWRITE_TOTAL_LIMIT) {
          errorText.value = TOO_LONG_TEXT
          return
        }
        // 基线走与实际请求相同的规整路径（分块再用空行拼回），AI 原样返回或整块被拒收时拿它判断有没有变化
        plan.wholeBaseline = unmaskArticle(chunkMasked(masked.masked, WHOLE_CHUNK_CHARS).join(`\n\n`), masked.blocks, masked.prefix)
        // 选区从文章开头开始、而且整篇里没有任何一级标题（包括被遮罩的）：要求补出标题
        const startsAtTop = !view.state.sliceDoc(0, unit.from).trim()
        const requireTitle = startsAtTop && !maskArticle(view.state.doc.toString()).hasTitle
        const result = await requestWhole(config, {
          preset,
          intensity: settings.value.intensity,
          length: settings.value.length,
          allowDetail: settings.value.allowDetail,
          extra: settings.value.extra,
          title,
          masked: masked.masked,
          blocks: masked.blocks,
          prefix: masked.prefix,
          requireTitle,
        }, { signal: abort.signal, onProgress })
        outcome = { results: [result.text], failedBatches: result.failedChunks, doneBatches: result.doneBatches, totalBatches: result.totalBatches, fatal: result.fatal }
      }
      else {
        outcome = await requestRewrite(config, {
          preset,
          intensity: settings.value.intensity,
          length: settings.value.length,
          extra: settings.value.extra,
          title,
          units: plan.units.map(unit => unit.raw),
        }, { signal: abort.signal, onProgress })
      }
      if (postStore.currentPostId !== postId) {
        notice.value = `稿子已切换，这次改写的结果没有写入。`
        historyGone = true
        return
      }
      if (currentView() !== view) {
        notice.value = RELOADED_NOTICE
        historyGone = true
        return
      }
      // 取消的瞬间请求可能已经读完，fatal 为空但信号已取消：同样不写入
      if (abort.signal.aborted || outcome.fatal?.kind === `aborted`) {
        result = `cancel`
        return
      }
      written = await applyOutcome(intent, plan, outcome)
      result = written ? `ok` : `error`
      if (written)
        nextTick(settlePreview)
    }
    catch (error) {
      errorText.value = error instanceof AiRequestError ? error.message : `改写时出了点问题，已停止。`
      if (requested)
        result = abort.signal.aborted ? `cancel` : `error`
    }
    finally {
      busy.value = false
      controller = null
      if (requested && result)
        trackEvent(`ai_rewrite`, aiRewriteProps(intent, result, Date.now() - startedAt))
      if (intent === `regenerate` && reverted && !written && !historyGone)
        addRestoredHint()
    }
  }

  function cancel() {
    controller?.abort()
  }

  function cardFor(id: number) {
    // 整篇重写没有「这一句对应哪一句」，原句卡片由对照栏代替
    if (session.value?.mode === `whole`)
      return null
    const info = session.value?.hunks.get(id)
    return info ? { original: info.original, revised: info.revised } : null
  }

  /** 这一处的改后文字，预览高亮定位用；两种会话都有 */
  function hunkTextFor(id: number) {
    return session.value?.hunks.get(id)?.revised ?? null
  }

  function setCompareOpen(open: boolean) {
    compareOpen.value = open
  }

  function compareView() {
    const view = currentView()
    return view && view === boundView ? view : null
  }

  /** 还原这一行：把改后的文字换回原文 */
  function restoreRow(id: string) {
    const view = compareView()
    const current = session.value
    if (!view || !current)
      return
    // 优先用界面上一次看到的行：界面刷新前文档被改过，就能发现并拒绝
    const known = shownRows.length ? shownRows : compareRowsRef.value
    const row = known.find(item => item.id === id)
    if (!row)
      return
    const { from, to } = rowRange(row)
    const segment = readRevision(view.state).segments.find(item => item.id === row.segmentId)
    const intact = !!segment && segment.from === row.segmentFrom && to <= segment.to
      && (row.kind === `removed` || view.state.sliceDoc(from, to) === row.revised)
    if (!segment || !intact) {
      toast.info(`这一段已经被改过，无法还原。`)
      return
    }
    const segmentText = view.state.sliceDoc(segment.from, segment.to)
    const pristine = current.wholeRevised.get(segment.id) === segmentText
    const edit = restoreRowEdit(row, segmentText)
    const change = { from: segment.from + edit.from, to: segment.from + edit.to, insert: edit.insert }
    const dropped = hunksTouching(view, change.from, change.to)
    const delta = change.insert.length - (change.to - change.from)
    const kept = remainderHunks(view, current, dropped, change, delta, known.filter(item => item.segmentId === row.segmentId && item.id !== row.id))
    for (const hunk of dropped)
      current.hunks.delete(hunk.id)
    const nextTo = segment.to + delta
    // 分几步派发：中途段的装饰可能暂时对不上，这期间不能据此判断会话是否结束，全部做完再统一判断
    restoring = true
    try {
      view.dispatch({
        changes: change,
        effects: [...dropped.map(hunk => removeHunkEffect.of(hunk.id)), patchRevisionEffect.of({ removeSegments: [], segments: [], hunks: kept })],
        annotations: aiRevisionTransaction.of(true),
      })
      // 替换落在段边界时，段的装饰不一定跟着伸缩：范围对不上就重新登记，同段其余的处原样带上
      const after = readRevision(view.state)
      const mark = after.segments.find(item => item.id === segment.id)
      if (!mark || mark.from !== segment.from || mark.to !== nextTo) {
        view.dispatch({
          effects: patchRevisionEffect.of({
            removeSegments: [segment.id],
            segments: [{ id: segment.id, from: segment.from, to: nextTo }],
            hunks: after.hunks.filter(hunk => hunk.segmentId === segment.id),
          }),
        })
      }
    }
    finally {
      restoring = false
    }
    // 段原本就是 AI 写入的那一版，才同步记录；别处有手改时不动它，「全部撤销」会改走行级还原
    if (pristine)
      current.wholeRevised.set(segment.id, view.state.sliceDoc(segment.from, nextTo))
    shownRows = []
    rowsVersion.value += 1
    trackEvent(`ai_review`, aiReviewProps(`restore`))
    // 所有行都还原完了，会话就此结束
    syncLive(view.state)
  }

  /** 保留这一行：去掉高亮，接受改后的文字 */
  function keepRow(id: string) {
    const view = compareView()
    const current = session.value
    const known = compareRowsRef.value
    const row = known.find(item => item.id === id)
    if (!view || !current || !row)
      return
    const { from, to } = rowRange(row)
    if (row.revised.trim())
      current.accepted.add(acceptKeyOf(known, row))
    const dropped = hunksTouching(view, from, to)
    const kept = remainderHunks(view, current, dropped, { from, to }, 0, known.filter(item => item.segmentId === row.segmentId && item.id !== row.id))
    for (const hunk of dropped)
      current.hunks.delete(hunk.id)
    rowsVersion.value += 1
    trackEvent(`ai_review`, aiReviewProps(`keep`))
    if (dropped.length)
      view.dispatch({ effects: [...dropped.map(hunk => removeHunkEffect.of(hunk.id)), patchRevisionEffect.of({ removeSegments: [], segments: [], hunks: kept })] })
  }

  /** 在编辑器里选中这一行改后的文字并滚动到视口；已删的行把光标放在插入点。caret：只放光标（上一处 / 下一处用，免得一敲键就替换整段） */
  function focusRow(id: string, options: { caret?: boolean } = {}) {
    const view = compareView()
    const row = compareRowsRef.value.find(item => item.id === id)
    if (!view || !row)
      return
    const { from, to } = rowRange(row)
    if (to > view.state.doc.length)
      return
    // 上一处 / 下一处：滚到视口中间。默认的「刚好看到」会把这一行停在底边，被浮动工具栏和底部渐隐盖住
    if (options.caret) {
      view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: `center` }) })
      view.focus()
      return
    }
    view.dispatch({ selection: row.kind === `removed` ? { anchor: from } : { anchor: from, head: to }, scrollIntoView: true })
    view.focus()
  }

  /**
   * 对照栏盖住编辑器时点行：让预览滚到这一行改后文字的位置（尽力而为）。
   * 取改后文字去掉标记和空白后的前 20 个字符在可见的预览里找唯一出现的位置，重复就多取一些；找不到什么都不做
   */
  function scrollPreviewToRow(id: string) {
    const row = compareRowsRef.value.find(item => item.id === id)
    if (!row || row.kind === `removed`)
      return
    const needle = previewNeedle(row.revised)
    if (!needle)
      return
    const roots = Array.from(document.querySelectorAll<HTMLElement>(`.plain-preview, #output`)).filter(root => root.getClientRects().length > 0)
    for (const length of [20, 40, 80]) {
      for (const root of roots) {
        const [entry] = locatePreviewRanges(root, [{ id: 0, text: needle.slice(0, length) }])
        if (entry) {
          entry.range.startContainer.parentElement?.scrollIntoView?.({ block: `center` })
          return
        }
      }
      if (length >= needle.length)
        return
    }
  }

  function selectRow(id: string | null) {
    selectedRowId.value = id
  }

  /**
   * 对照区头部的上一处 / 下一处。整篇会话在有改动的行之间走：对照栏开着就请求列表滚到那一行，
   * 收起（行内）时在编辑器里选中这一行的改后文字；预览同屏时也跟着滚。逐段会话没有行，沿用按处跳转
   */
  function stepReview(direction: 1 | -1) {
    const current = session.value
    if (!current)
      return
    if (current.mode !== `whole`) {
      goto(direction)
      return
    }
    const target = stepRow(compareRowsRef.value, selectedRowId.value, direction)
    if (!target)
      return
    selectedRowId.value = target
    if (compareOpen.value)
      scrollRowId.value = target
    else
      focusRow(target, { caret: true })
    scrollPreviewToRow(target)
  }

  const hunkIdOf = (id: string) => (id.startsWith(`hunk:`) ? Number(id.slice(5)) : null)

  /** 保留这一处（逐段）：去掉标记，文字不变；最后一处保留后会话结束 */
  function keepHunk(id: number) {
    const view = currentView()
    const current = session.value
    if (!view || !current?.hunks.has(id))
      return
    current.hunks.delete(id)
    trackEvent(`ai_review`, aiReviewProps(`keep`))
    view.dispatch({ effects: removeHunkEffect.of(id) })
    syncLive(view.state)
  }

  /** 手机审阅卡选中一处：记成选中，光标放在这一处开头并滚到视口中间（不选中文字） */
  function selectReviewItem(id: string | null) {
    selectedRowId.value = id
    if (id === null)
      return
    const hunkId = hunkIdOf(id)
    if (hunkId === null) {
      focusRow(id, { caret: true })
      return
    }
    const view = currentView()
    const hunk = liveHunks.value.find(item => item.id === hunkId)
    if (!view || !hunk || hunk.from > view.state.doc.length)
      return
    view.dispatch({ selection: { anchor: hunk.from }, effects: EditorView.scrollIntoView(hunk.from, { y: `center` }) })
  }

  function restoreReviewItem(id: string) {
    const hunkId = hunkIdOf(id)
    if (hunkId === null)
      restoreRow(id)
    else
      revertHunk(hunkId)
  }

  function keepReviewItem(id: string) {
    const hunkId = hunkIdOf(id)
    if (hunkId === null)
      keepRow(id)
    else
      keepHunk(hunkId)
  }

  /** 审阅卡的上一处 / 下一处：在待审的处之间走，走到头绕回；没选中（或选中的已经处理掉）时下一处是第一处 */
  function stepReviewItem(direction: 1 | -1) {
    const list = reviewItemsRef.value
    if (!list.length)
      return
    const at = list.findIndex(item => item.id === selectedRowId.value)
    const next = at < 0 ? (direction === 1 ? 0 : list.length - 1) : (at + direction + list.length) % list.length
    selectReviewItem(list[next].id)
  }

  function rowIdAtHunk(hunkId: number, pos?: number) {
    return rowIdForHunk(hunkId, pos)
  }

  function revertHunk(id: number) {
    const view = currentView()
    const current = session.value
    const info = current?.hunks.get(id)
    const live = view ? readRevision(view.state).hunks.find(hunk => hunk.id === id) : undefined
    if (!view || !current || !info || !live)
      return
    if (view.state.sliceDoc(live.from, live.to) !== info.revised) {
      toast.info(`这一处已经被改过，无法还原。`)
      return
    }
    // 整篇重写的段：记下的「AI 写入的完整新文本」要同步改掉这一处，这样全部撤销时「段当前文字仍等于记下的新文本」还成立
    const revised = current.wholeRevised.get(info.segmentId)
    const segment = revised === undefined ? undefined : readRevision(view.state).segments.find(item => item.id === info.segmentId)
    let nextRevised: string | null = null
    if (revised !== undefined && segment && view.state.sliceDoc(segment.from, segment.to) === revised) {
      const offset = live.from - segment.from
      nextRevised = revised.slice(0, offset) + info.original + revised.slice(offset + (live.to - live.from))
    }
    current.hunks.delete(id)
    view.dispatch({
      changes: { from: live.from, to: live.to, insert: info.original },
      effects: removeHunkEffect.of(id),
      annotations: aiRevisionTransaction.of(true),
    })
    if (nextRevised !== null)
      current.wholeRevised.set(info.segmentId, nextRevised)
    trackEvent(`ai_review`, aiReviewProps(`restore`))
  }

  /**
   * 整篇重写的段「精确还原」做不到时（有处被手改摘掉、段文字已不是 AI 写入的那一版）的行级还原：
   * 对段当前文字和最初原文做段落对齐，把每个有改动的行从后往前依次还原（与对照栏里「还原这一段」一致），
   * 合成一组相对段当前文字的、互不重叠的替换。逐处还原在这种情况下会什么都不做：处的原句早已被记成现在的文字
   */
  function rowRestoreChanges(rows: readonly AlignRow[], segmentText: string) {
    let working = segmentText
    let composed = ChangeSet.empty(segmentText.length)
    for (const row of [...rows].reverse()) {
      const edit = restoreRowEdit(row, working)
      composed = composed.compose(ChangeSet.of(edit, working.length))
      working = `${working.slice(0, edit.from)}${edit.insert}${working.slice(edit.to)}`
    }
    const changes: Array<{ from: number, to: number, insert: string }> = []
    composed.iterChanges((from, to, _fromB, _toB, inserted) => {
      changes.push({ from, to, insert: inserted.toString() })
    })
    return changes
  }

  function revertAll(options: { keepScope?: boolean, quiet?: boolean } = {}) {
    const view = currentView()
    const current = session.value
    if (!view || !current)
      return 0
    const record = readRevision(view.state)
    // 整篇重写的段：所有处都还在、段的文字仍是 AI 写入的那一版，就整段换回最初原文（顺序被调整过，逐处还原拼不回原文）；
    // 否则（手改过、单行还原过）按行还原，与对照栏里显示为有改动的行完全一致
    const liveIds = new Set(record.hunks.map(hunk => hunk.id))
    const wholeChanges: Array<{ from: number, to: number, insert: string }> = []
    const restoredSegments = new Set<number>()
    // 提示里的数字：整段精确还原时算这一段还在会话里的处数，行级还原算还原了几行
    let restoredHunks = 0
    let restoredRows = 0
    for (const [segmentId, revised] of current.wholeRevised) {
      const segment = record.segments.find(item => item.id === segmentId)
      const original = current.segments.get(segmentId)
      if (!segment || original === undefined)
        continue
      // 纯删除的处（新文本是空）从来不会画在编辑器里，不算「不在了」
      const ids = [...current.hunks].filter(([, info]) => info.segmentId === segmentId && info.revised).map(([id]) => id)
      const segmentText = view.state.sliceDoc(segment.from, segment.to)
      restoredSegments.add(segmentId)
      if (ids.every(id => liveIds.has(id)) && segmentText === revised) {
        wholeChanges.push({ from: segment.from, to: segment.to, insert: original })
        restoredHunks += Math.max(ids.length, 1)
        continue
      }
      const dirty = alignCached(segmentId, original, segmentText).filter(row => row.kind !== `same`)
      for (const change of rowRestoreChanges(dirty, segmentText))
        wholeChanges.push({ from: segment.from + change.from, to: segment.from + change.to, insert: change.insert })
      restoredRows += dirty.length
    }
    const hunkChanges = record.hunks.flatMap((hunk) => {
      const info = current.hunks.get(hunk.id)
      if (!info || restoredSegments.has(info.segmentId))
        return []
      return view.state.sliceDoc(hunk.from, hunk.to) === info.revised ? [{ from: hunk.from, to: hunk.to, insert: info.original }] : []
    })
    const changes = [...wholeChanges, ...hunkChanges]
    restoredHunks += hunkChanges.length
    const restoredCount = restoredHunks + restoredRows
    const wholeSession = current.mode === `whole`
    // 换一版会静默调用 quiet 版本，那不是用户的采纳决定
    if (!options.quiet)
      trackEvent(`ai_review`, aiReviewProps(`restore_all`))
    endSession()
    view.dispatch({
      changes,
      effects: clearRevisionEffect.of({ keepScope: options.keepScope ?? false }),
      annotations: aiRevisionTransaction.of(true),
    })
    if (!options.quiet) {
      if (wholeSession && !restoredCount)
        toast.info(`没有找到可以还原的改动，正文保持不变。`)
      else
        toast.success(`已还原 ${restoredCount} ${restoredHunks ? `处` : (wholeSession ? `段` : `处`)}`)
    }
    return restoredCount
  }

  function finish() {
    if (session.value)
      trackEvent(`ai_review`, aiReviewProps(`keep_all`))
    endSession()
    currentView()?.dispatch({ effects: clearRevisionEffect.of({ keepScope: false }) })
  }

  /** 跳到光标后（或前）的下一处，并选中它 */
  function goto(step: 1 | -1) {
    const view = currentView()
    const list = liveHunks.value
    if (!view || !list.length)
      return
    const head = view.state.selection.main.head
    let target = step > 0 ? list.find(hunk => hunk.from > head) : [...list].reverse().find(hunk => hunk.to < head)
    target ??= step > 0 ? list[0] : list[list.length - 1]
    // 修订记录和正文对不上（比如编辑器已经换了内容）：会话作废，不抛错
    if (target.from < 0 || target.to > view.state.doc.length || target.from > target.to) {
      endSession()
      return
    }
    view.dispatch({ selection: { anchor: target.from, head: target.to }, scrollIntoView: true })
    view.focus()
    showHunkCard(view, target.id)
  }

  function savePreset(input: { id?: string, name: string, prompt: string }): string | null {
    const name = input.name.trim().slice(0, PRESET_NAME_MAX)
    const prompt = input.prompt.trim().slice(0, PRESET_PROMPT_MAX)
    if (!name || !prompt)
      return null
    const id = input.id ?? `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const exists = customPresets.value.some(item => item.id === id)
    const next = exists
      ? customPresets.value.map(item => (item.id === id ? { id, name, prompt } : item))
      : [...customPresets.value, { id, name, prompt }]
    if (!saveCustomPresets(next)) {
      toast.error(`保存失败：浏览器不允许在本机保存。`)
      return null
    }
    customPresets.value = next
    return id
  }

  function deletePreset(id: string) {
    const next = customPresets.value.filter(item => item.id !== id)
    saveCustomPresets(next)
    customPresets.value = next
    if (settings.value.presetId === id)
      settings.value.presetId = BUILTIN_PRESETS[0].id
  }

  return {
    settings,
    presets,
    customPresets,
    busy,
    progress,
    errorText,
    notice,
    liveHunks,
    active,
    sessionMode,
    compareRows: compareRowsRef,
    reviewItems: reviewItemsRef,
    outlinePairs: outlinePairsRef,
    compareOpen,
    activeRowId,
    onlyChanged,
    selectedRowId,
    scrollRowId,
    selectRow,
    stepReview,
    selectReviewItem,
    restoreReviewItem,
    keepReviewItem,
    stepReviewItem,
    setCompareOpen,
    clearMessages,
    describeScope,
    start,
    cancel,
    cardFor,
    hunkTextFor,
    restoreRow,
    keepRow,
    focusRow,
    scrollPreviewToRow,
    rowIdAtHunk,
    revertHunk,
    revertAll,
    finish,
    goto,
    savePreset,
    deletePreset,
  }
}
