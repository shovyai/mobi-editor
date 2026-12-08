import type { InlinePlan } from '@/utils/ai/inline-plans'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiInlineDiff, pickPlanAt, readInline, setInlineActions, setInlineViewEffect } from '@/utils/ai/inline-field'

const views: EditorView[] = []
afterEach(() => {
  setInlineActions(null)
  for (const view of views.splice(0))
    view.destroy()
})

function mount(doc: string) {
  const parent = document.createElement(`div`)
  document.body.appendChild(parent)
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions: [aiInlineDiff()] }) })
  views.push(view)
  return view
}

function plan(overrides: Partial<InlinePlan> & Pick<InlinePlan, `id` | `mode` | `from` | `to`>): InlinePlan {
  return { kind: overrides.mode === `added` ? `added` : overrides.mode === `removed` ? `removed` : `changed`, ins: [], dels: [], original: ``, changes: 0, ...overrides }
}

function show(view: EditorView, plans: InlinePlan[], selectedId: string | null = null, expanded: string[] = []) {
  view.dispatch({ effects: setInlineViewEffect.of({ plans, selectedId, expanded: new Set(expanded) }) })
}

const q = (view: EditorView, selector: string) => Array.from(view.dom.querySelectorAll<HTMLElement>(selector))
const text = (el: Element | undefined | null) => (el?.textContent ?? ``).replace(/\s+/g, ` `).trim()

describe(`行内标注：逐字`, () => {
  // 「先看成品」里「品」是新增，原文是「稿」
  const doc = `前文\n先看成品，再动手改`
  const chars = plan({ id: `a`, mode: `chars`, from: 3, to: 12, ins: [{ from: 6, to: 7 }], dels: [{ pos: 6, text: `稿` }], original: `先看成稿，再动手改`, changes: 1 })

  it(`新增的字带 cm-ai-ins，删掉的字以划线小块插在原位`, () => {
    const view = mount(doc)
    show(view, [chars])
    expect(q(view, `.cm-ai-ins`).map(text)).toEqual([`品`])
    expect(q(view, `.cm-ai-del`).map(text)).toEqual([`稿`])
    // 删掉的字不在文档里，文档文字不变
    expect(view.state.doc.toString()).toBe(doc)
    const line = q(view, `.cm-line`)[1]
    expect(line.textContent).toBe(`先看成稿品，再动手改`)
  })

  it(`有标注时内容区带 cm-ai-inline-on（用来盖掉整句黄底），没有时不带`, () => {
    const view = mount(doc)
    expect(view.contentDOM.classList.contains(`cm-ai-inline-on`)).toBe(false)
    show(view, [chars])
    expect(view.contentDOM.classList.contains(`cm-ai-inline-on`)).toBe(true)
    show(view, [])
    expect(view.contentDOM.classList.contains(`cm-ai-inline-on`)).toBe(false)
    expect(q(view, `.cm-ai-ins, .cm-ai-del`)).toHaveLength(0)
  })

  it(`文档前面打字：标注跟着位置走`, () => {
    const view = mount(doc)
    show(view, [chars])
    view.dispatch({ changes: { from: 0, insert: `新增的开头\n` } })
    expect(q(view, `.cm-ai-ins`).map(text)).toEqual([`品`])
    expect(q(view, `.cm-ai-del`).map(text)).toEqual([`稿`])
    expect(q(view, `.cm-line`)[2].textContent).toBe(`先看成稿品，再动手改`)
  })

  it(`readInline 读得到当前的计划、选中的行和展开的行`, () => {
    const view = mount(doc)
    show(view, [chars], `a`, [`a`])
    const state = readInline(view.state)
    expect(state.plans).toEqual([chars])
    expect(state.selectedId).toBe(`a`)
    expect(Array.from(state.expanded)).toEqual([`a`])
  })
})

describe(`行内标注：整段`, () => {
  const doc = `前文\n结尾常被忽略，不如回到读者最在意的问题上。`
  const whole = plan({ id: `w`, mode: `whole`, from: 3, to: doc.length, original: `最后，别忘了给文章留一个收尾。` })

  it(`重写的段整段加底色，行尾有「看原文」；点它通知界面切换展开`, () => {
    const view = mount(doc)
    const toggle = vi.fn()
    setInlineActions({ restore: vi.fn(), keep: vi.fn(), edit: vi.fn(), toggleOriginal: toggle, select: vi.fn() })
    show(view, [whole])
    expect(q(view, `.cm-ai-whole`).map(text)).toEqual([`结尾常被忽略，不如回到读者最在意的问题上。`])
    const button = q(view, `.cm-ai-original-toggle`)[0]
    expect(text(button)).toBe(`看原文`)
    button.click()
    expect(toggle).toHaveBeenCalledWith(`w`)
    expect(q(view, `.cm-ai-original`)).toHaveLength(0)
  })

  it(`展开后段下面出现原文块，按钮变成「收起原文」`, () => {
    const view = mount(doc)
    show(view, [whole], null, [`w`])
    expect(text(q(view, `.cm-ai-original-toggle`)[0])).toBe(`收起原文`)
    expect(text(q(view, `.cm-ai-original`)[0])).toContain(`最后，别忘了给文章留一个收尾。`)
  })
})

describe(`行内标注：新增和删除的段`, () => {
  const doc = `甲段\n\n新增的一段\n\n乙段`

  it(`新增的段整段标成新增`, () => {
    const view = mount(doc)
    show(view, [plan({ id: `n`, mode: `added`, from: 4, to: 9 })])
    expect(q(view, `.cm-ai-added`).map(text)).toEqual([`新增的一段`])
  })

  it(`删除的段在原位显示被删的文字，带「还原」；点它通知界面`, () => {
    const view = mount(doc)
    const restore = vi.fn()
    setInlineActions({ restore, keep: vi.fn(), edit: vi.fn(), toggleOriginal: vi.fn(), select: vi.fn() })
    show(view, [plan({ id: `d`, mode: `removed`, from: 2, to: 2, original: `被删的一段` })])
    const block = q(view, `.cm-ai-removed`)[0]
    expect(text(block)).toContain(`被删的一段`)
    const button = block.querySelector<HTMLElement>(`button`)!
    expect(text(button)).toBe(`还原`)
    button.click()
    expect(restore).toHaveBeenCalledWith(`d`)
    expect(view.state.doc.toString()).toBe(doc)
  })
})

describe(`行内标注：当前一处`, () => {
  const doc = `前文\n先看成品，再动手改\n\n后文`
  const chars = plan({ id: `a`, mode: `chars`, from: 3, to: 12, ins: [{ from: 6, to: 7 }], dels: [{ pos: 6, text: `稿` }], original: `先看成稿，再动手改`, changes: 1 })

  it(`选中的行加描边（cm-ai-focus），下面出现「还原 / 保留 / 编辑」和「改了 N 处词句」`, () => {
    const view = mount(doc)
    const actions = { restore: vi.fn(), keep: vi.fn(), edit: vi.fn(), toggleOriginal: vi.fn(), select: vi.fn() }
    setInlineActions(actions)
    show(view, [chars], `a`)
    expect(q(view, `.cm-ai-focus`)).toHaveLength(1)
    const bar = q(view, `.cm-ai-actions`)[0]
    expect(Array.from(bar.querySelectorAll(`button`), text)).toEqual([`还原`, `保留`, `编辑`])
    expect(text(bar.querySelector(`.cm-ai-actions__info`))).toBe(`改了 1 处词句`)
    const [restore, keep, edit] = Array.from(bar.querySelectorAll<HTMLElement>(`button`))
    restore.click()
    keep.click()
    edit.click()
    expect(actions.restore).toHaveBeenCalledWith(`a`)
    expect(actions.keep).toHaveBeenCalledWith(`a`)
    expect(actions.edit).toHaveBeenCalledWith(`a`)
  })

  it(`没选中任何行：没有描边也没有操作条`, () => {
    const view = mount(doc)
    show(view, [chars], null)
    expect(q(view, `.cm-ai-focus`)).toHaveLength(0)
    expect(q(view, `.cm-ai-actions`)).toHaveLength(0)
  })

  it(`整段改写的行选中后写「整段改写」；新增的行写「新增的段」`, () => {
    const whole = plan({ id: `w`, mode: `whole`, from: 3, to: 12, original: `旧` })
    const view = mount(doc)
    show(view, [whole], `w`)
    expect(text(q(view, `.cm-ai-actions__info`)[0])).toBe(`整段改写`)
    show(view, [plan({ id: `n`, mode: `added`, from: 3, to: 12 })], `n`)
    expect(text(q(view, `.cm-ai-actions__info`)[0])).toBe(`新增的段`)
  })

  it(`多行的段每一行都有描边`, () => {
    const multi = `前\n第一行\n第二行\n后`
    const view = mount(multi)
    show(view, [plan({ id: `m`, mode: `whole`, from: 2, to: 9, original: `旧` })], `m`)
    expect(q(view, `.cm-ai-focus`)).toHaveLength(2)
  })
})

describe(`行内标注：点正文选中这一处`, () => {
  const doc = `前文\n先看成品，再动手改\n\n后文`
  const chars = plan({ id: `a`, mode: `chars`, from: 3, to: 12, ins: [{ from: 6, to: 7 }], dels: [{ pos: 6, text: `稿` }], original: `x`, changes: 1 })

  it(`没有计划时点击不通知（普通编辑不受影响）`, () => {
    const view = mount(doc)
    const select = vi.fn()
    setInlineActions({ restore: vi.fn(), keep: vi.fn(), edit: vi.fn(), toggleOriginal: vi.fn(), select })
    view.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    expect(select).not.toHaveBeenCalled()
  })

  it(`pickPlanAt：光标落在某一处的区间里（含两端）就是它，落在外面是 null`, () => {
    const second = plan({ id: `b`, mode: `added`, from: 14, to: 16 })
    expect(pickPlanAt([chars, second], 3)?.id).toBe(`a`)
    expect(pickPlanAt([chars, second], 12)?.id).toBe(`a`)
    expect(pickPlanAt([chars, second], 15)?.id).toBe(`b`)
    expect(pickPlanAt([chars, second], 13)).toBeNull()
    expect(pickPlanAt([], 3)).toBeNull()
  })
})
