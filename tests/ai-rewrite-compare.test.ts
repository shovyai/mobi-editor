import type { EditorView as EditorViewType } from '@codemirror/view'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alignParagraphs } from '@/utils/ai/paragraph-align'
import { aiRevision, aiRevisionCore, readRevision } from '@/utils/ai/revision-field'
import { toast } from '@/utils/toast'
import { editorHistory } from '../packages/shared/src/editor/history-join'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref, toRaw } = requireFromWeb(`vue`) as typeof import('vue')

const hoisted = vi.hoisted(() => ({
  config: { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` },
  post: { currentPostId: `one`, currentPost: null, updatePostContent: () => {} },
}))
vi.mock(`@/stores/post`, () => ({ usePostStore: () => hoisted.post }))
vi.mock(`@/utils/toast`, () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }))
vi.mock(`@/composables/useAiGate`, async importOriginal => ({
  ...(await importOriginal<typeof import('@/composables/useAiGate')>()),
  ensureAiReady: async () => hoisted.config,
}))
// 包一层只为数调用次数：核对「文字没变就不重算」
vi.mock(`@/utils/ai/paragraph-align`, async (importOriginal) => {
  const original = await importOriginal<typeof import('@/utils/ai/paragraph-align')>()
  return { ...original, alignParagraphs: vi.fn(original.alignParagraphs) }
})
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`toRaw`, toRaw)

const replies = vi.fn<(units: string[]) => string[]>()
const MARKER = `输入（JSON 数组）：\n`
const wholeReplies = vi.fn<(chunk: string, system: string) => string>()
const WHOLE_MARKER = `待改写的正文：\n`
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  const messages = JSON.parse(init!.body as string).messages as Array<{ content: string }>
  if (messages[0].content.includes(`任务代号：rewrite-whole`)) {
    const chunk = messages[1].content.slice(messages[1].content.indexOf(WHOLE_MARKER) + WHOLE_MARKER.length)
    return new Response(JSON.stringify({ choices: [{ message: { content: wholeReplies(chunk, messages[0].content) } }] }), { status: 200 })
  }
  const user = messages[1].content
  const units = JSON.parse(user.slice(user.indexOf(MARKER) + MARKER.length)) as string[]
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies(units)) } }] }), { status: 200 })
})
vi.stubGlobal(`fetch`, fetchMock)

const { useEditorStore } = await import(`@/stores/editor`)
const { useAiRewrite } = await import(`@/composables/useAiRewrite`)

// 标题没动（same）；甲段改写（changed）；乙段没动；丙段整段删掉（removed）；丁段没动；末尾新增一段（added）
const ORIGINAL = `# 旧标题\n\n甲甲甲在公园里散步，看见了很多花。\n\n乙乙乙保持不变。\n\n这一段会被整个删掉，内容和别的段完全不同。\n\n丁丁丁也保持不变。`
const REVISED = `# 旧标题\n\n甲甲甲在公园里悠闲地散步，看见了许多盛开的花。\n\n乙乙乙保持不变。\n\n丁丁丁也保持不变。\n\n全新增加的一段结尾内容。`

const originalMatchMedia = window.matchMedia
let view: EditorViewType | undefined
let ai: ReturnType<typeof useAiRewrite>

function mount(doc: string, extension = aiRevisionCore()) {
  view?.destroy()
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: [editorHistory(), extension] }) })
  useEditorStore().editor = view
}
const text = () => view!.state.doc.toString()
const rows = () => ai.compareRows.value
const rowOf = (kind: string) => rows().find(row => row.kind === kind)!
const rowWith = (word: string) => rows().find(row => row.revised.includes(word))!
const touches = (row: { segmentFrom: number, revisedFrom: number, revisedTo: number }) => ai.liveHunks.value.some(hunk => hunk.from < row.segmentFrom + row.revisedTo && hunk.to > row.segmentFrom + row.revisedFrom)
// 两处改动之间隔着没动的段，句子比对不会把它们并成一处
const SPLIT_ORIGINAL = `# 标题\n\n甲甲甲在公园里散步。\n\n乙乙乙保持不变一。\n\n乙乙乙保持不变二。\n\n丙丙丙在公园里回家。`
const SPLIT_REVISED = `# 标题\n\n甲甲甲在公园里悠闲地散步。\n\n乙乙乙保持不变一。\n\n乙乙乙保持不变二。\n\n丙丙丙在公园里匆匆回家。`

async function runWhole(doc: string, reply: string) {
  mount(doc)
  ai.settings.value.mode = `whole`
  wholeReplies.mockImplementation(() => reply)
  await ai.start(`fresh`)
}

beforeEach(() => {
  // jsdom 不提供文字范围的布局测量；异步测试可能触发 CodeMirror 的测量帧。
  const rangeProto = Range.prototype as unknown as { getClientRects?: () => unknown[], getBoundingClientRect?: () => unknown }
  rangeProto.getClientRects ??= () => []
  rangeProto.getBoundingClientRect ??= () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })
  setActivePinia(createPinia())
  localStorage.clear()
  mount(ORIGINAL)
  ai = useAiRewrite()
  ai.finish()
  ai.clearMessages()
  ai.settings.value = { presetId: `blunt`, intensity: `medium`, length: `keep`, extra: ``, mode: `whole`, allowDetail: true }
  replies.mockReset()
  wholeReplies.mockReset()
  fetchMock.mockClear()
  vi.mocked(toast.info).mockClear()
})

afterEach(() => {
  view?.destroy()
  view = undefined
  window.matchMedia = originalMatchMedia
})

describe(`对照栏：整篇会话的行`, () => {
  it(`没有会话、或是逐段会话时没有行`, async () => {
    expect(rows()).toEqual([])
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    expect(rows()).toEqual([])
  })

  it(`整篇会话：有 same / changed / removed / added 行，范围对得上文档`, async () => {
    await runWhole(ORIGINAL, REVISED)
    expect(text()).toBe(REVISED)
    const list = rows()
    expect(new Set(list.map(row => row.kind))).toEqual(new Set([`same`, `changed`, `removed`, `added`]))
    const segment = readRevision(view!.state).segments[0]
    for (const row of list) {
      expect(row.id).toBe(`${segment.id}:${row.key}`)
      expect(row.segmentId).toBe(segment.id)
      expect(row.segmentFrom).toBe(segment.from)
      expect(row.accepted).toBe(false)
      if (row.kind !== `removed`)
        expect(view!.state.sliceDoc(row.segmentFrom + row.revisedFrom, row.segmentFrom + row.revisedTo)).toBe(row.revised)
    }
    expect(rowOf(`changed`).original).toContain(`很多花`)
    expect(rowOf(`removed`).original).toContain(`整个删掉`)
    expect(rowOf(`added`).revised).toContain(`结尾内容`)
  })

  it(`手改会反映到行里；会话结束后行清空`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const before = rows().length
    // 手改落在处之外（标题里），会话还在
    view!.dispatch({ changes: { from: 2, insert: `（手改）` } })
    expect(ai.active.value).toBe(true)
    expect(rows()).toHaveLength(before)
    expect(rows()[0].revised).toBe(`# （手改）旧标题`)
    ai.finish()
    expect(rows()).toEqual([])
  })
})

describe(`对照栏：还原这一行`, () => {
  it(`changed 行：文字换回原文，处和 wholeRevised 同步，之后全部撤销仍回到最初原文`, async () => {
    await runWhole(ORIGINAL, REVISED)
    // 大改时整篇只有一处，跨着好几行
    expect(ai.liveHunks.value).toHaveLength(1)
    const row = rowOf(`changed`)
    ai.restoreRow(row.id)
    expect(text()).toBe(REVISED.replace(`甲甲甲在公园里悠闲地散步，看见了许多盛开的花。`, `甲甲甲在公园里散步，看见了很多花。`))
    // 这一行的高亮没了，别的行的高亮和会话还在
    expect(ai.active.value).toBe(true)
    expect(ai.liveHunks.value.length).toBeGreaterThan(0)
    expect(touches(rowWith(`很多花`))).toBe(false)
    expect(touches(rowOf(`added`))).toBe(true)
    // 还原后这一行重新对齐成 same
    expect(rowWith(`很多花`).kind).toBe(`same`)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
    expect(ai.active.value).toBe(false)
  })

  it(`removed 行（插在段中间）：原文放回去，段范围仍覆盖整个新文字，全部撤销精确还原`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`removed`).id)
    expect(text()).toContain(`乙乙乙保持不变。\n\n这一段会被整个删掉，内容和别的段完全不同。\n\n丁丁丁`)
    const segment = readRevision(view!.state).segments[0]
    expect(segment).toMatchObject({ from: 0, to: text().length })
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
  })

  it(`added 行是最后一段：删掉它和前面的空行，段范围收拢，全部撤销精确还原`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`added`).id)
    expect(text()).toBe(REVISED.replace(`\n\n全新增加的一段结尾内容。`, ``))
    const segment = readRevision(view!.state).segments[0]
    expect(segment).toMatchObject({ from: 0, to: text().length })
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
  })

  it(`段首新增一行（补出的标题）被还原：段范围从新的开头算起，其余处不丢，全部撤销精确还原`, async () => {
    const doc = `第一段内容在这里，写得比较短。\n\n第二段内容也在这里，同样不长。`
    const revised = `# 补上的标题\n\n第一段内容在这里，写得比较短而且更充实一些。\n\n第二段内容也在这里，同样不长。`
    await runWhole(doc, revised)
    expect(text()).toBe(revised)
    const added = rowOf(`added`)
    expect(added.revised).toBe(`# 补上的标题`)
    ai.restoreRow(added.id)
    expect(text()).toBe(`第一段内容在这里，写得比较短而且更充实一些。\n\n第二段内容也在这里，同样不长。`)
    const segment = readRevision(view!.state).segments[0]
    expect(segment).toMatchObject({ from: 0, to: text().length })
    // 标题那一行的高亮没了，正文里改动的那一行还在
    expect(touches(rowWith(`更充实`))).toBe(true)
    expect(ai.liveHunks.value.every(hunk => hunk.from >= text().indexOf(`第一段`))).toBe(true)
    ai.revertAll()
    expect(text()).toBe(doc)
  })

  it(`段末尾的 removed 行：插在段末，段范围覆盖新文字，全部撤销精确还原`, async () => {
    const doc = `# 标题\n\n第一段内容在这里，写得比较短。\n\n这一段在结尾，会被整个删掉，内容完全不同。`
    const revised = `# 标题\n\n第一段内容在这里，写得比较短而且更充实一些。`
    await runWhole(doc, revised)
    const removed = rowOf(`removed`)
    ai.restoreRow(removed.id)
    expect(text()).toBe(`# 标题\n\n第一段内容在这里，写得比较短而且更充实一些。\n\n这一段在结尾，会被整个删掉，内容完全不同。`)
    const segment = readRevision(view!.state).segments[0]
    expect(segment).toMatchObject({ from: 0, to: text().length })
    ai.revertAll()
    expect(text()).toBe(doc)
  })

  it(`连续还原所有行，会话自然结束，正文回到最初原文`, async () => {
    await runWhole(ORIGINAL, REVISED)
    for (const kind of [`changed`, `removed`, `added`]) {
      const row = rows().find(item => item.kind === kind)
      if (row)
        ai.restoreRow(row.id)
    }
    expect(text()).toBe(ORIGINAL)
    expect(ai.active.value).toBe(false)
    expect(ai.compareRows.value).toEqual([])
  })

  it(`两处改动彼此独立：还原其中一行，另一处的高亮原样保留`, async () => {
    await runWhole(SPLIT_ORIGINAL, SPLIT_REVISED)
    expect(ai.liveHunks.value).toHaveLength(2)
    const second = ai.liveHunks.value[1]
    ai.restoreRow(rowWith(`悠闲`).id)
    expect(text()).toBe(SPLIT_REVISED.replace(`悠闲地`, ``))
    expect(ai.liveHunks.value).toHaveLength(1)
    expect(ai.liveHunks.value[0].id).toBe(second.id)
    expect(view!.state.sliceDoc(ai.liveHunks.value[0].from, ai.liveHunks.value[0].to)).toBe(`丙丙丙在公园里匆匆回家。`)
    ai.revertAll()
    expect(text()).toBe(SPLIT_ORIGINAL)
  })

  it(`手改之后再点还原：拒绝并提示，文档不动`, async () => {
    await runWhole(SPLIT_ORIGINAL, SPLIT_REVISED)
    const row = rowWith(`悠闲`)
    view!.dispatch({ changes: { from: text().indexOf(`悠闲`), insert: `X` } })
    expect(ai.active.value).toBe(true)
    const edited = text()
    ai.restoreRow(row.id)
    expect(toast.info).toHaveBeenCalledWith(`这一段已经被改过，无法还原。`)
    expect(text()).toBe(edited)
  })

  it(`界面看到过新的行之后再点还原：按手改后的文字还原`, async () => {
    await runWhole(SPLIT_ORIGINAL, SPLIT_REVISED)
    view!.dispatch({ changes: { from: text().indexOf(`悠闲`), insert: `X` } })
    const row = rowWith(`X悠闲`)
    ai.restoreRow(row.id)
    expect(toast.info).not.toHaveBeenCalled()
    expect(text()).toBe(SPLIT_REVISED.replace(`悠闲地`, ``))
  })

  it(`前面有手改把位置挤歪了：同样拒绝`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const row = rowOf(`changed`)
    view!.dispatch({ changes: { from: 0, to: 1, insert: `## ` } })
    const edited = text()
    ai.restoreRow(row.id)
    expect(toast.info).toHaveBeenCalledWith(`这一段已经被改过，无法还原。`)
    expect(text()).toBe(edited)
  })

  it(`不认识的行 id：什么都不做`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(`999:r0`)
    expect(text()).toBe(REVISED)
    expect(toast.info).not.toHaveBeenCalled()
  })
})

describe(`对照栏：保留这一行`, () => {
  it(`高亮消失、文字不变、行显示已保留；其余行的高亮还在`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const row = rowOf(`changed`)
    expect(touches(row)).toBe(true)
    ai.keepRow(row.id)
    expect(text()).toBe(REVISED)
    expect(touches(row)).toBe(false)
    expect(rows().find(item => item.revised === row.revised)?.accepted).toBe(true)
    expect(rowOf(`added`).accepted).toBe(false)
    expect(touches(rowOf(`added`))).toBe(true)
    expect(ai.active.value).toBe(true)
  })

  it(`保留后全部撤销仍精确还原（段文字没变）`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.keepRow(rowOf(`changed`).id)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
  })

  it(`保留过的文字换了位置，行仍显示已保留（按改后文字记）`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const row = rowOf(`changed`)
    ai.keepRow(row.id)
    // 在它前面加一段不相干的文字，行的 id 编号会后移，已保留标记跟着文字走
    view!.dispatch({ changes: { from: 7, insert: `前言一段。\n\n` } })
    expect(rowWith(`前言一段`)).toBeDefined()
    expect(rows().find(item => item.revised === row.revised)?.accepted).toBe(true)
  })

  it(`每一行都保留后会话仍在（行还是有改动的），全部撤销仍回到最初原文`, async () => {
    await runWhole(ORIGINAL, REVISED)
    for (const row of rows().filter(item => item.kind === `changed` || item.kind === `added`))
      ai.keepRow(row.id)
    expect(text()).toBe(REVISED)
    // 高亮都没了，但对照栏和「全部撤销」还在
    expect(ai.liveHunks.value).toHaveLength(0)
    expect(ai.active.value).toBe(true)
    expect(rows().filter(item => item.kind !== `same` && item.kind !== `removed`).every(item => item.accepted)).toBe(true)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
    expect(ai.active.value).toBe(false)
  })

  it(`重复的改后文字按（段、文字、第几次出现）记：保留其中一行，另一行不跟着变成已保留`, async () => {
    const doc = `# 标题\n\n今天去公园散步，天气很好。\n\n明天去公园散步，天气很好。`
    const same = `今天我们去公园散步，天气特别好。`
    await runWhole(doc, `# 标题\n\n${same}\n\n${same}`)
    const [first, second] = rows().filter(item => item.revised === same)
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    ai.keepRow(second.id)
    const [afterFirst, afterSecond] = rows().filter(item => item.revised === same)
    expect(afterFirst.accepted).toBe(false)
    expect(afterSecond.accepted).toBe(true)
    // 前面多一段不相干的文字，两行的编号后移，已保留的仍是后一次出现的那一行
    view!.dispatch({ changes: { from: text().indexOf(same), insert: `前言一段。\n\n` } })
    const [movedFirst, movedSecond] = rows().filter(item => item.revised === same)
    expect(movedFirst.accepted).toBe(false)
    expect(movedSecond.accepted).toBe(true)
  })
})

describe(`对照栏：定位`, () => {
  it(`focusRow 带 caret：只把光标放在这一行开头，不选中文字`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const changed = rowOf(`changed`)
    ai.focusRow(changed.id, { caret: true })
    const main = view!.state.selection.main
    expect(main.empty).toBe(true)
    expect(main.head).toBe(changed.segmentFrom + changed.revisedFrom)
  })

  it(`focusRow：选中这一行改后的文字；removed 行把光标放在插入点`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const changed = rowOf(`changed`)
    ai.focusRow(changed.id)
    const main = view!.state.selection.main
    expect(view!.state.sliceDoc(main.from, main.to)).toBe(changed.revised)
    const removed = rowOf(`removed`)
    ai.focusRow(removed.id)
    expect(view!.state.selection.main.empty).toBe(true)
    expect(view!.state.selection.main.head).toBe(removed.segmentFrom + removed.revisedFrom)
  })

  describe(`scrollPreviewToRow：对照栏点行时让预览滚到对应位置`, () => {
    const scrollIntoView = vi.fn()
    let preview: HTMLElement | undefined

    function mountPreview(html: string, visible = true) {
      preview = document.createElement(`section`)
      preview.className = `plain-preview`
      preview.innerHTML = html
      // jsdom 没有排版：getClientRects 恒为空，可见与否靠它判断，所以这里手动指定
      preview.getClientRects = () => (visible ? [{}] : []) as unknown as DOMRectList
      document.body.appendChild(preview)
      return preview
    }

    beforeEach(() => {
      scrollIntoView.mockReset()
      Object.defineProperty(Element.prototype, `scrollIntoView`, { configurable: true, value: scrollIntoView })
    })

    afterEach(() => {
      preview?.remove()
      preview = undefined
    })

    it(`找得到：滚到改后文字所在的元素并居中`, async () => {
      await runWhole(ORIGINAL, REVISED)
      const changed = rowOf(`changed`)
      const root = mountPreview(`<p>乙乙乙保持不变。</p><p id="hit">${changed.revised}</p>`)
      ai.scrollPreviewToRow(changed.id)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(root.querySelector(`#hit`))
      expect(scrollIntoView.mock.calls[0][0]).toEqual({ block: `center` })
    })

    it(`前 20 个字符在预览里出现多次：多取一些再找，仍能落在唯一的那一处`, async () => {
      await runWhole(ORIGINAL, REVISED)
      const changed = rowOf(`changed`)
      const root = mountPreview(`<p>${changed.revised.slice(0, 20)}别的内容。</p><p id="hit">${changed.revised}</p>`)
      ai.scrollPreviewToRow(changed.id)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(root.querySelector(`#hit`))
    })

    it(`找不到、预览不可见、已删的行、不认识的行 id：什么都不做`, async () => {
      await runWhole(ORIGINAL, REVISED)
      const changed = rowOf(`changed`)
      mountPreview(`<p>完全无关的另一篇文字。</p>`)
      ai.scrollPreviewToRow(changed.id)
      preview?.remove()
      mountPreview(`<p>${changed.revised}</p>`, false)
      ai.scrollPreviewToRow(changed.id)
      preview?.remove()
      mountPreview(`<p>${rowOf(`removed`).original}</p><p>${changed.revised}</p>`)
      ai.scrollPreviewToRow(rowOf(`removed`).id)
      ai.scrollPreviewToRow(`不存在的行`)
      expect(scrollIntoView).not.toHaveBeenCalled()
    })

    it(`没有会话时什么都不做，也不抛错`, () => {
      mountPreview(`<p>随便一段文字。</p>`)
      expect(() => ai.scrollPreviewToRow(`1:k1`)).not.toThrow()
      expect(scrollIntoView).not.toHaveBeenCalled()
    })
  })

  it(`rowIdAtHunk：处落在哪一行就返回哪一行；不认识的处返回 null`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const changed = rowOf(`changed`)
    const added = rowOf(`added`)
    // 整篇只有一处：不带位置时取它起点所在的行，带位置时取点中的那一行
    const only = ai.liveHunks.value[0]
    expect(ai.rowIdAtHunk(only.id)).toBe(changed.id)
    expect(ai.rowIdAtHunk(only.id, text().indexOf(`全新增加`) + 1)).toBe(added.id)
    expect(ai.rowIdAtHunk(123456)).toBeNull()

    // 点在没改动（折叠）的段上：优先点中位置所在的有改动的行，否则取离得最近的有改动的行
    const unchanged = rowWith(`乙乙乙`)
    expect(unchanged.kind).toBe(`same`)
    const middle = text().indexOf(`乙乙乙`) + 2
    expect(ai.rowIdAtHunk(only.id, middle)).toBe(changed.id)
    const tail = text().indexOf(`丁丁丁`) + 2
    expect(ai.rowIdAtHunk(only.id, tail)).toBe(added.id)
    // 不带位置、处的起点落在没改动的段上时同理
    ai.restoreRow(changed.id)
    expect(ai.rowIdAtHunk(ai.liveHunks.value[0].id)).not.toBe(rowWith(`乙乙乙`).id)

    // 两处各占一行
    await runWhole(SPLIT_ORIGINAL, SPLIT_REVISED)
    const [first, second] = ai.liveHunks.value
    expect(ai.rowIdAtHunk(first.id)).toBe(rowWith(`悠闲`).id)
    expect(ai.rowIdAtHunk(second.id)).toBe(rowWith(`匆匆`).id)
  })

  it(`点编辑器里的黄色高亮：非触屏、触屏都会设置 activeRowId；点别处不变；会话结束归 null`, async () => {
    const noop = () => {}
    const stubHoverNone = (matches: boolean) => {
      window.matchMedia = ((query: string) => ({
        matches: matches && query === `(hover: none)`,
        media: query,
        addListener: noop,
        removeListener: noop,
        addEventListener: noop,
        removeEventListener: noop,
      })) as unknown as typeof window.matchMedia
    }
    stubHoverNone(false)
    mount(ORIGINAL, aiRevision())
    ai.settings.value.mode = `whole`
    wholeReplies.mockImplementation(() => REVISED)
    await ai.start(`fresh`)
    const target = view!
    const click = (pos: number) => {
      target.posAtCoords = (() => pos) as unknown as typeof target.posAtCoords
      target.coordsAtPos = (() => ({ left: 10, right: 10, top: 10, bottom: 10 })) as unknown as typeof target.coordsAtPos
      target.contentDOM.dispatchEvent(new MouseEvent(`click`, { bubbles: true, clientX: 10, clientY: 10 }))
    }
    expect(ai.activeRowId.value).toBeNull()
    const changed = rowOf(`changed`)
    const added = rowOf(`added`)
    click(text().indexOf(`悠闲`) + 1)
    expect(ai.activeRowId.value).toBe(changed.id)
    // 点在没改动的段上（对照栏里它被折叠了）：滚到离它最近的有改动的行
    click(text().indexOf(`乙乙乙`) + 1)
    expect(ai.activeRowId.value).toBe(changed.id)
    // 点在处之外（标题）不变
    click(2)
    expect(ai.activeRowId.value).toBe(changed.id)

    stubHoverNone(true)
    click(text().indexOf(`全新增加`) + 1)
    expect(ai.activeRowId.value).toBe(added.id)

    ai.finish()
    expect(ai.activeRowId.value).toBeNull()
  })
})

describe(`对照栏：卡片与状态`, () => {
  it(`整篇会话 cardFor 为 null、hunkTextFor 有值；逐段会话 cardFor 仍有值`, async () => {
    await runWhole(ORIGINAL, REVISED)
    for (const hunk of ai.liveHunks.value) {
      expect(ai.cardFor(hunk.id)).toBeNull()
      expect(ai.hunkTextFor(hunk.id)).toBe(view!.state.sliceDoc(hunk.from, hunk.to))
    }
    expect(ai.hunkTextFor(987654)).toBeNull()

    ai.finish()
    mount(ORIGINAL)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    for (const hunk of ai.liveHunks.value) {
      expect(ai.cardFor(hunk.id)).not.toBeNull()
      expect(ai.hunkTextFor(hunk.id)).toBe(ai.cardFor(hunk.id)!.revised)
    }
  })

  it(`compareOpen 由界面读写，开始会话不会自动打开，结束（完成、全部撤销）归 false`, async () => {
    await runWhole(ORIGINAL, REVISED)
    expect(ai.compareOpen.value).toBe(false)
    ai.setCompareOpen(true)
    expect(ai.compareOpen.value).toBe(true)
    ai.finish()
    expect(ai.compareOpen.value).toBe(false)

    mount(ORIGINAL)
    ai.settings.value.mode = `whole`
    await ai.start(`fresh`)
    ai.setCompareOpen(true)
    ai.revertAll()
    expect(ai.compareOpen.value).toBe(false)
  })
})

describe(`对照栏：手改之后的全部撤销与换一版`, () => {
  const typeIn = (word: string, insert = `X`) => view!.dispatch({ changes: { from: text().indexOf(word), insert } })

  it(`还原一行、再在别处打一个字：全部撤销按行还原回最初原文，提示的数量是还原的行数`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`changed`).id)
    typeIn(`乙乙乙`)
    vi.mocked(toast.success).mockClear()
    // 对照栏里此刻有改动的行：乙（手改）、丙（已删）、末尾新增
    const dirty = rows().filter(row => row.kind !== `same`).length
    expect(dirty).toBe(3)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
    expect(toast.success).toHaveBeenCalledWith(`已还原 ${dirty} 段`)
    expect(ai.active.value).toBe(false)
  })

  it(`保留一行、再在别处打一个字：全部撤销同样回到最初原文`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.keepRow(rowOf(`changed`).id)
    typeIn(`乙乙乙`)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
    expect(ai.active.value).toBe(false)
  })

  it(`行级还原只派发一次事务（一步撤销就能找回）`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`changed`).id)
    typeIn(`乙乙乙`)
    const dispatch = vi.spyOn(view!, `dispatch`)
    ai.revertAll()
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(text()).toBe(ORIGINAL)
    dispatch.mockRestore()
  })

  it(`换一版：还原一行又手改之后，请求发出的是最初原文，结果正常写入`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`changed`).id)
    typeIn(`乙乙乙`)
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk) => {
      sent.push(chunk)
      return REVISED
    })
    await ai.start(`regenerate`)
    expect(sent).toEqual([ORIGINAL])
    expect(text()).toBe(REVISED)
    expect(ai.active.value).toBe(true)
    expect(ai.notice.value).not.toContain(`已还原到最初原文`)
  })

  it(`继续改写之后再手改：全部撤销按行还原回最初原文`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`changed`).id)
    wholeReplies.mockImplementation(chunk => chunk.replace(`丁丁丁也保持不变。`, `丁丁丁也保持原样不变。`))
    await ai.start(`continue`)
    expect(text()).toContain(`丁丁丁也保持原样不变。`)
    typeIn(`乙乙乙`)
    ai.revertAll()
    expect(text()).toBe(ORIGINAL)
  })
})

describe(`对照栏：手改不会结束整篇会话`, () => {
  it(`手改落在高亮里（高亮被摘掉）：会话、对照栏、全部撤销都还在`, async () => {
    await runWhole(ORIGINAL, REVISED)
    expect(ai.liveHunks.value).toHaveLength(1)
    view!.dispatch({ changes: { from: text().indexOf(`悠闲`), insert: `X` } })
    // 手改摘掉了整片高亮，这是已知取舍
    expect(ai.liveHunks.value).toHaveLength(0)
    expect(ai.active.value).toBe(true)
    expect(ai.sessionMode.value).toBe(`whole`)
    expect(rows().length).toBeGreaterThan(0)
    expect(rowOf(`removed`)).toBeDefined()
    ai.setCompareOpen(true)
    view!.dispatch({ changes: { from: text().length, insert: `\n\n手写的结尾` } })
    expect(ai.compareOpen.value).toBe(true)
    ai.revertAll()
    expect(text()).toBe(`${ORIGINAL}\n\n手写的结尾`)
  })

  it(`最后一处高亮被处理掉后，没处理的 removed 行还在；全部行都还原完才结束`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.restoreRow(rowOf(`changed`).id)
    ai.restoreRow(rowOf(`added`).id)
    expect(ai.liveHunks.value).toHaveLength(0)
    expect(ai.active.value).toBe(true)
    expect(rows().filter(row => row.kind !== `same`).map(row => row.kind)).toEqual([`removed`])
    ai.restoreRow(rowOf(`removed`).id)
    expect(text()).toBe(ORIGINAL)
    expect(ai.active.value).toBe(false)
    expect(rows()).toEqual([])
  })

  it(`整段文字被删光：会话结束`, async () => {
    await runWhole(ORIGINAL, REVISED)
    view!.dispatch({ changes: { from: 0, to: text().length } })
    expect(ai.active.value).toBe(false)
    expect(rows()).toEqual([])
  })

  it(`逐段会话不受影响：处被手改接受光，会话就结束`, async () => {
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    for (const hunk of [...ai.liveHunks.value])
      view!.dispatch({ changes: { from: hunk.from + 1, insert: `X` } })
    expect(ai.active.value).toBe(false)
  })
})

describe(`对照栏：行对齐的缓存`, () => {
  it(`文字没变就不重算；文字变了才重算`, async () => {
    await runWhole(ORIGINAL, REVISED)
    void rows()
    const mocked = vi.mocked(alignParagraphs)
    mocked.mockClear()
    // 保留只改会话状态，不改文字：行要重新生成，但对齐结果从缓存取
    ai.keepRow(rowOf(`changed`).id)
    expect(rows().length).toBeGreaterThan(0)
    ai.keepRow(rowOf(`added`).id)
    void rows()
    expect(mocked).not.toHaveBeenCalled()
    view!.dispatch({ changes: { from: text().indexOf(`乙乙乙`), insert: `X` } })
    void rows()
    expect(mocked).toHaveBeenCalledTimes(1)
  })
})

describe(`对照区头部：共享状态与上一处 / 下一处`, () => {
  it(`「只看改动」默认开，选中的行默认没有；会话结束两者都复位`, async () => {
    await runWhole(ORIGINAL, REVISED)
    expect(ai.onlyChanged.value).toBe(true)
    expect(ai.selectedRowId.value).toBeNull()
    ai.onlyChanged.value = false
    ai.selectRow(rowOf(`changed`).id)
    expect(ai.selectedRowId.value).toBe(rowOf(`changed`).id)
    ai.finish()
    expect(ai.onlyChanged.value).toBe(true)
    expect(ai.selectedRowId.value).toBeNull()
    expect(ai.scrollRowId.value).toBeNull()
  })

  it(`全部撤销同样复位`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.selectRow(rowOf(`changed`).id)
    ai.revertAll()
    expect(ai.selectedRowId.value).toBeNull()
  })

  it(`stepReview（整篇会话）：只在有改动的行之间走，没选中时下一处是第一处，走到头绕回`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const ids = rows().filter(row => row.kind !== `same`).map(row => row.id)
    expect(ids.length).toBeGreaterThanOrEqual(3)
    const visited: Array<string | null> = []
    for (let i = 0; i < ids.length + 1; i++) {
      ai.stepReview(1)
      visited.push(ai.selectedRowId.value)
    }
    expect(visited).toEqual([...ids, ids[0]])
    ai.stepReview(-1)
    expect(ai.selectedRowId.value).toBe(ids[ids.length - 1])
  })

  it(`stepReview：对照栏开着时请求列表滚到这一行（scrollRowId），不动编辑器的选区`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(true)
    const before = view!.state.selection.main.head
    ai.stepReview(1)
    expect(ai.scrollRowId.value).toBe(ai.selectedRowId.value)
    expect(view!.state.selection.main.head).toBe(before)
  })

  it(`stepReview：对照栏收起（行内）时把光标放在这一行改后文字的开头并滚到视口，不选中文字（免得一敲键就替换整段）`, async () => {
    await runWhole(ORIGINAL, REVISED)
    ai.setCompareOpen(false)
    ai.stepReview(1)
    const row = rows().find(item => item.id === ai.selectedRowId.value)!
    const main = view!.state.selection.main
    expect(main.empty).toBe(true)
    expect(main.head).toBe(row.segmentFrom + row.revisedFrom)
    expect(ai.scrollRowId.value).toBeNull()
  })

  it(`stepReview：当前选中的行被还原后不在了，当作没选中，从第一处开始`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const first = rows().find(row => row.kind !== `same`)!
    ai.selectRow(first.id)
    ai.restoreRow(first.id)
    ai.stepReview(1)
    const left = rows().filter(row => row.kind !== `same`)
    expect(ai.selectedRowId.value).toBe(left[0].id)
  })

  it(`stepReview（逐段会话）：沿用按处跳转，选中编辑器里的下一处`, async () => {
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`).replace(`散步`, `漫步`)))
    mount(ORIGINAL)
    await ai.start(`fresh`)
    expect(ai.liveHunks.value.length).toBeGreaterThan(0)
    view!.dispatch({ selection: { anchor: 0 } })
    ai.stepReview(1)
    const first = ai.liveHunks.value[0]
    expect(view!.state.selection.main.from).toBe(first.from)
    expect(ai.selectedRowId.value).toBeNull()
  })

  it(`没有会话时 stepReview 什么都不做`, () => {
    ai.stepReview(1)
    expect(ai.selectedRowId.value).toBeNull()
  })
})

describe(`对照区：目录的原标题 / 改后标题`, () => {
  const DOC = `# 旧标题\n\n## 先看成稿\n\n甲甲甲在公园里散步，看见了很多花。\n\n## 最后一步\n\n乙乙乙保持不变。`
  const NEW = `# 旧标题\n\n## 先看成品\n\n甲甲甲在公园里悠闲地散步，看见了许多盛开的花。\n\n乙乙乙保持不变。\n\n## 改坏了怎么办\n\n新补的一段正文。`

  it(`没有会话、逐段会话时是空的`, async () => {
    expect(ai.outlinePairs.value).toEqual([])
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    expect(ai.outlinePairs.value).toEqual([])
  })

  it(`整篇会话：按顺序给出每个标题的 same / changed / added / removed`, async () => {
    await runWhole(DOC, NEW)
    const summary = ai.outlinePairs.value.map(pair => [pair.kind, pair.original?.title ?? null, pair.revised?.title ?? null])
    expect(summary).toEqual([
      [`same`, `旧标题`, `旧标题`],
      [`changed`, `先看成稿`, `先看成品`],
      [`removed`, `最后一步`, null],
      [`added`, null, `改坏了怎么办`],
    ])
  })

  it(`还原一行后目录跟着变（还原改了的标题，目录里它就变回 same）`, async () => {
    await runWhole(DOC, NEW)
    const heading = rows().find(row => row.original === `## 先看成稿`)!
    ai.restoreRow(heading.id)
    const pair = ai.outlinePairs.value.find(item => item.original?.title === `先看成稿`)!
    expect(pair.kind).toBe(`same`)
  })
})

describe(`手机审阅：按处审阅的统一接口（整篇按行、逐段按处）`, () => {
  const items = () => ai.reviewItems.value

  it(`整篇会话：待审的是有改动、还没保留的行，带上一句话的改动说明`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const expected = rows().filter(row => row.kind !== `same`).map(row => row.id)
    expect(items().map(item => item.id)).toEqual(expected)
    const changed = items().find(item => item.kind === `changed`)!
    expect(changed.summary).toMatch(/^(改了 \d+ 处词句|整段改写)$/u)
    expect(items().find(item => item.kind === `added`)?.summary).toBe(`新增的段`)
    expect(items().find(item => item.kind === `removed`)?.summary).toBe(`删除的段`)
    ai.keepRow(changed.id)
    expect(items().some(item => item.id === changed.id)).toBe(false)
  })

  it(`逐段会话：待审的是处，id 是 hunk:<处号>，原句和改后都有`, async () => {
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`).replace(`散步`, `漫步`)))
    await ai.start(`fresh`)
    expect(items().length).toBe(ai.liveHunks.value.length)
    for (const item of items()) {
      expect(item.id).toMatch(/^hunk:\d+$/u)
      expect(item.kind).toBe(`changed`)
      expect(item.original).not.toBe(item.revised)
    }
  })

  it(`没有会话时是空的`, () => {
    expect(items()).toEqual([])
  })

  it(`selectReviewItem：整篇会话选中行并把光标放在行首；逐段会话把光标放在这一处开头`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const row = rowOf(`changed`)
    ai.selectReviewItem(row.id)
    expect(ai.selectedRowId.value).toBe(row.id)
    expect(view!.state.selection.main.empty).toBe(true)
    expect(view!.state.selection.main.head).toBe(row.segmentFrom + row.revisedFrom)

    ai.finish()
    mount(ORIGINAL)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    const hunk = ai.liveHunks.value[0]
    ai.selectReviewItem(`hunk:${hunk.id}`)
    expect(ai.selectedRowId.value).toBe(`hunk:${hunk.id}`)
    expect(view!.state.selection.main.head).toBe(hunk.from)
  })

  it(`restoreReviewItem：整篇还原这一行，逐段还原这一处`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const changed = rowOf(`changed`)
    ai.restoreReviewItem(changed.id)
    expect(text()).not.toContain(changed.revised)
    expect(items().some(item => item.id === changed.id)).toBe(false)

    ai.finish()
    mount(ORIGINAL)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    expect(text()).toContain(`许多花`)
    ai.restoreReviewItem(items()[0].id)
    expect(text()).not.toContain(`许多花`)
  })

  it(`keepReviewItem：整篇记成已保留（文字不变），逐段去掉这一处的标记（文字不变）；最后一处保留后逐段会话结束`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const before = text()
    const target = items()[0]
    ai.keepReviewItem(target.id)
    expect(text()).toBe(before)
    expect(items().some(item => item.id === target.id)).toBe(false)

    ai.finish()
    mount(ORIGINAL)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`)))
    await ai.start(`fresh`)
    const edited = text()
    for (const item of [...items()])
      ai.keepReviewItem(item.id)
    expect(text()).toBe(edited)
    expect(ai.active.value).toBe(false)
  })

  it(`stepReviewItem：在待审的处之间走，走到头绕回；没选中时下一处是第一处`, async () => {
    await runWhole(ORIGINAL, REVISED)
    const ids = items().map(item => item.id)
    expect(ids.length).toBeGreaterThanOrEqual(3)
    const seen: Array<string | null> = []
    for (let i = 0; i < ids.length + 1; i++) {
      ai.stepReviewItem(1)
      seen.push(ai.selectedRowId.value)
    }
    expect(seen).toEqual([...ids, ids[0]])
    ai.stepReviewItem(-1)
    expect(ai.selectedRowId.value).toBe(ids[ids.length - 1])
  })

  it(`stepReviewItem 在逐段会话里同样走（按处）`, async () => {
    ai.settings.value.mode = `segment`
    replies.mockImplementation(units => units.map(unit => unit.replace(`很多花`, `许多花`).replace(`散步`, `漫步`)))
    mount(ORIGINAL)
    await ai.start(`fresh`)
    ai.stepReviewItem(1)
    expect(ai.selectedRowId.value).toBe(items()[0].id)
  })
})
