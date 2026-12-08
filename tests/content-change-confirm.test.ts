import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { isolateHistory, undoAction } from '@mobi/shared/editor'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contentChangeRequest, settleContentChange, useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { editorHistory } from '../packages/shared/src/editor/history-join'

const harness = vi.hoisted(() => ({ view: null as EditorView | null, currentPostId: `one`, post: { title: `原标题`, titleManuallySet: true }, success: vi.fn(), info: vi.fn() }))
vi.mock(`@/stores/editor`, () => ({ useEditorStore: () => ({
  getContent: () => harness.view!.state.doc.toString(),
  undoEdit: () => undoAction(harness.view!),
}) }))
vi.mock(`@/stores/post`, () => ({ usePostStore: () => ({ get currentPostId() { return harness.currentPostId }, get currentPost() { return harness.post } }) }))
vi.mock(`@/utils/toast`, () => ({ toast: { success: harness.success, info: harness.info } }))

afterEach(() => { settleContentChange(false); harness.view?.destroy(); harness.view = null; harness.currentPostId = `one`; harness.success.mockClear(); harness.info.mockClear() })

const request = { title: `清空正文？`, description: `正文会被替换，可撤销。`, confirmLabel: `清空正文` }

describe(`正文替换确认与撤销`, () => {
  it(`取消确认保留正文`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    const apply = vi.fn()
    const pending = useContentChangeConfirm().changeContent(request, apply, `完成`)
    expect(contentChangeRequest.value?.title).toBe(request.title)
    settleContentChange(false)
    expect(await pending).toBe(false)
    expect(apply).not.toHaveBeenCalled()
    expect(harness.view.state.doc.toString()).toBe(`原正文`)
  })
  it(`确认后提示撤销，恢复真实编辑器正文和原标题`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    harness.post = { title: `原标题`, titleManuallySet: true }
    const pending = useContentChangeConfirm().changeContent(request, () => {
      harness.view!.dispatch({ changes: { from: 0, to: harness.view!.state.doc.length, insert: `# 新正文` }, annotations: isolateHistory.of(`full`) })
      harness.post.title = `新标题`
    }, `正文已替换`)
    settleContentChange(true)
    expect(await pending).toBe(true)
    expect(harness.view.state.doc.toString()).toBe(`# 新正文`)
    const action = harness.success.mock.calls[0]![1].action
    expect(action.label).toBe(`撤销`)
    await action.onClick()
    expect(harness.view.state.doc.toString()).toBe(`原正文`)
    expect(harness.post.title).toBe(`原标题`)
  })
  it(`确认期间切换稿子，不替换另一篇`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文` }) })
    const apply = vi.fn()
    const pending = useContentChangeConfirm().changeContent(request, apply, `完成`)
    harness.currentPostId = `two`
    settleContentChange(true)
    expect(await pending).toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })
  it(`正文继续修改后，旧提示不会撤销后续输入`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    const pending = useContentChangeConfirm().changeContent(request, () => {
      harness.view!.dispatch({ changes: { from: 0, to: 3, insert: `新正文` }, annotations: isolateHistory.of(`full`) })
    }, `完成`)
    settleContentChange(true)
    await pending
    harness.view.dispatch({ changes: { from: 3, insert: `继续写` } })
    await harness.success.mock.calls[0]![1].action.onClick()
    expect(harness.view.state.doc.toString()).toBe(`新正文继续写`)
    expect(harness.info).toHaveBeenCalledOnce()
  })
  it(`request 传 null 时不弹确认，直接写入，仍提供撤销`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    const result = await useContentChangeConfirm().changeContent(null, () => {
      harness.view!.dispatch({ changes: { from: 0, to: 3, insert: `新正文` }, annotations: isolateHistory.of(`full`) })
    }, `已写入`)
    expect(result).toBe(true)
    expect(contentChangeRequest.value).toBeNull()
    expect(harness.view.state.doc.toString()).toBe(`新正文`)
    await harness.success.mock.calls[0]![1].action.onClick()
    expect(harness.view.state.doc.toString()).toBe(`原正文`)
  })
  it(`successMessage 可以是函数，写入之后才生成文案`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    let applied = 0
    await useContentChangeConfirm().changeContent(null, () => {
      applied = 2
      harness.view!.dispatch({ changes: { from: 0, to: 3, insert: `新正文` }, annotations: isolateHistory.of(`full`) })
    }, () => `已应用 ${applied} 处`)
    expect(harness.success.mock.calls[0]![0]).toBe(`已应用 2 处`)
  })
  it(`successMessage 传 null 时照常写入，但不弹提示（调用方自己提供撤回入口）`, async () => {
    harness.view = new EditorView({ state: EditorState.create({ doc: `原正文`, extensions: [editorHistory()] }) })
    const result = await useContentChangeConfirm().changeContent(null, () => {
      harness.view!.dispatch({ changes: { from: 0, to: 3, insert: `新正文` } })
    }, null)
    expect(result).toBe(true)
    expect(harness.view.state.doc.toString()).toBe(`新正文`)
    expect(harness.success).not.toHaveBeenCalled()
  })
})
