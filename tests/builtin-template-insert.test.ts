import type { BuiltinTemplate } from '@/utils/templates/types'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// pinia 和 vue 装在 apps/web 下；editor store 里的 defineStore / ref / toRaw 是自动导入的，测试里手动补上
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref, toRaw } = requireFromWeb(`vue`) as typeof import('vue')

const harness = vi.hoisted(() => ({
  currentPost: { id: `post-1`, content: `` } as { id: string, content: string } | null,
  updatePostContent: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock(`@/stores/post`, () => ({
  usePostStore: () => ({
    get currentPost() { return harness.currentPost },
    updatePostContent: harness.updatePostContent,
  }),
}))
vi.mock(`@/composables/useContentChangeConfirm`, () => ({ useContentChangeConfirm: () => ({ changeContent: vi.fn() }) }))
vi.mock(`@/composables/useThemeChange`, () => ({ useThemeChange: () => ({ themeChanged: vi.fn() }) }))
vi.mock(`@/utils/toast`, () => ({ toast: { success: harness.success, error: harness.error } }))

vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`toRaw`, toRaw)
const { useBuiltinTemplate } = await import(`@/composables/useBuiltinTemplate`)
const { useEditorStore } = await import(`@/stores/editor`)
const { buildTemplateContent } = await import(`@/utils/templates/build`)

const template: BuiltinTemplate = {
  id: `insert-sample`,
  name: `插入样例`,
  group: `industry`,
  tags: [],
  themeId: `default`,
  summary: `测试用`,
  parts: [`# 模板标题`, `模板正文`],
}
const content = buildTemplateContent(template)

let view: EditorView | null = null

function mount(doc: string, cursor: number) {
  view = new EditorView({
    state: EditorState.create({ doc, selection: { anchor: cursor } }),
    parent: document.body,
  })
  useEditorStore().editor = view
  return view
}

beforeEach(() => {
  setActivePinia(createPinia())
  harness.currentPost = { id: `post-1`, content: `` }
  harness.updatePostContent.mockClear()
  harness.success.mockClear()
  harness.error.mockClear()
})

afterEach(() => {
  view?.destroy()
  view = null
})

describe(`插入内置模板到光标处`, () => {
  it(`光标在文档末尾：与已有文字之间空一行`, () => {
    const editor = mount(`已有一行文字`, 6)
    expect(useBuiltinTemplate().insertTemplate(template)).toBe(true)
    expect(editor.state.doc.toString()).toBe(`已有一行文字\n\n${content}\n\n`)
    expect(harness.updatePostContent).toHaveBeenCalledWith(`post-1`, editor.state.doc.toString())
    expect(harness.success).toHaveBeenCalledOnce()
  })

  it(`光标在文档开头：模板结束后空一行再接原文`, () => {
    const editor = mount(`已有一行文字`, 0)
    expect(useBuiltinTemplate().insertTemplate(template)).toBe(true)
    expect(editor.state.doc.toString()).toBe(`${content}\n\n已有一行文字`)
  })

  it(`光标在文字中间：前后各空一行，不把文字粘在模板上`, () => {
    const editor = mount(`前半句后半句`, 3)
    expect(useBuiltinTemplate().insertTemplate(template)).toBe(true)
    expect(editor.state.doc.toString()).toBe(`前半句\n\n${content}\n\n后半句`)
  })

  it(`光标已在空行上时不重复补空行`, () => {
    const editor = mount(`第一段\n\n第二段`, 5)
    expect(useBuiltinTemplate().insertTemplate(template)).toBe(true)
    expect(editor.state.doc.toString()).toBe(`第一段\n\n${content}\n\n第二段`)
  })

  it(`编辑器还没挂载：返回 false，不改文章，弹错误提示`, () => {
    harness.currentPost = { id: `post-1`, content: `原文章` }
    expect(useEditorStore().editor).toBeNull()
    expect(useBuiltinTemplate().insertTemplate(template)).toBe(false)
    expect(harness.currentPost.content).toBe(`原文章`)
    expect(harness.updatePostContent).not.toHaveBeenCalled()
    expect(harness.success).not.toHaveBeenCalled()
    expect(harness.error).toHaveBeenCalledWith(`编辑器还没准备好，稍后再试。`)
  })
})
