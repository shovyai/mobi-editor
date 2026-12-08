import { EditorState, StateEffect } from '@codemirror/state'
import { EditorView, tooltips } from '@codemirror/view'
import { undoAction } from '@mobi/shared/editor'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  aiRevision,
  aiRevisionCore,
  aiRevisionTransaction,
  clearRevisionEffect,
  hunkAt,
  isTouchOnly,
  onRevisionChange,
  patchRevisionEffect,
  placeBeside,
  placeCardBeside,
  readRevision,
  removeHunkEffect,
  revisionField,
  setRevisionCardFactory,
  setScopeEffect,
  showHunkCard,
} from '@/utils/ai/revision-field'
import { editorHistory } from '../packages/shared/src/editor/history-join'

// 「甲。乙改。」里「乙改。」是一处：2..5
const doc = `甲。乙改。\n\n丙。`

function start() {
  const state = EditorState.create({ doc, extensions: [revisionField, editorHistory()] })
  return state.update({
    effects: patchRevisionEffect.of({ removeSegments: [], segments: [{ id: 1, from: 0, to: 5 }], hunks: [{ id: 2, segmentId: 1, from: 2, to: 5 }] }),
  }).state
}

describe(`修订记录`, () => {
  it(`写入后读得到段和处`, () => {
    expect(readRevision(start())).toEqual({
      segments: [{ id: 1, from: 0, to: 5 }],
      hunks: [{ id: 2, segmentId: 1, from: 2, to: 5 }],
      scope: null,
    })
  })

  it(`前面打字，位置跟着后移`, () => {
    const state = start().update({ changes: { from: 0, insert: `前` } }).state
    expect(readRevision(state).hunks).toEqual([{ id: 2, segmentId: 1, from: 3, to: 6 }])
  })

  it(`用户改动落在一处中间：这一处算接受，高亮去掉，段还在`, () => {
    const state = start().update({ changes: { from: 3, insert: `又` } }).state
    expect(readRevision(state).hunks).toEqual([])
    expect(readRevision(state).segments).toHaveLength(1)
  })

  it(`用户删掉一处里的字也算接受`, () => {
    expect(readRevision(start().update({ changes: { from: 2, to: 3 } }).state).hunks).toEqual([])
  })

  it(`紧贴着一处的开头或结尾打字，不算碰到它`, () => {
    expect(readRevision(start().update({ changes: { from: 5, insert: `尾` } }).state).hunks).toEqual([{ id: 2, segmentId: 1, from: 2, to: 5 }])
    expect(readRevision(start().update({ changes: { from: 2, insert: `头` } }).state).hunks).toEqual([{ id: 2, segmentId: 1, from: 3, to: 6 }])
  })

  it(`墨笔自己发出的修改不算用户手改`, () => {
    const state = start().update({ changes: { from: 3, insert: `又` }, annotations: aiRevisionTransaction.of(true) }).state
    expect(readRevision(state).hunks).toHaveLength(1)
  })

  it(`撤销或重做：整个记录清空`, () => {
    const edited = start().update({ changes: { from: 0, insert: `前` } }).state
    expect(readRevision(edited.update({ changes: { from: 0, to: 1 }, userEvent: `undo` }).state)).toEqual({ segments: [], hunks: [], scope: null })
    expect(readRevision(edited.update({ changes: { from: 0, to: 1 }, userEvent: `redo` }).state).hunks).toEqual([])
  })

  it(`removeHunk 只去掉这一处`, () => {
    expect(readRevision(start().update({ effects: removeHunkEffect.of(2) }).state).hunks).toEqual([])
  })

  it(`patch 先删掉旧段和段里的处，再加上新的`, () => {
    const state = start().update({
      effects: patchRevisionEffect.of({ removeSegments: [1], segments: [{ id: 3, from: 7, to: 9 }], hunks: [{ id: 4, segmentId: 3, from: 7, to: 9 }] }),
    }).state
    expect(readRevision(state)).toMatchObject({ segments: [{ id: 3, from: 7, to: 9 }], hunks: [{ id: 4, segmentId: 3, from: 7, to: 9 }] })
  })

  it(`范围随正文移动；clear 可以保留范围`, () => {
    const scoped = start().update({ effects: setScopeEffect.of({ from: 0, to: 5 }) }).state
    expect(readRevision(scoped.update({ changes: { from: 5, insert: `尾` } }).state).scope).toEqual({ from: 0, to: 6 })
    expect(readRevision(scoped.update({ effects: clearRevisionEffect.of({ keepScope: true }) }).state)).toEqual({ segments: [], hunks: [], scope: { from: 0, to: 5 } })
    expect(readRevision(scoped.update({ effects: clearRevisionEffect.of({ keepScope: false }) }).state).scope).toBeNull()
  })

  it(`范围按文档长度收拢：越界的范围读出来是合法区间，之后改动不抛错`, () => {
    const state = EditorState.create({ doc: `一二三四五六七八九十一二三四五六`, extensions: [revisionField] })
    const next = state.update({ effects: setScopeEffect.of({ from: 88, to: 8 }) }).state
    const scope = readRevision(next).scope!
    expect(scope.from).toBeGreaterThanOrEqual(0)
    expect(scope.from).toBeLessThanOrEqual(scope.to)
    expect(scope.to).toBeLessThanOrEqual(next.doc.length)
    expect(() => next.update({ changes: { from: 0, insert: `x` } })).not.toThrow()
    expect(() => next.update({ changes: { from: 0, to: next.doc.length } })).not.toThrow()
  })

  it(`hunkAt 找到位置所在的处`, () => {
    const state = start()
    expect(hunkAt(state, 3)?.id).toBe(2)
    expect(hunkAt(state, 5)?.id).toBe(2)
    expect(hunkAt(state, 1)).toBeNull()
  })
})

const patchStart = patchRevisionEffect.of({ removeSegments: [], segments: [{ id: 1, from: 0, to: 5 }], hunks: [{ id: 2, segmentId: 1, from: 2, to: 5 }] })

describe(`修订记录：无变化时不通知`, () => {
  it(`无记录时普通打字，字段还是同一个对象`, () => {
    const state = EditorState.create({ doc, extensions: [revisionField] })
    const before = state.field(revisionField)
    expect(state.update({ changes: { from: 0, insert: `前` } }).state.field(revisionField)).toBe(before)
    expect(state.update({ effects: StateEffect.define<number>().of(1) }).state.field(revisionField)).toBe(before)
  })

  it(`无记录时只有范围的话，打字让范围移动才产生新对象`, () => {
    const state = EditorState.create({ doc, extensions: [revisionField] }).update({ effects: setScopeEffect.of({ from: 3, to: 5 }) }).state
    const before = state.field(revisionField)
    expect(state.update({ changes: { from: 7, insert: `后` } }).state.field(revisionField)).toBe(before)
    expect(state.update({ changes: { from: 0, insert: `前` } }).state.field(revisionField)).not.toBe(before)
  })

  it(`无记录时，监听器不会被无关事务惊动；有记录后位置移动才通知`, () => {
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [aiRevisionCore()] }) })
    const listener = vi.fn()
    const off = onRevisionChange(listener)
    view.dispatch({ effects: StateEffect.define<number>().of(1) })
    view.dispatch({ changes: { from: 0, insert: `前` } })
    view.dispatch({ effects: EditorView.scrollIntoView(0) })
    expect(listener).toHaveBeenCalledTimes(0)
    view.dispatch({
      effects: patchRevisionEffect.of({ removeSegments: [], segments: [{ id: 1, from: 1, to: 6 }], hunks: [{ id: 2, segmentId: 1, from: 3, to: 6 }] }),
    })
    expect(listener).toHaveBeenCalledTimes(1)
    view.dispatch({ changes: { from: 0, insert: `前` } })
    expect(listener).toHaveBeenCalledTimes(2)
    off()
    view.destroy()
  })
})

describe(`修订记录：同一事务与撤销`, () => {
  it(`同一事务里替换文字并重新登记，新坐标不会被二次映射`, () => {
    const state = EditorState.create({ doc, extensions: [revisionField] }).update({ effects: patchStart }).state
    const next = state.update({
      changes: { from: 2, to: 5, insert: `乙改写得更长。` },
      annotations: aiRevisionTransaction.of(true),
      effects: patchRevisionEffect.of({ removeSegments: [1], segments: [{ id: 3, from: 0, to: 9 }], hunks: [{ id: 4, segmentId: 3, from: 2, to: 9 }] }),
    }).state
    expect(readRevision(next)).toEqual({
      segments: [{ id: 3, from: 0, to: 9 }],
      hunks: [{ id: 4, segmentId: 3, from: 2, to: 9 }],
      scope: null,
    })
  })

  it(`真实撤销：记录清空，监听器被通知`, () => {
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [aiRevisionCore(), editorHistory()] }) })
    view.dispatch({
      changes: { from: 2, to: 5, insert: `乙改写得更长。` },
      annotations: aiRevisionTransaction.of(true),
      effects: patchRevisionEffect.of({ removeSegments: [], segments: [{ id: 3, from: 0, to: 9 }], hunks: [{ id: 4, segmentId: 3, from: 2, to: 9 }] }),
    })
    expect(readRevision(view.state).hunks).toHaveLength(1)
    const listener = vi.fn()
    const off = onRevisionChange(listener)
    expect(undoAction(view)).toBe(true)
    expect(view.state.doc.toString()).toBe(doc)
    expect(readRevision(view.state)).toEqual({ segments: [], hunks: [], scope: null })
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    view.destroy()
  })
})

describe(`原句卡片的位置：placeCardBeside`, () => {
  const base = { lineTop: 120, editorRight: 600, cardWidth: 240, cardHeight: 90, viewportWidth: 1000, viewportHeight: 700 }

  it(`右边有空间：贴着编辑区右边缘（留 8px），顶部对齐第一行`, () => {
    expect(placeCardBeside(base)).toEqual({ left: 608, top: 120 })
  })

  it(`右边放不下（要留 16px 余量）：返回 null，保持默认位置`, () => {
    expect(placeCardBeside({ ...base, viewportWidth: 600 + 240 + 15 })).toBeNull()
    expect(placeCardBeside({ ...base, viewportWidth: 600 + 240 + 16 })).toEqual({ left: 608, top: 120 })
  })

  it(`底边超出视口：上提到底边离视口底部 8px`, () => {
    expect(placeCardBeside({ ...base, lineTop: 650 })).toEqual({ left: 608, top: 700 - 8 - 90 })
  })

  it(`顶部不得小于 8px，卡片比视口还高时也不会跑到上面去`, () => {
    expect(placeCardBeside({ ...base, lineTop: -30 })).toEqual({ left: 608, top: 8 })
    expect(placeCardBeside({ ...base, lineTop: 300, cardHeight: 900 })).toEqual({ left: 608, top: 8 })
  })
})

describe(`修订记录：完整扩展里的卡片`, () => {
  const originalMatchMedia = window.matchMedia
  let view: EditorView | null = null

  function stubHoverNone(matches: boolean) {
    const noop = () => {}
    // CodeMirror 自己也会用 matchMedia（打印查询），要带上监听接口
    window.matchMedia = ((query: string) => ({
      matches: matches && query === `(hover: none)`,
      media: query,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
    })) as unknown as typeof window.matchMedia
  }

  function mount() {
    const mounted = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc, extensions: [aiRevision(), editorHistory()] }),
    })
    mounted.dispatch({ effects: patchStart })
    view = mounted
    return mounted
  }

  function stubPointer(target: EditorView, pos: number) {
    target.posAtCoords = (() => pos) as unknown as typeof target.posAtCoords
    target.coordsAtPos = (() => ({ left: 10, right: 10, top: 10, bottom: 10 })) as unknown as typeof target.coordsAtPos
  }

  function hover(target: EditorView) {
    target.contentDOM.dispatchEvent(new MouseEvent(`mousemove`, { bubbles: true, clientX: 10, clientY: 10 }))
  }

  afterEach(() => {
    view?.destroy()
    view = null
    window.matchMedia = originalMatchMedia
    setRevisionCardFactory(null)
  })

  it(`isTouchOnly 跟着 (hover: none) 走；没有 matchMedia 时当作非触屏`, () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia
    expect(isTouchOnly()).toBe(false)
    stubHoverNone(false)
    expect(isTouchOnly()).toBe(false)
    stubHoverNone(true)
    expect(isTouchOnly()).toBe(true)
  })

  it(`触屏：点改动处弹出卡片，点别处收起`, () => {
    stubHoverNone(true)
    const card = document.createElement(`div`)
    card.textContent = `原句卡片`
    setRevisionCardFactory(() => card)
    const target = mount()
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)

    stubPointer(target, 3)
    target.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true, clientX: 10, clientY: 10 }))
    const tooltips = target.dom.querySelectorAll(`.cm-tooltip`)
    expect(tooltips).toHaveLength(1)
    expect(tooltips[0].contains(card)).toBe(true)

    stubPointer(target, 1)
    target.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true, clientX: 10, clientY: 10 }))
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)
  })

  it(`showHunkCard：键盘选中改动处后，直接弹出该处的原句卡片（不依赖悬停和触屏）`, () => {
    stubHoverNone(false)
    const card = document.createElement(`div`)
    card.textContent = `原句卡片`
    setRevisionCardFactory(() => card)
    const target = mount()
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)
    target.dispatch({ selection: { anchor: 2, head: 5 } })
    showHunkCard(target, 2)
    const tooltips = target.dom.querySelectorAll(`.cm-tooltip`)
    expect(tooltips).toHaveLength(1)
    expect(tooltips[0].contains(card)).toBe(true)
  })

  it(`触屏：没有修订会话时点按不派发任何事务`, () => {
    stubHoverNone(true)
    const bare = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc, extensions: [aiRevision(), editorHistory()] }),
    })
    view = bare
    stubPointer(bare, 3)
    const dispatch = vi.spyOn(bare, `dispatch`)
    bare.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true, clientX: 10, clientY: 10 }))
    expect(dispatch).not.toHaveBeenCalled()
  })

  it(`选区变化时，收起已弹出的点按卡片`, () => {
    stubHoverNone(true)
    setRevisionCardFactory(() => document.createElement(`div`))
    const target = mount()
    stubPointer(target, 3)
    target.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true, clientX: 10, clientY: 10 }))
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(1)
    target.dispatch({ selection: { anchor: 0 } })
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)
  })

  /** 带固定尺寸桩的挂载：jsdom 没有布局，位置相关的几何量都要打桩 */
  function mountPlaced(options: { viewportWidth: number }) {
    // CodeMirror 的完整测量周期要用 Range 的几何方法，jsdom 没有实现
    const rangeProto = Range.prototype as unknown as { getClientRects?: () => unknown[], getBoundingClientRect?: () => unknown }
    rangeProto.getClientRects ??= () => []
    rangeProto.getBoundingClientRect ??= () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })
    window.innerWidth = options.viewportWidth
    window.innerHeight = 700
    const mounted = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc,
        extensions: [aiRevision(), editorHistory(), tooltips({ tooltipSpace: () => ({ left: 0, top: 0, right: options.viewportWidth, bottom: 700 }) })],
      }),
    })
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) })
    mounted.dom.getBoundingClientRect = () => rect(0, 0, 600, 700)
    mounted.scrollDOM.getBoundingClientRect = () => rect(0, 0, 600, 700)
    // 真实的 CodeMirror 在写阶段（writeMeasure，也就是调用 positioned 的地方）禁止读布局：这里照样抛错，读阶段才给坐标
    mounted.coordsAtPos = (() => {
      if (new Error(`stack`).stack?.includes(`writeMeasure`))
        throw new Error(`Reading the editor layout isn't allowed during an update`)
      return { left: 40, right: 80, top: 120, bottom: 140 }
    }) as unknown as typeof mounted.coordsAtPos
    mounted.dispatch({ effects: patchStart })
    view = mounted
    return mounted
  }

  function stubCard() {
    const card = document.createElement(`div`)
    // 带 cm-tooltip-above 的卡片，底边就是该处第一行的顶部（120）；卡片自己的顶部在 30
    card.getBoundingClientRect = () => ({ left: 0, top: 30, width: 240, height: 90, right: 240, bottom: 120, x: 0, y: 30, toJSON: () => ({}) })
    setRevisionCardFactory(() => card)
    return card
  }

  it(`点按卡片：右边有空间时移到编辑区右侧，顶部对齐第一行`, async () => {
    stubHoverNone(false)
    const card = stubCard()
    const target = mountPlaced({ viewportWidth: 1000 })
    showHunkCard(target, 2)
    await vi.waitFor(() => expect(card.style.transform).toBe(`translate(608px, 90px)`))
  })

  it(`点按卡片：右边放不下时不动，保持 CodeMirror 的默认位置`, async () => {
    stubHoverNone(false)
    const card = stubCard()
    const target = mountPlaced({ viewportWidth: 700 })
    showHunkCard(target, 2)
    // CodeMirror 先把卡片从视口外（-10000px）放到正常位置，说明测量和定位已经跑过
    await vi.waitFor(() => expect(card.style.top).not.toBe(``))
    await vi.waitFor(() => expect(card.style.top).not.toBe(`-10000px`))
    expect(card.style.transform).toBe(``)
  })

  describe(`placeBeside：只读卡片自己的位置，不读编辑器布局`, () => {
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) })

    function fakeView() {
      return {
        dom: { getBoundingClientRect: () => rect(0, 0, 600, 700) },
        defaultLineHeight: 20,
        coordsAtPos: () => {
          throw new Error(`Reading the editor layout isn't allowed during an update`)
        },
      } as unknown as EditorView
    }

    function tooltipEl(side: `above` | `below`, box: ReturnType<typeof rect>) {
      const el = document.createElement(`div`)
      el.className = `cm-tooltip cm-tooltip-${side}`
      el.getBoundingClientRect = () => box
      return el
    }

    it(`卡片在上方：第一行顶部 = 卡片底边`, () => {
      window.innerWidth = 1000
      window.innerHeight = 700
      const el = tooltipEl(`above`, rect(0, 30, 240, 90))
      placeBeside(fakeView(), el)
      expect(el.style.transform).toBe(`translate(608px, 90px)`)
    })

    it(`卡片被翻到下方：第一行顶部 = 卡片顶边 - 一行高`, () => {
      window.innerWidth = 1000
      window.innerHeight = 700
      const el = tooltipEl(`below`, rect(0, 160, 240, 90))
      placeBeside(fakeView(), el)
      expect(el.style.transform).toBe(`translate(608px, -20px)`)
    })

    it(`悬停卡片（外面包着 .cm-tooltip-hover）：移动的是最外层`, () => {
      window.innerWidth = 1000
      window.innerHeight = 700
      const wrapper = tooltipEl(`above`, rect(0, 30, 240, 90))
      wrapper.classList.add(`cm-tooltip-hover`)
      const section = document.createElement(`div`)
      section.className = `cm-tooltip-section`
      wrapper.appendChild(section)
      placeBeside(fakeView(), section)
      expect(wrapper.style.transform).toBe(`translate(608px, 90px)`)
      expect(section.style.transform).toBe(``)
    })

    it(`右边放不下：清掉上一次的位移，不再移动`, () => {
      window.innerWidth = 700
      window.innerHeight = 700
      const el = tooltipEl(`above`, rect(0, 30, 240, 90))
      el.style.transform = `translate(1px, 1px)`
      placeBeside(fakeView(), el)
      expect(el.style.transform).toBe(``)
    })
  })

  it(`桌面：悬停在改动处弹出卡片`, async () => {
    stubHoverNone(false)
    const card = document.createElement(`div`)
    setRevisionCardFactory(() => card)
    const target = mount()
    stubPointer(target, 3)
    hover(target)
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(1)
    expect(target.dom.querySelector(`.cm-tooltip`)?.contains(card)).toBe(true)
  })

  it(`触屏：悬停不弹卡片`, async () => {
    stubHoverNone(true)
    setRevisionCardFactory(() => document.createElement(`div`))
    const target = mount()
    stubPointer(target, 3)
    hover(target)
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)
  })

  it(`桌面：悬停卡片开着时，墨笔的写入（文档变化）把它关掉`, async () => {
    stubHoverNone(false)
    setRevisionCardFactory(() => document.createElement(`div`))
    const target = mount()
    stubPointer(target, 3)
    hover(target)
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(1)
    target.dispatch({
      changes: { from: 2, to: 5, insert: `乙` },
      annotations: aiRevisionTransaction.of(true),
      effects: removeHunkEffect.of(2),
    })
    expect(target.dom.querySelectorAll(`.cm-tooltip`)).toHaveLength(0)
  })
})
