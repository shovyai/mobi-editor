import type { EditorView as EditorViewType } from '@codemirror/view'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiInlineDiff, readInline } from '@/utils/ai/inline-field'
import { aiRevision, aiRevisionCore } from '@/utils/ai/revision-field'
import { editorHistory } from '../packages/shared/src/editor/history-join'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref, reactive, toRaw, effectScope, nextTick } = requireFromWeb(`vue`) as typeof import('vue')

const hoisted = vi.hoisted(() => ({
  config: { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` },
  post: { currentPostId: `one`, currentPost: null, updatePostContent: () => {} },
  ui: { isMobile: false },
}))
vi.mock(`@/stores/post`, () => ({ usePostStore: () => hoisted.post }))
vi.mock(`@/stores/ui`, () => ({ useUIStore: () => hoisted.ui }))
vi.mock(`@/utils/toast`, () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }))
vi.mock(`@/composables/useAiGate`, async importOriginal => ({
  ...(await importOriginal<typeof import('@/composables/useAiGate')>()),
  ensureAiReady: async () => hoisted.config,
}))
// 手机 / 桌面要能在测试中途切换并触发计算属性重算：换成响应式对象
hoisted.ui = reactive({ isMobile: false })
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`toRaw`, toRaw)

const wholeReplies = vi.fn<(chunk: string, system: string) => string>()
const WHOLE_MARKER = `待改写的正文：\n`
vi.stubGlobal(`fetch`, vi.fn(async (_url: string, init?: RequestInit) => {
  const messages = JSON.parse(init!.body as string).messages as Array<{ content: string }>
  const chunk = messages[1].content.slice(messages[1].content.indexOf(WHOLE_MARKER) + WHOLE_MARKER.length)
  return new Response(JSON.stringify({ choices: [{ message: { content: wholeReplies(chunk, messages[0].content) } }] }), { status: 200 })
}))

const { useEditorStore } = await import(`@/stores/editor`)
const { useAiRewrite } = await import(`@/composables/useAiRewrite`)
const { useAiInlineDiff } = await import(`@/composables/useAiInlineDiff`)

// 甲段轻改（逐字）；乙段整个重写；丙段删掉；末尾新增
const ORIGINAL = `# 标题\n\n先看成稿，再动手改。\n\n最后，别忘了给文章留一个收尾，不需要升华，只要把读者带回他最关心的那个问题。\n\n这一段会被整个删掉，内容和别的段完全不同。\n\n丁丁丁保持不变。`
const REVISED = `# 标题\n\n先看成品，再动手改。\n\n文章的收尾常被忽略，与其强行升华，不如把读者带回他最关心的那个问题，给出清晰的下一步行动。\n\n丁丁丁保持不变。\n\n全新增加的一段结尾内容。`

let view: EditorViewType | undefined
let ai: ReturnType<typeof useAiRewrite>
let scope: ReturnType<typeof effectScope> | undefined

function mount(doc: string) {
  view?.destroy()
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: [editorHistory(), aiRevisionCore(), aiInlineDiff()] }) })
  useEditorStore().editor = view
}
const inline = () => readInline(view!.state)

async function runWhole(doc: string, reply: string) {
  mount(doc)
  ai.settings.value.mode = `whole`
  wholeReplies.mockImplementation(() => reply)
  await ai.start(`fresh`)
  await nextTick()
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  hoisted.ui.isMobile = false
  mount(ORIGINAL)
  ai = useAiRewrite()
  ai.finish()
  ai.clearMessages()
  ai.settings.value = { presetId: `blunt`, intensity: `medium`, length: `keep`, extra: ``, mode: `whole`, allowDetail: true }
  wholeReplies.mockReset()
  scope?.stop()
  scope = effectScope()
  scope.run(() => useAiInlineDiff())
})

afterEach(() => {
  scope?.stop()
  scope = undefined
})

describe(`行内标注的界面层`, () => {
  it(`整篇会话、对照栏收起（行内）：编辑器里推进逐字、整段、新增、删除各一份计划`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    const plans = inline().plans
    expect(plans.map(plan => plan.mode).sort()).toEqual([`added`, `chars`, `removed`, `whole`])
    const chars = plans.find(plan => plan.mode === `chars`)!
    expect(view!.state.sliceDoc(chars.ins[0].from, chars.ins[0].to)).toBe(`品`)
    expect(chars.dels[0].text).toBe(`稿`)
  })

  it(`桌面对照栏开着（并排）、没有会话：不推计划；手机没有对照栏，一直推`, async () => {
    expect(inline().plans).toEqual([])
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(true)
    await nextTick()
    expect(inline().plans).toEqual([])

    ai.setCompareOpen(false)
    await nextTick()
    expect(inline().plans.length).toBeGreaterThan(0)
    // 手机没有对照栏：不管 compareOpen，整篇会话一直是行内，计划照常推
    hoisted.ui.isMobile = true
    ai.setCompareOpen(true)
    ai.selectRow(null)
    await nextTick()
    expect(inline().plans.length).toBeGreaterThan(0)
    hoisted.ui.isMobile = false
    ai.setCompareOpen(true)
    ai.selectRow(null)
    await nextTick()
    expect(inline().plans).toEqual([])
  })

  it(`会话结束（全部保留）后标注清空`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    expect(inline().plans.length).toBeGreaterThan(0)
    ai.finish()
    await nextTick()
    expect(inline().plans).toEqual([])
  })

  it(`选中的行（上一处 / 下一处、点正文）带进视图；整段改写的「看原文」展开状态也带进去`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    ai.stepReview(1)
    await nextTick()
    expect(inline().selectedId).toBe(ai.selectedRowId.value)
    expect(inline().selectedId).not.toBeNull()
    const whole = inline().plans.find(plan => plan.mode === `whole`)!
    expect(inline().expanded.has(whole.id)).toBe(false)
  })

  it(`还原一行后，那一行的标注消失，其余的还在`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    const before = inline().plans.length
    const target = inline().plans.find(plan => plan.mode === `chars`)!
    ai.restoreRow(target.id)
    await nextTick()
    expect(inline().plans.find(plan => plan.id === target.id)).toBeUndefined()
    expect(inline().plans.length).toBe(before - 1)
  })

  it(`保留一行后，那一行的标注消失`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    const target = inline().plans.find(plan => plan.mode === `whole`)!
    ai.keepRow(target.id)
    await nextTick()
    expect(inline().plans.find(plan => plan.id === target.id)).toBeUndefined()
  })

  it(`标注里的按钮接到了 useAiRewrite：toggleOriginal 在组合式函数里记展开，select 选中行`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    const whole = inline().plans.find(plan => plan.mode === `whole`)!
    // 点编辑器里的按钮（widget 里的 button）走的是注册的 actions
    view!.dispatch({ selection: { anchor: 0 } })
    const toggles = view!.dom.querySelectorAll<HTMLElement>(`.cm-ai-original-toggle`)
    expect(toggles).toHaveLength(1)
    toggles[0].click()
    await nextTick()
    expect(inline().expanded.has(whole.id)).toBe(true)
    expect(view!.dom.querySelectorAll(`.cm-ai-original`)).toHaveLength(1)
    view!.dom.querySelector<HTMLElement>(`.cm-ai-original-toggle`)!.click()
    await nextTick()
    expect(inline().expanded.has(whole.id)).toBe(false)
  })

  it(`会话结束后展开状态复位，下一次会话不会带着旧的展开`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    view!.dom.querySelector<HTMLElement>(`.cm-ai-original-toggle`)!.click()
    await nextTick()
    ai.finish()
    await nextTick()
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    await nextTick()
    expect(inline().expanded.size).toBe(0)
  })
})

describe(`aiRevision 带上了行内标注`, () => {
  it(`完整扩展里有行内标注的状态`, () => {
    const state = EditorState.create({ doc: `x`, extensions: [aiRevision()] })
    expect(readInline(state).plans).toEqual([])
  })
})
