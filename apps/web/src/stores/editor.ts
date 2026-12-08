import type { StateEffect } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { TextEdit } from '@/utils/ai/edits'
import { Annotation } from '@codemirror/state'
import { blockFieldEditSession, isolateHistory, redoAction, undoAction } from '@mobi/shared/editor'
import { formatDoc } from '@/utils'
import { planEdits } from '@/utils/ai/edits'
import { formatCurrentEditor } from '@/utils/format-current-editor'
import { usePostStore } from './post'

export const blockSelectionTransaction = Annotation.define<boolean>()

interface EditorMutationOptions {
  preserveBlockSelection?: boolean
  composeHistory?: boolean
}

interface ApplyEditsOptions {
  annotations?: Annotation<unknown>[]
  /** 根据实际写入的编辑生成同一事务里的 effects，位置用写入后的坐标 */
  effects?: (applied: TextEdit[]) => StateEffect<unknown>[]
}

/**
 * 编辑器 Store
 * 负责管理 CodeMirror 编辑器实例和基础操作
 */
export const useEditorStore = defineStore(`editor`, () => {
  // 内容编辑器实例
  const editor = ref<EditorView | null>(null)

  // 格式化文档
  const formatContent = () => formatCurrentEditor(() => editor.value, formatDoc, () => usePostStore().currentPostId)

  // 导入默认文档
  const importContent = (content: string, options: EditorMutationOptions = {}) => {
    if (!editor.value)
      return

    editor.value.dispatch({
      changes: { from: 0, to: editor.value.state.doc.length, insert: content },
      annotations: [isolateHistory.of(`full`), ...(options.preserveBlockSelection ? [blockSelectionTransaction.of(true)] : [])],
    })
  }

  // 清空内容
  const clearContent = () => {
    if (!editor.value)
      return

    editor.value.dispatch({
      changes: { from: 0, to: editor.value.state.doc.length, insert: `` },
    })
    toast.success(`内容已清空`)
  }

  // 获取当前内容
  const getContent = () => {
    return editor.value?.state.doc.toString() ?? ``
  }

  // 获取选中的文本
  const getSelection = () => {
    if (!editor.value)
      return ``

    const selection = editor.value.state.selection.main
    return editor.value.state.doc.sliceString(selection.from, selection.to)
  }

  // 替换选中的文本
  const replaceSelection = (text: string) => {
    if (!editor.value)
      return

    editor.value.dispatch(editor.value.state.replaceSelection(text))
  }

  // 在光标位置插入文本
  const insertAtCursor = (text: string) => {
    if (!editor.value)
      return

    const selection = editor.value.state.selection.main
    editor.value.dispatch({
      changes: { from: selection.from, to: selection.to, insert: text },
      selection: { anchor: selection.from + text.length },
    })
    editor.value.focus()
  }

  /**
   * 插入独立成段的内容，前后补足空行。
   *
   * CommonMark 的 HTML 块要遇到空行才结束。只垫一个换行的话，紧跟在板块后面的
   * 那一行 Markdown 会被吞进 HTML 块当原文输出，正文里就会冒出一行 `## 标题`。
   */
  const insertBlockAtCursor = (markup: string, options: EditorMutationOptions = {}) => {
    if (!editor.value)
      return

    const { state } = editor.value
    const { from, to } = state.selection.main
    const before = state.doc.sliceString(Math.max(0, from - 2), from)
    const after = state.doc.sliceString(to, Math.min(state.doc.length, to + 2))

    const countEdgeNewlines = (value: string, fromEnd: boolean) => {
      let count = 0
      while (count < 2 && count < value.length) {
        const char = fromEnd ? value[value.length - 1 - count] : value[count]
        if (char !== `\n`)
          break
        count += 1
      }
      return count
    }

    const leading = from === 0 ? `` : `\n`.repeat(2 - countEdgeNewlines(before, true))
    const trailing = `\n`.repeat(2 - countEdgeNewlines(after, false))
    const text = `${leading}${markup}${trailing}`

    editor.value.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + text.length },
      annotations: options.preserveBlockSelection ? blockSelectionTransaction.of(true) : undefined,
    })
    editor.value.focus()
    return { from: from + leading.length, to: from + leading.length + markup.length }
  }

  const replaceRange = (from: number, to: number, text: string, options: EditorMutationOptions = {}) => {
    if (!editor.value)
      return

    const annotations = [
      ...(options.preserveBlockSelection ? [blockSelectionTransaction.of(true)] : []),
      options.composeHistory ? blockFieldEditSession.of(true) : isolateHistory.of(`before`),
    ]

    editor.value.dispatch({
      changes: { from, to, insert: text },
      annotations,
    })
    return { from, to: from + text.length }
  }

  /**
   * 一次写入多处修改，整体算一步撤销。
   * 每处都会核对原文是否还是生成方案时的样子，变了的不写，返回给调用方提示。
   */
  const applyEdits = (edits: TextEdit[], options: ApplyEditsOptions = {}) => {
    const view = editor.value
    if (!view)
      return { applied: [] as TextEdit[], stale: edits }
    const { applicable, stale } = planEdits(view.state.doc.toString(), edits)
    if (applicable.length) {
      view.dispatch({
        changes: applicable.map(({ from, to, insert }) => ({ from, to, insert })),
        effects: options.effects?.(applicable) ?? [],
        annotations: [isolateHistory.of(`full`), ...(options.annotations ?? [])],
      })
    }
    return { applied: applicable, stale }
  }

  const insertBlockAtEnd = (markup: string, options: EditorMutationOptions = {}) => {
    if (!editor.value)
      return

    const end = editor.value.state.doc.length
    editor.value.dispatch({
      selection: { anchor: end },
    })
    return insertBlockAtCursor(markup, options)
  }

  const undoEdit = () => {
    const view = toRaw(editor.value) as EditorView | null
    if (view)
      undoAction(view)
  }

  const redoEdit = () => {
    const view = toRaw(editor.value) as EditorView | null
    if (view)
      redoAction(view)
  }

  return {
    editor,
    formatContent,
    importContent,
    clearContent,
    getContent,
    getSelection,
    replaceSelection,
    insertAtCursor,
    insertBlockAtCursor,
    insertBlockAtEnd,
    replaceRange,
    applyEdits,
    undoEdit,
    redoEdit,
  }
})
