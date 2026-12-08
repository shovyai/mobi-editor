import type { EditorView } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { EditorSelection } from '@codemirror/state'

export function handleListEnter(view: EditorView): boolean {
  const ranges = view.state.selection.ranges
  if (!ranges.every((range) => {
    if (!range.empty)
      return false
    const line = view.state.doc.lineAt(range.head)
    if (!/^[ \t]*(?:[-+*]|\d+[.)])[ \t]+(?:\[[ x]\][ \t]*)?$/iu.test(line.text))
      return false
    for (let node = syntaxTree(view.state).resolveInner(range.head, -1); node; node = node.parent!) {
      if (node.name === `FencedCode` || node.name === `CodeBlock`)
        return false
    }
    return true
  })) {
    return false
  }

  view.dispatch({
    ...view.state.changeByRange((range) => {
      const line = view.state.doc.lineAt(range.head)
      return { changes: { from: line.from, to: line.to, insert: `` }, range: EditorSelection.cursor(line.from) }
    }),
    userEvent: `delete.forward`,
  })
  return true
}
