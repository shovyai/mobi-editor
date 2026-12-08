import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { shouldSyncPreviewFromEditorUpdate } from '@/utils/editor-preview-sync'

describe(`编辑区驱动预览定位`, () => {
  it(`写页点击长稿后的光标事务不会重新定位预览并拉动正文`, () => {
    const state = EditorState.create({ doc: Array.from({ length: 90 }, (_, i) => `第 ${i + 1} 段正文`).join(`\n\n`) })
    const transaction = state.update({ selection: { anchor: state.doc.line(160).from } })
    expect(shouldSyncPreviewFromEditorUpdate({
      selectionSet: Boolean(transaction.selection),
      docChanged: transaction.docChanged,
    }, `write`)).toBe(false)
  })

  it(`写页用方向键移动光标也不触发第二套预览定位`, () => {
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: true, docChanged: false }, `write`)).toBe(false)
  })

  it(`排版页保留光标定位预览，普通重绘不触发`, () => {
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: true, docChanged: false }, `layout`)).toBe(true)
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: false, docChanged: false }, `layout`)).toBe(false)
  })

  it(`鼠标或键盘只移动光标时同步预览`, () => {
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: true, docChanged: false })).toBe(true)
  })

  it(`组件替换造成整篇文档变化时保留预览滚动位置`, () => {
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: true, docChanged: true })).toBe(false)
    expect(shouldSyncPreviewFromEditorUpdate({ selectionSet: false, docChanged: true })).toBe(false)
  })
})
