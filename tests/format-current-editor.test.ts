import { history, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { formatCurrentEditor } from '@/utils/format-current-editor'

function deferred() {
  let resolve!: (value: string) => void
  const promise = new Promise<string>((done) => { resolve = done })
  return { promise, resolve }
}

describe(`格式化依赖加载期间保护编辑`, () => {
  it(`完成后正常应用，并允许撤销`, async () => {
    const view = new EditorView({ state: EditorState.create({ doc: `原文`, extensions: [history()] }) })
    try {
      expect(await formatCurrentEditor(() => view, async () => `排版后的原文`)).toBe(`排版后的原文`)
      expect(view.state.doc.toString()).toBe(`排版后的原文`)
      expect(undo(view)).toBe(true)
      expect(view.state.doc.toString()).toBe(`原文`)
    }
    finally { view.destroy() }
  })

  it(`等待依赖时继续输入，保留新输入并取消旧排版结果`, async () => {
    const view = new EditorView({ state: EditorState.create({ doc: `原文` }) })
    const pending = deferred()
    try {
      const result = formatCurrentEditor(() => view, () => pending.promise)
      view.dispatch({ changes: { from: 2, insert: `新输入` } })
      pending.resolve(`旧的排版结果`)
      expect(await result).toBeUndefined()
      expect(view.state.doc.toString()).toBe(`原文新输入`)
    }
    finally { view.destroy() }
  })

  it(`切换编辑器后，两个草稿都保持原文`, async () => {
    const first = new EditorView({ state: EditorState.create({ doc: `第一篇` }) })
    const next = new EditorView({ state: EditorState.create({ doc: `第二篇` }) })
    let active = first
    const pending = deferred()
    try {
      const result = formatCurrentEditor(() => active, () => pending.promise)
      active = next
      pending.resolve(`旧的排版结果`)
      expect(await result).toBeUndefined()
      expect(first.state.doc.toString()).toBe(`第一篇`)
      expect(next.state.doc.toString()).toBe(`第二篇`)
    }
    finally { first.destroy(); next.destroy() }
  })
  it(`同一编辑器切换到内容相同的草稿也取消旧请求`, async () => {
    const view = new EditorView({ state: EditorState.create({ doc: `相同正文` }) })
    let draftId = `first`
    const pending = deferred()
    try {
      const result = formatCurrentEditor(() => view, () => pending.promise, () => draftId)
      draftId = `next`
      pending.resolve(`旧结果`)
      expect(await result).toBeUndefined()
      expect(view.state.doc.toString()).toBe(`相同正文`)
    }
    finally { view.destroy() }
  })
})
