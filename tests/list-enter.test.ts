import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { handleListEnter } from '../packages/shared/src/editor/list-enter'

function run(doc: string, heads: number[] = [doc.length]) {
  const view = new EditorView({ state: EditorState.create({ doc, selection: EditorSelection.create(heads.map(head => EditorSelection.cursor(head))), extensions: [EditorState.allowMultipleSelections.of(true)] }) })
  try {
    const handled = handleListEnter(view)
    return { handled, doc: view.state.doc.toString() }
  }
  finally { view.destroy() }
}

describe(`空列表回车`, () => {
  it.each([`- `, `+ `, `* `, `1. `, `12) `, `  - `, `- [ ] `])(`退出空项 %s`, (line) => {
    expect(run(`正文\n${line}`)).toEqual({ handled: true, doc: `正文\n` })
  })
  it.each([`- 正文`, `1. 正文`, `普通段落`])(`保留非空行 %s`, (line) => {
    expect(run(line)).toEqual({ handled: false, doc: line })
  })
  it(`多个光标一起退出空列表`, () => {
    expect(run(`- \n1. `, [2, 6])).toEqual({ handled: true, doc: `\n` })
  })
})
