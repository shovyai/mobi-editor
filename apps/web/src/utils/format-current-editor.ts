import type { EditorView } from '@codemirror/view'

interface FormattableEditor {
  readonly state: { readonly doc: { readonly length: number, toString: () => string } }
  dispatch: EditorView[`dispatch`]
}

/** Discard formatting results when the user edits or switches drafts while loading. */
export async function formatCurrentEditor(
  getEditor: () => FormattableEditor | null,
  format: (content: string) => Promise<string>,
  getDraftId: () => string = () => ``,
): Promise<string | undefined> {
  const view = getEditor()
  if (!view)
    return
  const draftId = getDraftId()
  const source = view.state.doc
  const formatted = await format(source.toString())
  if (getEditor() !== view || view.state.doc !== source || getDraftId() !== draftId)
    return
  view.dispatch({ changes: { from: 0, to: source.length, insert: formatted } })
  return formatted
}
