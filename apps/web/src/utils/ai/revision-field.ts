import type { EditorState, Extension, Transaction } from '@codemirror/state'
import type { DecorationSet, Tooltip } from '@codemirror/view'
import { Annotation, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, hoverTooltip, showTooltip } from '@codemirror/view'
import { aiInlineDiff } from './inline-field'

export interface RevisionRange {
  id: number
  from: number
  to: number
}

export interface HunkRange extends RevisionRange {
  segmentId: number
}

export interface RevisionScope {
  from: number
  to: number
}

export interface RevisionPatch {
  /** 先删掉这些段，连同段里的处 */
  removeSegments: number[]
  /** 再加上这些段和处，位置是这次事务写入之后的坐标 */
  segments: RevisionRange[]
  hunks: HunkRange[]
}

/** 墨笔自己发出的修改（写入 AI 结果、还原）带这个注解，不会被当成用户手改 */
export const aiRevisionTransaction = Annotation.define<boolean>()
export const patchRevisionEffect = StateEffect.define<RevisionPatch>()
export const removeHunkEffect = StateEffect.define<number>()
export const clearRevisionEffect = StateEffect.define<{ keepScope: boolean }>()
/** null 表示全文 */
export const setScopeEffect = StateEffect.define<RevisionScope | null>()
const tapCardEffect = StateEffect.define<number | null>()

interface RevisionValue {
  segments: DecorationSet
  hunks: DecorationSet
  scope: RevisionScope | null
  /** 触屏上点开的那一处 */
  tapped: number | null
}

/** 范围永远收拢在文档里：from 不小于 0、to 不小于 from，两者都不超过文档长度 */
function clampScope(scope: RevisionScope | null, length: number): RevisionScope | null {
  if (!scope)
    return scope
  const from = Math.min(Math.max(scope.from, 0), length)
  const to = Math.min(Math.max(scope.to, from), length)
  return from === scope.from && to === scope.to ? scope : { from, to }
}

const EMPTY: RevisionValue = { segments: Decoration.none, hunks: Decoration.none, scope: null, tapped: null }

function segmentMark(id: number) {
  return Decoration.mark({ segmentId: id })
}

function hunkMark(hunk: HunkRange) {
  return Decoration.mark({
    class: `cm-ai-revision`,
    attributes: { 'data-ai-hunk': String(hunk.id) },
    hunkId: hunk.id,
    segmentId: hunk.segmentId,
  })
}

/** 用户的改动碰到某一处（区间重叠，或插入点落在它中间），这一处就算被接受，去掉高亮 */
function dropTouched(hunks: DecorationSet, transaction: Transaction) {
  const touched: Array<[number, number]> = []
  transaction.changes.iterChangedRanges((fromA, toA) => {
    touched.push([fromA, toA])
  })
  return hunks.update({
    filter: (from, to) => !touched.some(([a, b]) => (a === b ? a > from && a < to : a < to && b > from)),
  })
}

export const revisionField = StateField.define<RevisionValue>({
  create: () => EMPTY,
  update(value, transaction) {
    if (transaction.isUserEvent(`undo`) || transaction.isUserEvent(`redo`))
      return EMPTY
    if (!transaction.docChanged && !transaction.effects.length && !transaction.selection)
      return value
    let { segments, hunks, scope, tapped } = value
    if (transaction.docChanged) {
      if (!transaction.annotation(aiRevisionTransaction))
        hunks = dropTouched(hunks, transaction)
      segments = segments.map(transaction.changes)
      hunks = hunks.map(transaction.changes)
      scope = scope && { from: transaction.changes.mapPos(scope.from, -1), to: transaction.changes.mapPos(scope.to, 1) }
      tapped = null
    }
    // 用户移动了光标或选区：收起弹出的卡片（点按和键盘跳转自己的事务带着 tapCardEffect，不受影响）
    if (transaction.selection && !transaction.effects.some(effect => effect.is(tapCardEffect)))
      tapped = null
    for (const effect of transaction.effects) {
      if (effect.is(clearRevisionEffect)) {
        segments = Decoration.none
        hunks = Decoration.none
        tapped = null
        if (!effect.value.keepScope)
          scope = null
      }
      else if (effect.is(setScopeEffect)) {
        scope = effect.value
      }
      else if (effect.is(removeHunkEffect)) {
        const id = effect.value
        hunks = hunks.update({ filter: (_from, _to, deco) => deco.spec.hunkId !== id })
      }
      else if (effect.is(patchRevisionEffect)) {
        const removed = new Set(effect.value.removeSegments)
        segments = segments.update({
          filter: (_from, _to, deco) => !removed.has(deco.spec.segmentId),
          add: effect.value.segments.filter(item => item.to > item.from).map(item => segmentMark(item.id).range(item.from, item.to)),
          sort: true,
        })
        hunks = hunks.update({
          filter: (_from, _to, deco) => !removed.has(deco.spec.segmentId),
          add: effect.value.hunks.filter(item => item.to > item.from).map(item => hunkMark(item).range(item.from, item.to)),
          sort: true,
        })
      }
      else if (effect.is(tapCardEffect)) {
        tapped = effect.value
      }
    }
    scope = clampScope(scope, transaction.newDoc.length)
    const sameScope = scope === value.scope || (scope !== null && value.scope !== null && scope.from === value.scope.from && scope.to === value.scope.to)
    if (segments === value.segments && hunks === value.hunks && tapped === value.tapped && sameScope)
      return value
    return { segments, hunks, scope, tapped }
  },
  provide: field => EditorView.decorations.from(field, value => value.hunks),
})

function collect(set: DecorationSet) {
  const list: Array<{ from: number, to: number, spec: Record<string, unknown> }> = []
  const cursor = set.iter()
  while (cursor.value) {
    if (cursor.to > cursor.from)
      list.push({ from: cursor.from, to: cursor.to, spec: cursor.value.spec as Record<string, unknown> })
    cursor.next()
  }
  return list
}

export function readRevision(state: EditorState): { segments: RevisionRange[], hunks: HunkRange[], scope: RevisionScope | null } {
  const value = state.field(revisionField, false) ?? EMPTY
  return {
    segments: collect(value.segments).map(item => ({ id: item.spec.segmentId as number, from: item.from, to: item.to })),
    hunks: collect(value.hunks).map(item => ({ id: item.spec.hunkId as number, segmentId: item.spec.segmentId as number, from: item.from, to: item.to })),
    scope: value.scope,
  }
}

export function hunkAt(state: EditorState, pos: number): HunkRange | null {
  return readRevision(state).hunks.find(hunk => hunk.from <= pos && pos <= hunk.to) ?? null
}

/** 原句卡片由界面层提供（它知道原句是什么、还原调谁） */
export type RevisionCardFactory = (hunkId: number) => HTMLElement | null
let cardFactory: RevisionCardFactory | null = null
export function setRevisionCardFactory(factory: RevisionCardFactory | null) {
  cardFactory = factory
}

type RevisionListener = (state: EditorState) => void
const listeners = new Set<RevisionListener>()
/** 修订记录变化（写入、还原、手改接受、撤销清空）时通知；返回取消订阅的函数 */
export function onRevisionChange(listener: RevisionListener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const revisionListener = EditorView.updateListener.of((update) => {
  if (update.startState.field(revisionField, false) === update.state.field(revisionField, false))
    return
  for (const listener of listeners)
    listener(update.state)
})

export interface CardPlacementInput {
  /** 该处第一行的顶部（视口坐标） */
  lineTop: number
  /** 编辑区右边缘 */
  editorRight: number
  cardWidth: number
  cardHeight: number
  viewportWidth: number
  viewportHeight: number
}

/**
 * 原句卡片放在编辑区右侧、顶部对齐该处第一行，不挡住上面的文章。
 * 编辑区右边放不下（要留 16px 余量）返回 null，卡片保持 CodeMirror 默认的位置（该处上方）。
 * 底边超出视口时上提，离视口底部留 8px；顶部不小于 8px。
 */
export function placeCardBeside(input: CardPlacementInput): { left: number, top: number } | null {
  const { lineTop, editorRight, cardWidth, cardHeight, viewportWidth, viewportHeight } = input
  if (viewportWidth - editorRight < cardWidth + 16)
    return null
  const top = Math.max(8, Math.min(lineTop, viewportHeight - 8 - cardHeight))
  return { left: editorRight + 8, top }
}

/**
 * CodeMirror 把卡片放好之后再微调（在它的 write 阶段里被调用）：先清掉上一次的位移，再量出卡片的默认位置，平移到目标位置。
 * 用 transform，不和它设的 top/left 打架。
 * 这个阶段禁止读编辑器布局（coordsAtPos 之类会抛错），所以只读 DOM 和缓存值：
 * 该处第一行的顶部由卡片自己的位置推算——卡片在上方时底边就在那里，被翻到下方时顶边在那一行下面。
 */
export function placeBeside(view: EditorView, cardDom: HTMLElement) {
  // 悬停卡片被 CodeMirror 包在 .cm-tooltip-hover 里，边框和底色在外层：要移动的是最外层的 .cm-tooltip，不是里面的卡片
  const dom = cardDom.closest<HTMLElement>(`.cm-tooltip`) ?? cardDom
  dom.style.transform = ``
  const card = dom.getBoundingClientRect()
  let lineTop: number
  if (dom.classList.contains(`cm-tooltip-above`))
    lineTop = card.bottom
  else if (dom.classList.contains(`cm-tooltip-below`))
    lineTop = card.top - (view.defaultLineHeight || 16)
  else
    return
  const target = placeCardBeside({
    lineTop,
    editorRight: view.dom.getBoundingClientRect().right,
    cardWidth: card.width,
    cardHeight: card.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  })
  if (target)
    dom.style.transform = `translate(${target.left - card.left}px, ${target.top - card.top}px)`
}

function cardTooltip(hunk: HunkRange): Tooltip | null {
  const dom = cardFactory?.(hunk.id)
  return dom
    ? {
        pos: hunk.from,
        end: hunk.to,
        above: true,
        create: view => ({ dom, positioned: () => placeBeside(view, dom) }),
      }
    : null
}

/** 弹出某一处的原句卡片（键盘跳转到改动处后用，不依赖悬停和触屏） */
export function showHunkCard(view: EditorView, hunkId: number) {
  view.dispatch({ effects: tapCardEffect.of(hunkId) })
}

/** 触屏（没有悬停）：只走点按路径，悬停路径不出卡片，免得同时出两张 */
export function isTouchOnly() {
  return typeof window.matchMedia === `function` && window.matchMedia(`(hover: none)`).matches
}

const revisionHover = hoverTooltip((view, pos) => {
  if (isTouchOnly())
    return null
  const hunk = hunkAt(view.state, pos)
  return hunk ? cardTooltip(hunk) : null
}, { hoverTime: 250, hideOnChange: true })

/** pos 是点中的文档位置：一处可能跨好几段，界面要靠它找到点的是哪一段 */
export type HunkActivateHandler = (hunkId: number, pos: number) => void
let activateHandler: HunkActivateHandler | null = null
/** 点击编辑器里的改动处时通知界面（对照栏据此定位到对应的行）；不论是不是触屏 */
export function setHunkActivateHandler(handler: HunkActivateHandler | null) {
  activateHandler = handler
}

/** 触屏没有悬停：点一下改动处弹出同一张卡片，点别处收起；任何设备点中改动处都会通知 activateHandler */
const revisionTap = EditorView.domEventHandlers({
  click(event, view) {
    const touch = isTouchOnly()
    // 非触屏且没有任何改动处：不必量坐标，普通编辑时的每次点击都走这里
    if (!touch && !view.state.field(revisionField, false)?.hunks.size)
      return false
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    const hunk = pos === null ? null : hunkAt(view.state, pos)
    if (hunk && pos !== null)
      activateHandler?.(hunk.id, pos)
    if (!touch)
      return false
    // 没有改动处、也没有卡片要收起：什么都不做（没有修订会话时不该多发事务）
    if (!hunk && view.state.field(revisionField, false)?.tapped == null)
      return false
    view.dispatch({ effects: tapCardEffect.of(hunk?.id ?? null) })
    return false
  },
})

const tappedCard = showTooltip.compute([revisionField], (state) => {
  const id = state.field(revisionField).tapped
  if (id === null)
    return null
  const hunk = readRevision(state).hunks.find(item => item.id === id)
  return hunk ? cardTooltip(hunk) : null
})

const revisionTheme = EditorView.baseTheme({
  // 颜色取墨笔令牌（浅色、深色各一套，见 assets/tokens.css 的 --mobi-mark）
  '.cm-ai-revision': { backgroundColor: `var(--mobi-mark)`, borderRadius: `2px` },
})

/** 只有状态和变化通知，没有界面；测试用 */
export function aiRevisionCore(): Extension {
  return [revisionField, revisionListener]
}

/** 编辑器里用的完整扩展：状态、高亮、行内标注、悬停卡片、触屏点按卡片 */
export function aiRevision(): Extension {
  return [aiRevisionCore(), aiInlineDiff(), revisionHover, revisionTap, tappedCard, revisionTheme]
}
