import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { imageTransferDecorations, setFailedImageActions, setImageTransferStatus } from '../apps/web/src/utils/image-transfer-field'

function lineClasses(state: EditorState) {
  const found: Array<{ line: number, cls: string }> = []
  state.field(imageTransferDecorations).decorations.between(0, state.doc.length, (from, _to, value) => {
    const cls = (value.spec as { class?: string }).class
    if (cls)
      found.push({ line: state.doc.lineAt(from).number, cls })
  })
  return found
}

// 没挂到 DOM 上的视图也会排一次 rAF 量字体，jsdom 量不了；用完即销毁
const views: EditorView[] = []
afterEach(() => {
  views.splice(0).forEach(view => view.destroy())
  setFailedImageActions(null)
})

function mountView(doc: string) {
  const parent = document.createElement(`div`)
  document.body.append(parent)
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [imageTransferDecorations] }),
    parent,
  })
  views.push(view)
  return view
}

describe(`图片转存装饰`, () => {
  it(`转存中和没存好的图片所在行加对应样式，已存好不加`, () => {
    let state = EditorState.create({
      doc: `![](https://a.com/1.png)\n文字\n![](https://a.com/2.png)\n![](https://a.com/3.png)`,
      extensions: [imageTransferDecorations],
    })
    state = state.update({
      effects: setImageTransferStatus.of({
        'https://a.com/1.png': `pending`,
        'https://a.com/2.png': `failed`,
        'https://a.com/3.png': `done`,
      }),
    }).state
    expect(lineClasses(state)).toEqual([
      { line: 1, cls: `cm-image-transfer cm-image-transfer--pending` },
      { line: 3, cls: `cm-image-transfer cm-image-transfer--failed` },
    ])
  })

  it(`文档变化后按新内容重算`, () => {
    let state = EditorState.create({ doc: `![](https://a.com/1.png)`, extensions: [imageTransferDecorations] })
    state = state.update({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed` }) }).state
    state = state.update({ changes: { from: 0, insert: `新的一行\n` } }).state
    expect(lineClasses(state)).toEqual([{ line: 2, cls: `cm-image-transfer cm-image-transfer--failed` }])
  })

  it(`running 和 pending 一样显示为转存中`, () => {
    let state = EditorState.create({ doc: `![](https://a.com/1.png)`, extensions: [imageTransferDecorations] })
    state = state.update({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `running` }) }).state
    expect(lineClasses(state)).toEqual([{ line: 1, cls: `cm-image-transfer cm-image-transfer--pending` }])
  })

  it(`同一行有转存中和没存好两张图时，按没存好显示`, () => {
    let state = EditorState.create({
      doc: `![](https://a.com/1.png)![](https://a.com/2.png)`,
      extensions: [imageTransferDecorations],
    })
    state = state.update({
      effects: setImageTransferStatus.of({ 'https://a.com/1.png': `pending`, 'https://a.com/2.png': `failed` }),
    }).state
    expect(lineClasses(state)).toEqual([{ line: 1, cls: `cm-image-transfer cm-image-transfer--failed` }])
  })

  it(`代码块里的同一地址不加样式`, () => {
    let state = EditorState.create({
      doc: '```\n![](https://a.com/1.png)\n```',
      extensions: [imageTransferDecorations],
    })
    state = state.update({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed` }) }).state
    expect(lineClasses(state)).toEqual([])
  })

  it(`图片所在行被删掉后，样式跟着消失，不会贴到别的行`, () => {
    let state = EditorState.create({
      doc: `第一行\n![](https://a.com/1.png)\n第三行`,
      extensions: [imageTransferDecorations],
    })
    state = state.update({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed` }) }).state
    state = state.update({ changes: { from: 4, to: state.doc.line(2).to + 1, insert: `` } }).state
    expect(state.doc.toString()).toBe(`第一行\n第三行`)
    expect(lineClasses(state)).toEqual([])
  })

  it(`状态没有变化时保持同一个装饰集，不重建`, () => {
    let state = EditorState.create({ doc: `![](https://a.com/1.png)`, extensions: [imageTransferDecorations] })
    const effect = () => setImageTransferStatus.of({ 'https://a.com/1.png': `failed` })
    state = state.update({ effects: effect() }).state
    const before = state.field(imageTransferDecorations)
    state = state.update({ effects: effect() }).state
    expect(state.field(imageTransferDecorations)).toBe(before)
  })

  it(`状态里没有任何要显示的图时，不产生装饰`, () => {
    let state = EditorState.create({ doc: `![](https://a.com/1.png)`, extensions: [imageTransferDecorations] })
    state = state.update({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `done` }) }).state
    expect(lineClasses(state)).toEqual([])
  })
})

describe(`没存好的操作按钮`, () => {
  function setup() {
    const actions = {
      retry: vi.fn(),
      replace: vi.fn(),
      remove: vi.fn(),
      reason: vi.fn(() => `对方网站拒绝下载`),
    }
    setFailedImageActions(actions)
    const view = mountView(`![](https://a.com/1.png)\n![](https://a.com/2.png)`)
    view.dispatch({
      effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed`, 'https://a.com/2.png': `pending` }),
    })
    return { actions, view }
  }

  it(`没存好的行末尾出现原因和三个带名字的按钮，转存中的行没有`, () => {
    const { view } = setup()
    const groups = view.dom.querySelectorAll(`.cm-image-transfer-actions`)
    expect(groups).toHaveLength(1)
    expect(groups[0].querySelector(`.cm-image-transfer-actions__reason`)?.textContent).toBe(`对方网站拒绝下载`)
    const buttons = [...groups[0].querySelectorAll(`button`)]
    expect(buttons.map(button => button.textContent)).toEqual([`重试`, `换一张`, `删除`])
    expect(buttons.every(button => button.type === `button`)).toBe(true)
    // 屏幕阅读器读到的名字要说清是哪个操作、对哪张图
    expect(buttons.map(button => button.getAttribute(`aria-label`))).toEqual([`重试保存这张图片`, `换一张图片`, `删除这张图片`])
  })

  it(`点按钮把对应图片地址交给对应处理函数`, () => {
    const { actions, view } = setup()
    const [retry, replace, remove] = [...view.dom.querySelectorAll<HTMLButtonElement>(`.cm-image-transfer-actions button`)]
    retry.click()
    replace.click()
    remove.click()
    expect(actions.retry).toHaveBeenCalledWith(`https://a.com/1.png`)
    expect(actions.replace).toHaveBeenCalledWith(`https://a.com/1.png`)
    expect(actions.remove).toHaveBeenCalledWith(`https://a.com/1.png`)
  })

  it(`按钮的 mousedown 不抢编辑器的光标`, () => {
    const { view } = setup()
    const button = view.dom.querySelector<HTMLButtonElement>(`.cm-image-transfer-actions button`)!
    const event = new MouseEvent(`mousedown`, { bubbles: true, cancelable: true })
    button.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it(`键盘触发的点击（detail 为 0）后，焦点交回编辑器；鼠标点击不动焦点`, () => {
    const { view } = setup()
    const focus = vi.spyOn(view, `focus`)
    const [retry] = [...view.dom.querySelectorAll<HTMLButtonElement>(`.cm-image-transfer-actions button`)]
    retry.dispatchEvent(new MouseEvent(`click`, { bubbles: true, detail: 1 }))
    expect(focus).not.toHaveBeenCalled()
    retry.dispatchEvent(new MouseEvent(`click`, { bubbles: true, detail: 0 }))
    expect(focus).toHaveBeenCalledTimes(1)
  })

  it(`「换一张」会弹出文件选择，焦点留着，键盘触发也不抢回编辑器`, () => {
    const { view } = setup()
    const focus = vi.spyOn(view, `focus`)
    const replace = view.dom.querySelectorAll<HTMLButtonElement>(`.cm-image-transfer-actions button`)[1]
    replace.dispatchEvent(new MouseEvent(`click`, { bubbles: true, detail: 0 }))
    expect(focus).not.toHaveBeenCalled()
  })

  it(`setFailedImageActions 返回的清理函数只清自己这一组，已经换成新的就不动`, () => {
    const first = { retry: vi.fn(), replace: vi.fn(), remove: vi.fn(), reason: () => `a` }
    const second = { retry: vi.fn(), replace: vi.fn(), remove: vi.fn(), reason: () => `b` }
    const clearFirst = setFailedImageActions(first)
    setFailedImageActions(second)
    clearFirst()
    const view = mountView(`![](https://a.com/1.png)`)
    view.dispatch({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed` }) })
    expect(view.dom.querySelector(`.cm-image-transfer-actions__reason`)?.textContent).toBe(`b`)
  })

  it(`没有注入处理函数时不画按钮（只有行样式）`, () => {
    const view = mountView(`![](https://a.com/1.png)`)
    view.dispatch({ effects: setImageTransferStatus.of({ 'https://a.com/1.png': `failed` }) })
    expect(view.dom.querySelector(`.cm-image-transfer--failed`)).not.toBeNull()
    expect(view.dom.querySelector(`.cm-image-transfer-actions`)).toBeNull()
  })

  it(`处理函数被撤掉后，已经画出来的按钮点了也不会报错`, () => {
    const { actions, view } = setup()
    setFailedImageActions(null)
    view.dom.querySelector<HTMLButtonElement>(`.cm-image-transfer-actions button`)!.click()
    expect(actions.retry).not.toHaveBeenCalled()
  })
})
