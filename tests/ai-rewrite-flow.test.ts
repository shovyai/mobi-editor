import type { EditorView as EditorViewType } from '@codemirror/view'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { undoAction } from '@mobi/shared/editor'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { loadCustomPresets } from '@/services/ai/config-store'
import { aiRevisionCore, readRevision } from '@/utils/ai/revision-field'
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
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`toRaw`, toRaw)

const replies = vi.fn<(units: string[]) => string[]>()
const MARKER = `输入（JSON 数组）：\n`
/** 整篇重写的假服务商：参数是这一块的遮罩文本和系统提示，回复是 Markdown 正文 */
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

// 「# 旧标题」0..5，「甲。乙。」7..11，「丙。」13..15
const DOC = `# 旧标题\n\n甲。乙。\n\n丙。`
let view: EditorViewType | undefined
let ai: ReturnType<typeof useAiRewrite>

function mount(doc: string, selection?: { anchor: number, head: number }) {
  view?.destroy()
  view = new EditorView({ state: EditorState.create({ doc, selection, extensions: [editorHistory(), aiRevisionCore()] }) })
  useEditorStore().editor = view
}
const text = () => view!.state.doc.toString()
const hunkTexts = () => ai.liveHunks.value.map(hunk => view!.state.sliceDoc(hunk.from, hunk.to))
const tweak = (units: string[]) => units.map(unit => (unit === `# 旧标题` ? `# 新标题` : unit.replace(`乙。`, `乙改。`)))

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  mount(DOC)
  ai = useAiRewrite()
  ai.finish()
  ai.clearMessages()
  ai.settings.value = { presetId: `blunt`, intensity: `medium`, length: `keep`, extra: ``, mode: `segment`, allowDetail: true }
  replies.mockReset()
  wholeReplies.mockReset()
  fetchMock.mockClear()
})

describe(`改写会话（AI）`, () => {
  it(`全文改写：直接写入正文，一级标题也改；改动的句子记成处`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    expect(text()).toBe(`# 新标题\n\n甲。乙改。\n\n丙。`)
    expect(hunkTexts()).toEqual([`# 新标题`, `乙改。`])
    expect(ai.cardFor(ai.liveHunks.value[1].id)).toEqual({ original: `乙。`, revised: `乙改。` })
    expect(ai.active.value).toBe(true)
  })

  it(`写入后不再弹「AI 改了 N 处 · 撤销」：头部已有计数和全部还原，提示会挡住它`, async () => {
    vi.mocked(toast.success).mockClear()
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it(`逐句还原：只还原这一处`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    ai.revertHunk(ai.liveHunks.value[1].id)
    expect(text()).toBe(`# 新标题\n\n甲。乙。\n\n丙。`)
    expect(hunkTexts()).toEqual([`# 新标题`])
  })

  it(`手改落在某一处里，这一处算接受；所有处都没了，会话结束`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: 3, insert: `的` } })
    expect(hunkTexts()).toEqual([`乙改。`])
    const last = ai.liveHunks.value[0]
    view!.dispatch({ changes: { from: last.from + 1, insert: `又` } })
    expect(ai.active.value).toBe(false)
  })

  it(`全部撤销：还原所有处，保留用户别处的手改`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: text().length, insert: `丁` } })
    ai.revertAll()
    expect(text()).toBe(`# 旧标题\n\n甲。乙。\n\n丙。丁`)
    expect(ai.active.value).toBe(false)
  })

  it(`在此基础上继续：发送当前正文，卡片里仍是最初原句`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units.map(unit => unit.replace(`甲。`, `甲改。`))
    })
    await ai.start(`continue`)
    expect(sent).toEqual([[`# 新标题`, `甲。乙改。`, `丙。`]])
    expect(text()).toBe(`# 新标题\n\n甲改。乙改。\n\n丙。`)
    expect(hunkTexts()).toEqual([`# 新标题`, `甲改。乙改。`])
    expect(ai.cardFor(ai.liveHunks.value[1].id)?.original).toBe(`甲。乙。`)
  })

  it(`换一版：先还原到最初原文，再拿原文去请求`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units.map(unit => unit.replace(`丙。`, `丙改。`))
    })
    await ai.start(`regenerate`)
    expect(sent).toEqual([[`# 旧标题`, `甲。乙。`, `丙。`]])
    expect(text()).toBe(`# 旧标题\n\n甲。乙。\n\n丙改。`)
    expect(hunkTexts()).toEqual([`丙改。`])
  })

  it(`有选区时只改选区，继续时还是这个范围`, async () => {
    mount(DOC, { anchor: 7, head: 11 })
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return tweak(units)
    })
    await ai.start(`fresh`)
    expect(text()).toBe(`# 旧标题\n\n甲。乙改。\n\n丙。`)
    await ai.start(`continue`)
    expect(sent).toEqual([[`甲。乙。`], [`甲。乙改。`]])
  })

  it(`取消：什么都不写，也不报错`, async () => {
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    }))
    const pending = ai.start(`fresh`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    ai.cancel()
    await pending
    expect(text()).toBe(DOC)
    expect(ai.errorText.value).toBe(``)
    expect(ai.active.value).toBe(false)
  })

  it(`鉴权失败：提示错误，正文不动`, async () => {
    fetchMock.mockResolvedValueOnce(new Response(`{}`, { status: 401 }))
    await ai.start(`fresh`)
    expect(ai.errorText.value).toContain(`Key 无效`)
    expect(text()).toBe(DOC)
  })

  it(`标题级数被 AI 改了：这一段保持原样，并提示`, async () => {
    replies.mockImplementation(units => units.map(unit => (unit === `# 旧标题` ? `## 新标题` : unit)))
    await ai.start(`fresh`)
    expect(text()).toBe(DOC)
    expect(ai.notice.value).toContain(`1 段`)
    expect(ai.active.value).toBe(false)
  })

  it(`部分段被拒、其余写入成功：面板关闭，提示改用 toast 告诉用户`, async () => {
    vi.mocked(toast.info).mockClear()
    replies.mockImplementation(units => units.map(unit => (unit === `# 旧标题` ? `## 新标题` : unit.replace(`乙。`, `乙改。`))))
    await ai.start(`fresh`)
    expect(text()).toBe(`# 旧标题\n\n甲。乙改。\n\n丙。`)
    expect(ai.active.value).toBe(true)
    expect(ai.notice.value).toContain(`1 段`)
    expect(toast.info).toHaveBeenCalledTimes(1)
    expect(vi.mocked(toast.info).mock.calls[0][0]).toContain(`1 段`)
  })

  it(`补充要求只对这一次生效：成功写入后清空，失败时保留`, async () => {
    ai.settings.value.extra = `口语一点`
    fetchMock.mockResolvedValueOnce(new Response(`{}`, { status: 401 }))
    await ai.start(`fresh`)
    expect(ai.settings.value.extra).toBe(`口语一点`)
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    expect(ai.settings.value.extra).toBe(``)
  })

  it(`换一版超过字数上限：在还原之前就报错，当前 AI 版本不丢`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    const revised = text()
    view!.dispatch({ changes: { from: text().length, insert: `\n\n${`字`.repeat(40001)}` } })
    const withLong = text()
    fetchMock.mockClear()
    await ai.start(`regenerate`)
    expect(text()).toBe(withLong)
    expect(withLong.startsWith(revised)).toBe(true)
    expect(ai.errorText.value).toContain(`4 万字`)
    expect(ai.active.value).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it(`编辑器撤销：正文退回，修订记录清空`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    undoAction(view!)
    expect(text()).toBe(DOC)
    expect(ai.active.value).toBe(false)
  })

  it(`自定义预设：保存、使用、删除`, async () => {
    const id = ai.savePreset({ name: `老板口吻`, prompt: `像老板一样说话` })!
    expect(id.startsWith(`custom-`)).toBe(true)
    expect(loadCustomPresets().map(item => item.name)).toEqual([`老板口吻`])
    expect(ai.presets.value.at(-1)?.name).toBe(`老板口吻`)
    ai.settings.value.presetId = id
    replies.mockImplementation(units => units)
    await ai.start(`fresh`)
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body.messages[0].content).toContain(`像老板一样说话`)
    ai.deletePreset(id)
    expect(loadCustomPresets()).toEqual([])
    expect(ai.settings.value.presetId).toBe(`blunt`)
  })
})

describe(`改写会话：范围、继续与切稿`, () => {
  it(`选区切在围栏代码块中间：代码不会被发送`, async () => {
    const doc = `开头。\n\n\`\`\`js\nconst a = 1\nconst b = 2\n\`\`\`\n\n结尾。`
    mount(doc, { anchor: doc.indexOf(`const b`) + 3, head: doc.length })
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units
    })
    await ai.start(`fresh`)
    expect(sent).toEqual([[`结尾。`]])
  })

  it(`选区只落在段落中间的一句：发送整段`, async () => {
    const doc = `# 标题\n\n第一句。第二句。第三句。\n\n尾段。`
    const from = doc.indexOf(`第二句`)
    mount(doc, { anchor: from, head: from + 3 })
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units
    })
    await ai.start(`fresh`)
    expect(sent).toEqual([[`第一句。第二句。第三句。`]])
  })

  it(`选区只贴着单元的边：不算重叠`, async () => {
    // 「甲。乙。」7..11，「丙。」13..15：选区 11..13 只夹在两段之间
    mount(DOC, { anchor: 11, head: 13 })
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units
    })
    await ai.start(`fresh`)
    expect(sent).toEqual([])
    expect(ai.errorText.value).toContain(`没有可改写的文字`)
  })

  it(`describeScope：字数按被选中的整段算`, () => {
    const doc = `# 标题\n\n第一句。第二句。第三句。\n\n尾段。`
    const from = doc.indexOf(`第二句`)
    mount(doc, { anchor: from, head: from + 3 })
    expect(ai.describeScope(`fresh`)).toBe(`选中部分所在的段落，约 12 字`)
  })

  it(`继续：用户在段首插了字，仍匹配旧段，卡片是最初原文`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: text().indexOf(`甲。`), insert: `前` } })
    const sent: string[][] = []
    replies.mockImplementation((units) => {
      sent.push(units)
      return units.map(unit => unit.replace(`甲。`, `甲改。`))
    })
    await ai.start(`continue`)
    expect(sent).toEqual([[`# 新标题`, `前甲。乙改。`, `丙。`]])
    expect(text()).toBe(`# 新标题\n\n前甲改。乙改。\n\n丙。`)
    const cards = ai.liveHunks.value.map(hunk => ai.cardFor(hunk.id))
    expect(cards.at(-1)?.original).toBe(`甲。乙。`)
    ai.revertAll()
    expect(text()).toContain(`乙。`)
    expect(text()).not.toContain(`乙改。`)
  })

  it(`继续：已改的段被拆成两段，旧处不残留、不重复`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: text().indexOf(`乙改。`), insert: `\n\n` } })
    replies.mockImplementation(units => units.map(unit => unit.replace(`甲。`, `甲改。`).replace(`乙改。`, `乙再改。`)))
    await ai.start(`continue`)
    expect(text()).toBe(`# 新标题\n\n甲改。\n\n乙再改。\n\n丙。`)
    expect(hunkTexts()).toEqual([`# 新标题`, `甲改。`, `乙再改。`])
    const ranges = ai.liveHunks.value
    for (let index = 1; index < ranges.length; index += 1)
      expect(ranges[index].from).toBeGreaterThanOrEqual(ranges[index - 1].to)
    const texts = hunkTexts()
    expect(new Set(texts).size).toBe(texts.length)
    for (const hunk of ranges)
      expect(ai.cardFor(hunk.id)).not.toBeNull()
  })

  it(`选区在长段落末尾、AI 把整段改短：范围取被改写单元的并集，不越界`, async () => {
    const doc = `# 标题\n\n${`这是一段很长的话，用来占位置。`.repeat(6)}结尾这一句。`
    mount(doc, { anchor: doc.length - 4, head: doc.length })
    replies.mockImplementation(units => units.map(() => `这一段缩短了。`))
    await ai.start(`fresh`)
    expect(text()).toBe(`# 标题\n\n这一段缩短了。`)
    const scope = readRevision(view!.state).scope!
    expect(scope).toEqual({ from: 6, to: 13 })
    expect(scope.from).toBeGreaterThanOrEqual(0)
    expect(scope.to).toBeLessThanOrEqual(view!.state.doc.length)
    expect(() => view!.dispatch({ changes: { from: 0, insert: `x` } })).not.toThrow()
    ai.revertAll()
    expect(text()).toBe(`x${doc}`)
  })

  it(`换一版时取消：正文已还原，提示可以用编辑器撤销找回`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    }))
    const pending = ai.start(`regenerate`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    ai.cancel()
    await pending
    expect(text()).toBe(DOC)
    expect(ai.errorText.value).toBe(``)
    expect(ai.notice.value).toContain(`已还原到最初原文`)
  })

  it(`换一版时 AI 返回原样：提示不需要改动，也提示已还原`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    replies.mockImplementation(units => units)
    await ai.start(`regenerate`)
    expect(text()).toBe(DOC)
    expect(ai.notice.value).toContain(`不需要改动`)
    expect(ai.notice.value).toContain(`已还原到最初原文`)
  })

  it(`重新改写失败（401）：上一轮的高亮和还原能力保留`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    const before = hunkTexts()
    fetchMock.mockResolvedValueOnce(new Response(`{}`, { status: 401 }))
    await ai.start(`fresh`)
    expect(ai.errorText.value).toContain(`Key 无效`)
    expect(ai.active.value).toBe(true)
    expect(hunkTexts()).toEqual(before)
    ai.revertAll()
    expect(text()).toBe(DOC)
  })

  it(`编辑器换了新视图：旧会话结束`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    expect(ai.active.value).toBe(true)
    mount(`另一篇。`)
    await nextTick()
    expect(ai.active.value).toBe(false)
    expect(ai.liveHunks.value).toEqual([])
  })

  it(`换一版时部分写入后出错：只提示已写入的部分可撤销，不再说已还原`, async () => {
    const paragraphs = [1, 2, 3].map(index => `第${index}段：${`这是占位的句子。`.repeat(130)}`)
    mount(paragraphs.join(`\n\n`))
    replies.mockImplementation(units => units.map(unit => unit.replace(`占位`, `填充`)))
    await ai.start(`fresh`)
    // 三批：第 1 批成功，第 2 批 401；第 3 批若被另一条通道取走，原样返回
    replies.mockImplementation(units => units)
    const good = JSON.stringify({ choices: [{ message: { content: JSON.stringify([paragraphs[0].replace(`占位`, `别的`)]) } }] })
    fetchMock.mockResolvedValueOnce(new Response(good, { status: 200 }))
    fetchMock.mockResolvedValueOnce(new Response(`{}`, { status: 401 }))
    await ai.start(`regenerate`)
    expect(text()).toBe([paragraphs[0].replace(`占位`, `别的`), paragraphs[1], paragraphs[2]].join(`\n\n`))
    expect(ai.errorText.value).toContain(`已写入的部分可以撤销`)
    expect(ai.errorText.value).not.toContain(`已还原到最初原文`)
    expect(ai.notice.value).not.toContain(`已还原到最初原文`)
  })

  it(`换一版时切换稿子：提示稿子已切换，不说已还原`, async () => {
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    let release: (response: Response) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolveFetch) => {
      release = resolveFetch
    }))
    const pending = ai.start(`regenerate`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    hoisted.post.currentPostId = `two`
    try {
      release(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify([`# 旧标题`, `甲。乙。`, `丙改。`]) } }] }), { status: 200 }))
      await pending
    }
    finally {
      hoisted.post.currentPostId = `one`
    }
    expect(ai.notice.value).toContain(`稿子已切换`)
    expect(ai.notice.value).not.toContain(`已还原`)
  })

  it(`请求期间编辑器换了新视图：不写入，提示编辑器已重新载入`, async () => {
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    }))
    const pending = ai.start(`fresh`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    mount(`另一篇。`)
    await nextTick()
    await pending
    expect(text()).toBe(`另一篇。`)
    expect(ai.notice.value).toContain(`编辑器已重新载入`)
    expect(ai.active.value).toBe(false)
  })

  it(`请求期间切换稿子：不写入，提示稿子已切换`, async () => {
    let release: (response: Response) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolveFetch) => {
      release = resolveFetch
    }))
    const pending = ai.start(`fresh`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    hoisted.post.currentPostId = `two`
    try {
      release(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(tweak([`# 旧标题`, `甲。乙。`, `丙。`])) } }] }), { status: 200 }))
      await pending
    }
    finally {
      hoisted.post.currentPostId = `one`
    }
    expect(text()).toBe(DOC)
    expect(ai.notice.value).toContain(`稿子已切换`)
    expect(ai.active.value).toBe(false)
  })
})

describe(`整篇重写`, () => {
  const TITLE_NEEDED = `必须以一个一级标题`
  const wholeDoc = `# 旧标题\n\n甲甲甲。\n\n乙乙乙。\n\n丙丙丙。`
  // 标题和乙段没动，把两处改动隔开，免得句子比对把相邻的改动并成一处
  const wholeResult = `# 旧标题\n\n甲甲甲改。\n\n乙乙乙。\n\n丙丙丙改。`

  function useWhole(doc = wholeDoc, selection?: { anchor: number, head: number }) {
    mount(doc, selection)
    ai.settings.value.mode = `whole`
  }

  it(`没有标题的文章：整篇重写后开头被补上一级标题；处和卡片都有`, async () => {
    useWhole(`第一段内容。\n\n第二段内容。`)
    wholeReplies.mockImplementation((chunk, system) => {
      expect(system).toContain(TITLE_NEEDED)
      return `# 补上的标题\n\n${chunk.replace(`第一段内容。`, `第一段内容更充实。`)}`
    })
    await ai.start(`fresh`)
    expect(text()).toBe(`# 补上的标题\n\n第一段内容更充实。\n\n第二段内容。`)
    expect(ai.liveHunks.value.length).toBeGreaterThan(0)
    // 整篇会话不弹原句卡片（由对照栏代替），改后文字仍取得到
    for (const hunk of ai.liveHunks.value) {
      expect(ai.cardFor(hunk.id)).toBeNull()
      expect(ai.hunkTextFor(hunk.id)).not.toBeNull()
    }
    expect(ai.active.value).toBe(true)
  })

  it(`受保护内容改写前后逐字相同，位置可以变`, async () => {
    const code = '```js\nconst a = 1\n```'
    const image = `![配图](a.png)`
    const link = `这一段有[链接](https://example.com)，不能动。`
    useWhole(`前言段落。\n\n${code}\n\n${image}\n\n${link}\n\n结尾段落。`)
    wholeReplies.mockImplementation(() => `# 标题\n\n前言段落改。\n\n结尾段落改。\n\n[[KEEP-3]]\n\n[[KEEP-1]]\n\n[[KEEP-2]]`)
    await ai.start(`fresh`)
    expect(text()).toBe(`# 标题\n\n前言段落改。\n\n结尾段落改。\n\n${link}\n\n${code}\n\n${image}`)
  })

  it(`逐句还原：只还原这一处`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    expect(text()).toBe(wholeResult)
    const hunk = ai.liveHunks.value.find(item => view!.state.sliceDoc(item.from, item.to) === `甲甲甲改。`)!
    expect(hunk).toBeDefined()
    ai.revertHunk(hunk.id)
    expect(text()).toBe(`# 旧标题\n\n甲甲甲。\n\n乙乙乙。\n\n丙丙丙改。`)
  })

  it(`全部撤销：顺序被调整的整篇也精确还原，用户别处的手改保留`, async () => {
    useWhole(`# 标题\n\n甲段落的内容。\n\n乙段落的内容。`)
    wholeReplies.mockImplementation(() => `# 标题\n\n乙段落的内容。\n\n甲段落的内容。`)
    await ai.start(`fresh`)
    expect(text()).toBe(`# 标题\n\n乙段落的内容。\n\n甲段落的内容。`)
    view!.dispatch({ changes: { from: text().length, insert: `\n\n手写的结尾` } })
    ai.revertAll()
    expect(text()).toBe(`# 标题\n\n甲段落的内容。\n\n乙段落的内容。\n\n手写的结尾`)
    expect(ai.active.value).toBe(false)
  })

  it(`全部撤销：AI 合并或拆分了段落，空行的变化也精确还原（逐处还原只管句子，管不到空行）`, async () => {
    const merged = `# 标题\n\n甲段的内容。\n\n乙段的内容。\n\n丙段的内容。`
    useWhole(merged)
    wholeReplies.mockImplementation(() => `# 新标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。`)
    await ai.start(`fresh`)
    expect(text()).toBe(`# 新标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。`)
    ai.revertAll()
    expect(text()).toBe(merged)

    const joined = `# 标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。`
    useWhole(joined)
    wholeReplies.mockImplementation(() => `# 新标题\n\n甲段的内容。\n\n乙段的内容。\n\n丙段的内容。`)
    await ai.start(`fresh`)
    ai.revertAll()
    expect(text()).toBe(joined)
  })

  it(`全部撤销：没有手改时与最初完全一致`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
  })

  it(`手改落在某一处里：整段精确还原做不到，全部撤销按行还原（与对照栏里有改动的行一致），这一行里的手改随之还原`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: text().indexOf(`甲甲甲改。`) + 3, insert: `的` } })
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
  })

  it(`选区在段落中间：范围取整段，选区不从开头开始就不强制标题`, async () => {
    const from = wholeDoc.indexOf(`乙乙乙`) + 1
    useWhole(wholeDoc, { anchor: from, head: from + 1 })
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk, system) => {
      sent.push(chunk)
      expect(system).not.toContain(TITLE_NEEDED)
      return chunk.replace(`乙乙乙。`, `乙乙乙改。`)
    })
    await ai.start(`fresh`)
    expect(sent).toEqual([`乙乙乙。`])
    expect(text()).toBe(`# 旧标题\n\n甲甲甲。\n\n乙乙乙改。\n\n丙丙丙。`)
    expect(readRevision(view!.state).scope).toEqual({ from: wholeDoc.indexOf(`乙乙乙`), to: wholeDoc.indexOf(`乙乙乙`) + 5 })
  })

  it(`换一版：先还原再拿最初原文去请求`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk) => {
      sent.push(chunk)
      return chunk.replace(`丙丙丙。`, `丙丙丙再改。`)
    })
    await ai.start(`regenerate`)
    expect(sent).toEqual([wholeDoc])
    expect(text()).toBe(`# 旧标题\n\n甲甲甲。\n\n乙乙乙。\n\n丙丙丙再改。`)
  })

  it(`在此基础上继续：发送当前正文，卡片里仍是最初原文，撤销回到最初`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk) => {
      sent.push(chunk)
      return chunk.replace(`乙乙乙。`, `乙乙乙改。`)
    })
    await ai.start(`continue`)
    expect(sent).toEqual([wholeResult])
    expect(text()).toBe(`# 旧标题\n\n甲甲甲改。\n\n乙乙乙改。\n\n丙丙丙改。`)
    // 对照栏里仍是最初原文
    expect(ai.liveHunks.value.every(hunk => ai.hunkTextFor(hunk.id) !== null)).toBe(true)
    expect(ai.compareRows.value.map(row => row.original).join(``)).toContain(`乙乙乙。`)
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
  })

  it(`取消：什么都不写`, async () => {
    useWhole()
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener(`abort`, () => reject(new DOMException(`aborted`, `AbortError`)))
    }))
    const pending = ai.start(`fresh`)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    ai.cancel()
    await pending
    expect(text()).toBe(wholeDoc)
    expect(ai.errorText.value).toBe(``)
    expect(ai.active.value).toBe(false)
  })

  it(`401：保留上一轮的结果`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    fetchMock.mockResolvedValueOnce(new Response(`{}`, { status: 401 }))
    await ai.start(`fresh`)
    expect(ai.errorText.value).toContain(`Key 无效`)
    expect(ai.active.value).toBe(true)
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
  })

  it(`「只纠错」预设自动走逐段：发出的是逐段的 JSON 数组请求`, async () => {
    useWhole()
    ai.settings.value.presetId = `proofread`
    replies.mockImplementation(units => units)
    await ai.start(`fresh`)
    expect(replies).toHaveBeenCalled()
    expect(wholeReplies).not.toHaveBeenCalled()
  })

  it(`mode 缺省（旧的设置对象）按逐段处理`, async () => {
    mount(wholeDoc)
    ai.settings.value = { presetId: `blunt`, intensity: `medium`, length: `keep`, extra: `` } as typeof ai.settings.value
    replies.mockImplementation(units => units)
    await ai.start(`fresh`)
    expect(replies).toHaveBeenCalled()
    expect(wholeReplies).not.toHaveBeenCalled()
  })

  it(`只有一块、两次都被拒收：不写入，提示有一部分不可用`, async () => {
    useWhole()
    wholeReplies.mockImplementation(() => `[乱写](https://example.com)`)
    await ai.start(`fresh`)
    expect(wholeReplies).toHaveBeenCalledTimes(2)
    expect(text()).toBe(wholeDoc)
    expect(ai.notice.value).toContain(`1 部分`)
    expect(ai.notice.value).toContain(`保持原样`)
    expect(ai.active.value).toBe(false)
  })

  it(`服务商返回原样：提示不需要改动`, async () => {
    useWhole()
    wholeReplies.mockImplementation(chunk => chunk)
    await ai.start(`fresh`)
    expect(text()).toBe(wholeDoc)
    expect(ai.notice.value).toContain(`不需要改动`)
  })

  it(`整篇超过字数上限：报错，不发请求`, async () => {
    useWhole(`# 标题\n\n${`字`.repeat(40001)}`)
    await ai.start(`fresh`)
    expect(ai.errorText.value).toContain(`4 万字`)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it(`describeScope：整篇模式按整篇范围的原文字数`, () => {
    useWhole(wholeDoc)
    expect(ai.describeScope(`fresh`)).toBe(`全文，约 ${wholeDoc.replace(/\s/gu, ``).length} 字`)
    const from = wholeDoc.indexOf(`乙乙乙`)
    useWhole(wholeDoc, { anchor: from, head: from + 1 })
    expect(ai.describeScope(`fresh`)).toBe(`选中部分所在的段落，约 4 字`)
  })
})

describe(`整篇重写：边界与细节`, () => {
  const TITLE_NEEDED = `必须以一个一级标题`
  const wholeDoc = `# 旧标题\n\n甲甲甲。\n\n乙乙乙。\n\n丙丙丙。`
  // 标题和乙段没动，两处改动隔开，免得句子比对把相邻的改动并成一处
  const wholeResult = `# 旧标题\n\n甲甲甲改。\n\n乙乙乙。\n\n丙丙丙改。`

  function useWhole(doc: string, selection?: { anchor: number, head: number }) {
    mount(doc, selection)
    ai.settings.value.mode = `whole`
  }

  it(`全角缩进的文章：发出去的块保留首段缩进，补出的标题首行没有缩进，其余段落各自保留缩进`, async () => {
    useWhole(`　　第一段内容。\n\n　　第二段内容。`)
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk) => {
      sent.push(chunk)
      return `# 补上的标题\n\n${chunk.replace(`第一段内容。`, `第一段内容更充实。`)}`
    })
    await ai.start(`fresh`)
    expect(sent).toEqual([`　　第一段内容。\n\n　　第二段内容。`])
    expect(text()).toBe(`# 补上的标题\n\n　　第一段内容更充实。\n\n　　第二段内容。`)
  })

  it(`字数上限按遮罩后的长度算：含 45000 字符 base64 图片的短文能发出请求，图片不进请求`, async () => {
    const image = `![图](data:image/png;base64,${`A`.repeat(45000)})`
    useWhole(`# 标题\n\n短文。\n\n${image}\n\n结尾。`)
    const sent: string[] = []
    wholeReplies.mockImplementation((chunk) => {
      sent.push(chunk)
      return chunk.replace(`短文。`, `短文改。`)
    })
    await ai.start(`fresh`)
    expect(ai.errorText.value).toBe(``)
    expect(sent).toHaveLength(1)
    expect(sent[0]).not.toContain(`base64`)
    expect(text()).toBe(`# 标题\n\n短文改。\n\n${image}\n\n结尾。`)
    // 换一版的预检查同样按遮罩后的长度：不会被图片挡住
    await ai.start(`regenerate`)
    expect(ai.errorText.value).toBe(``)
    expect(wholeReplies).toHaveBeenCalledTimes(2)
  })

  it(`遮罩后仍超过上限：整篇报超限；换一版在还原之前就报错，当前版本不丢`, async () => {
    useWhole(`# 标题\n\n甲甲甲。\n\n乙乙乙。`)
    wholeReplies.mockImplementation(chunk => chunk.replace(`甲甲甲。`, `甲甲甲改。`))
    await ai.start(`fresh`)
    const revised = text()
    view!.dispatch({ changes: { from: text().length, insert: `\n\n${`字`.repeat(40001)}` } })
    const withLong = text()
    wholeReplies.mockClear()
    await ai.start(`regenerate`)
    expect(ai.errorText.value).toContain(`4 万字`)
    expect(text()).toBe(withLong)
    expect(withLong.startsWith(revised)).toBe(true)
    expect(wholeReplies).not.toHaveBeenCalled()
  })

  it(`单击还原一处之后再全部撤销：合并段落的例子精确回到最初（含空行）`, async () => {
    // 末尾多一处句子改动：只剩一处时单击还原它，会话就结束了，没有「全部撤销」可点
    const original = `# 标题\n\n甲段的内容。\n\n乙段的内容。\n\n丙段的内容。\n\n丁段的内容。`
    useWhole(original)
    wholeReplies.mockImplementation(() => `# 新标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。\n\n丁段改了。`)
    await ai.start(`fresh`)
    const last = ai.liveHunks.value[ai.liveHunks.value.length - 1]
    expect(view!.state.sliceDoc(last.from, last.to)).toContain(`丁段改了`)
    ai.revertHunk(last.id)
    expect(text()).toBe(`# 新标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。\n\n丁段的内容。`)
    expect(ai.active.value).toBe(true)
    ai.revertAll()
    expect(text()).toBe(original)
  })

  it(`单击还原一处之后再全部撤销：拆段例子同理`, async () => {
    const original = `# 标题\n\n甲段的内容。乙段的内容。\n\n丙段的内容。\n\n丁段的内容。`
    useWhole(original)
    wholeReplies.mockImplementation(() => `# 新标题\n\n甲段的内容。\n\n乙段的内容。\n\n丙段的内容。\n\n丁段改了。`)
    await ai.start(`fresh`)
    const last = ai.liveHunks.value[ai.liveHunks.value.length - 1]
    ai.revertHunk(last.id)
    expect(ai.active.value).toBe(true)
    ai.revertAll()
    expect(text()).toBe(original)
  })

  it(`单击还原一处之后又在段内别处手改：全部撤销按行还原，对照栏里有改动的行（含被手改的）都回到最初原文`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    ai.revertHunk(ai.liveHunks.value[0].id)
    expect(text()).toBe(`# 旧标题\n\n甲甲甲。\n\n乙乙乙。\n\n丙丙丙改。`)
    view!.dispatch({ changes: { from: text().indexOf(`乙乙乙`), insert: `手` } })
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
  })

  it(`手改落在处之外、段之内（没改动的句子前插一个字）：全部撤销按行还原，不再什么都不动`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    view!.dispatch({ changes: { from: text().indexOf(`乙乙乙`), insert: `手` } })
    vi.mocked(toast.success).mockClear()
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
    // 提示的数字是实际还原的行数（甲、乙、丙三行），不是 0
    expect(toast.success).toHaveBeenCalledWith(`已还原 3 段`)
  })

  it(`全部撤销的提示数字：整段精确还原时是这一段还在会话里的处数`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    expect(ai.liveHunks.value).toHaveLength(2)
    vi.mocked(toast.success).mockClear()
    ai.revertAll()
    expect(text()).toBe(wholeDoc)
    expect(toast.success).toHaveBeenCalledWith(`已还原 2 处`)
  })

  it(`选区在中间、整篇没有一级标题：请求里不要求标题，输出没有标题也接受`, async () => {
    const doc = `甲甲甲。\n\n乙乙乙。\n\n丙丙丙。`
    const from = doc.indexOf(`乙乙乙`) + 1
    useWhole(doc, { anchor: from, head: from + 1 })
    wholeReplies.mockImplementation((chunk, system) => {
      expect(system).not.toContain(TITLE_NEEDED)
      return chunk.replace(`乙乙乙。`, `乙乙乙改。`)
    })
    await ai.start(`fresh`)
    expect(wholeReplies).toHaveBeenCalledTimes(1)
    expect(text()).toBe(`甲甲甲。\n\n乙乙乙改。\n\n丙丙丙。`)
  })

  it(`整篇已经有一级标题：不强制补标题，输出没有标题也接受`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation((chunk, system) => {
      expect(system).not.toContain(TITLE_NEEDED)
      return chunk.replace(`# 旧标题\n\n`, ``).replace(`甲甲甲。`, `甲甲甲改。`)
    })
    await ai.start(`fresh`)
    expect(wholeReplies).toHaveBeenCalledTimes(1)
    expect(text()).toBe(`甲甲甲改。\n\n乙乙乙。\n\n丙丙丙。`)
  })

  it(`原文有只含空格的空行：服务商原样返回，判为没有变化，正文不动`, async () => {
    const doc = `# 标题\n\n甲\n \n乙`
    useWhole(doc)
    wholeReplies.mockImplementation(chunk => chunk)
    await ai.start(`fresh`)
    expect(text()).toBe(doc)
    expect(ai.notice.value).toContain(`不需要改动`)
  })

  it(`原文有只含空格的空行：所有块都被拒收（原样代替）时也不改正文`, async () => {
    const doc = `# 标题\n\n甲\n \n乙`
    useWhole(doc)
    wholeReplies.mockImplementation(() => `[乱写](https://example.com)`)
    await ai.start(`fresh`)
    expect(text()).toBe(doc)
    expect(ai.notice.value).toContain(`1 部分`)
    expect(ai.active.value).toBe(false)
  })

  it(`会话中途切换模式：整篇改过一轮，设置改成逐段，继续仍是整篇请求`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    ai.settings.value.mode = `segment`
    wholeReplies.mockImplementation(chunk => chunk.replace(`乙乙乙。`, `乙乙乙改。`))
    replies.mockImplementation(units => units)
    await ai.start(`continue`)
    expect(wholeReplies).toHaveBeenCalledTimes(2)
    expect(replies).not.toHaveBeenCalled()
    expect(text()).toBe(`# 旧标题\n\n甲甲甲改。\n\n乙乙乙改。\n\n丙丙丙改。`)
  })

  it(`会话中途切换模式：换一版也沿用会话的模式；反过来逐段的会话不会因为设置改成整篇而变成整篇`, async () => {
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    ai.settings.value.mode = `segment`
    await ai.start(`regenerate`)
    expect(wholeReplies).toHaveBeenCalledTimes(2)
    ai.finish()

    mount(DOC)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    ai.settings.value.mode = `whole`
    replies.mockClear()
    wholeReplies.mockClear()
    replies.mockImplementation(units => units.map(unit => unit.replace(`甲。`, `甲改。`)))
    await ai.start(`continue`)
    expect(replies).toHaveBeenCalledTimes(1)
    expect(wholeReplies).not.toHaveBeenCalled()
    // 重新开始（fresh）才看设置
    wholeReplies.mockImplementation(chunk => chunk)
    await ai.start(`fresh`)
    expect(wholeReplies).toHaveBeenCalledTimes(1)
  })

  it(`sessionMode：整篇会话是 whole，逐段会话是 segment，会话结束后是 null`, async () => {
    expect(ai.sessionMode.value).toBeNull()
    useWhole(wholeDoc)
    wholeReplies.mockImplementation(() => wholeResult)
    await ai.start(`fresh`)
    expect(ai.sessionMode.value).toBe(`whole`)
    // 设置里的开关改了，会话的方式不变
    ai.settings.value.mode = `segment`
    expect(ai.sessionMode.value).toBe(`whole`)
    ai.finish()
    expect(ai.sessionMode.value).toBeNull()

    mount(DOC)
    ai.settings.value.mode = `segment`
    replies.mockImplementation(tweak)
    await ai.start(`fresh`)
    expect(ai.sessionMode.value).toBe(`segment`)
    ai.revertAll()
    expect(ai.sessionMode.value).toBeNull()
  })
})
