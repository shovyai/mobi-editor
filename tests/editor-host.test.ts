import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'
import {
  attachOrReparentEditor,
  isLiveEditorHost,
  needsEditorHostReattach,
  reparentEditorDom,
  resolveLiveEditorHost,
} from '@/utils/editor-host'

function mountHost(id = `editor`) {
  const host = document.createElement(`div`)
  host.id = id
  document.body.appendChild(host)
  return host
}

function mountView(parent: HTMLElement, doc = `hello`) {
  return new EditorView({
    parent,
    state: EditorState.create({ doc }),
  })
}

describe(`编辑器宿主重建后重新挂载 CodeMirror`, () => {
  afterEach(() => {
    document.body.innerHTML = ``
  })

  it(`只认还在文档里的宿主，丢掉被分栏 key 拆掉的旧节点`, () => {
    const stale = mountHost(`stale`)
    const live = mountHost(`editor`)
    stale.remove()

    expect(isLiveEditorHost(stale)).toBe(false)
    expect(isLiveEditorHost(live)).toBe(true)
    expect(resolveLiveEditorHost(stale, live)).toBe(live)
    expect(resolveLiveEditorHost(live, null)).toBe(live)
  })

  it(`旧宿主被拆掉后，把已有 EditorView 挪到新 #editor，正文和光标还在`, () => {
    const oldHost = mountHost(`editor`)
    const view = mountView(oldHost, `## 验收稿`)
    view.dispatch({ selection: { anchor: 4 } })
    expect(oldHost.querySelector(`.cm-content`)).toBeTruthy()

    const newHost = document.createElement(`div`)
    newHost.id = `editor`
    document.body.appendChild(newHost)
    oldHost.remove()

    expect(oldHost.querySelector(`.cm-content`)).toBeTruthy()
    expect(newHost.children.length).toBe(0)
    expect(view.dom.isConnected).toBe(false)
    expect(needsEditorHostReattach(newHost, view.dom)).toBe(true)

    const host = resolveLiveEditorHost(oldHost, newHost)
    expect(host).toBe(newHost)

    let created = 0
    const action = attachOrReparentEditor(host!, view.dom, () => {
      created += 1
    })

    expect(action).toBe(`reparent`)
    expect(created).toBe(0)
    expect(newHost.contains(view.dom)).toBe(true)
    expect(newHost.querySelector(`.cm-content`)).toBeTruthy()
    expect(newHost.querySelector(`.cm-content`)?.textContent).toContain(`验收稿`)
    expect(view.state.doc.toString()).toBe(`## 验收稿`)
    expect(view.state.selection.main.anchor).toBe(4)
    view.destroy()
  })

  it(`已经挂在当前宿主上时不重建`, () => {
    const host = mountHost()
    const view = mountView(host, `keep`)
    expect(needsEditorHostReattach(host, view.dom)).toBe(false)
    expect(attachOrReparentEditor(host, view.dom, () => {
      throw new Error(`should not recreate`)
    })).toBe(`keep`)
    expect(host.querySelector(`.cm-content`)).toBeTruthy()
    view.destroy()
  })

  it(`没有现成 view 时才在新宿主上新建`, () => {
    const host = mountHost()
    let created = 0
    const action = attachOrReparentEditor(host, null, (next) => {
      created += 1
      next.appendChild(document.createElement(`div`)).className = `cm-content`
    })
    expect(action).toBe(`create`)
    expect(created).toBe(1)
    expect(host.querySelector(`.cm-content`)).toBeTruthy()
  })

  it(`reparentEditorDom 把节点从旧宿主移走`, () => {
    const from = mountHost(`from`)
    const to = mountHost(`to`)
    const node = document.createElement(`div`)
    node.className = `cm-editor`
    from.appendChild(node)
    reparentEditorDom(to, node)
    expect(to.contains(node)).toBe(true)
    expect(from.contains(node)).toBe(false)
  })
})
