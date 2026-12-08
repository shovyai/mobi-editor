import type { ObsidianBridge, ObsidianBridgeOptions } from '@/embed/obsidian-bridge'
import type { Post } from '@/stores/post'
import { createAck, createInit, createUpdate } from '@mobi/shared/utils/obsidian-protocol'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { isObsidianEmbed, startObsidianBridge } from '@/embed/obsidian-bridge'
import { useObsidianEmbed } from '@/embed/use-obsidian-embed'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { trackContentEdit } from '@/utils/telemetry'
import { toast } from '@/utils/toast'

vi.mock(`@/embed/obsidian-bridge`, () => ({
  isObsidianEmbed: vi.fn(),
  startObsidianBridge: vi.fn(),
}))

vi.mock(`@/utils/telemetry`, () => ({ trackContentEdit: vi.fn() }))

vi.mock(`@/utils/toast`, () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), dismiss: vi.fn() } }))

vi.mock(`@/stores/accountProfile`, () => ({
  useAccountProfileStore: () => ({ currentProfileId: `p1` }),
}))

vi.mock(`@/stores/editor`, async () => {
  const { reactive } = await import(`vue`)
  const store = reactive({ editor: null as object | null, importContent: vi.fn(), getContent: vi.fn(() => ``) })
  return { useEditorStore: () => store }
})

vi.mock(`@/stores/post`, async () => {
  const { reactive } = await import(`vue`)
  const store = reactive({
    posts: [] as Post[],
    currentPostId: ``,
    getPostById(id: string) {
      return store.posts.find(post => post.id === id)
    },
    get currentPost() {
      return store.getPostById(store.currentPostId)
    },
    addPost: vi.fn((title: string) => {
      const post: Post = {
        id: `new-${store.posts.length}`,
        title,
        content: ``,
        history: [],
        createDatetime: new Date(),
        updateDatetime: new Date(),
      }
      store.posts.push(post)
      store.currentPostId = post.id
      return post
    }),
    updatePostContent(id: string, content: string) {
      const post = store.getPostById(id)
      if (post)
        post.content = content
    },
  })
  return { usePostStore: () => store }
})

const editorStore = useEditorStore()
const postStore = usePostStore()
const init = createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文` })
let bridge: ObsidianBridge

function mountComposable() {
  const app = createApp({
    setup() {
      useObsidianEmbed()
      return () => null
    },
  })
  app.mount(document.createElement(`div`))
  return app
}

/** 取出组合函数传给 startObsidianBridge 的选项 */
function bridgeOptions(): ObsidianBridgeOptions {
  return vi.mocked(startObsidianBridge).mock.calls[0][0]
}

describe(`useObsidianEmbed`, () => {
  beforeEach(() => {
    vi.mocked(isObsidianEmbed).mockReturnValue(true)
    bridge = { post: vi.fn(), stop: vi.fn() }
    vi.mocked(startObsidianBridge).mockReturnValue(bridge)
    editorStore.editor = {}
    vi.mocked(editorStore.getContent).mockImplementation(() => postStore.currentPost?.content ?? ``)
    postStore.posts.length = 0
    postStore.currentPostId = ``
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it(`非嵌入时不启动桥接`, () => {
    vi.mocked(isObsidianEmbed).mockReturnValue(false)
    mountComposable()
    expect(startObsidianBridge).not.toHaveBeenCalled()
  })

  it(`嵌入时给 html 加 obsidian-embed 类，卸载后去掉；非嵌入不加`, () => {
    const root = document.documentElement
    vi.mocked(isObsidianEmbed).mockReturnValue(false)
    const plain = mountComposable()
    expect(root.classList.contains(`obsidian-embed`)).toBe(false)
    plain.unmount()

    vi.mocked(isObsidianEmbed).mockReturnValue(true)
    const embedded = mountComposable()
    expect(root.classList.contains(`obsidian-embed`)).toBe(true)
    embedded.unmount()
    expect(root.classList.contains(`obsidian-embed`)).toBe(false)
  })

  it(`嵌入时启动一次桥接，并带上版本号`, () => {
    mountComposable()
    expect(startObsidianBridge).toHaveBeenCalledTimes(1)
    expect(bridgeOptions()).toMatchObject({ win: window, appVersion: expect.any(String) })
  })

  it(`收到 init 后新建稿子、载入编辑器并提示`, async () => {
    mountComposable()
    await bridgeOptions().onInit(init)
    expect(postStore.posts).toHaveLength(1)
    expect(postStore.posts[0]).toMatchObject({ title: `标题`, content: `# 正文`, obsidianPath: `a.md` })
    expect(editorStore.importContent).toHaveBeenCalledWith(`# 正文`)
    expect(trackContentEdit).toHaveBeenCalledWith(`file`, 4)
    expect(toast.success).toHaveBeenCalledWith(`已从 Obsidian 载入「标题」`)
  })

  it(`同一路径再次送入时复用稿子，旧内容进历史`, async () => {
    mountComposable()
    await bridgeOptions().onInit(init)
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `新正文` }))
    expect(postStore.posts).toHaveLength(1)
    expect(postStore.posts[0].content).toBe(`新正文`)
    expect(postStore.posts[0].history[0].content).toBe(`# 正文`)
    expect(postStore.currentPostId).toBe(postStore.posts[0].id)
    expect(toast.success).toHaveBeenLastCalledWith(`已从 Obsidian 更新「标题」，旧内容在历史里`)
  })

  it(`编辑器还没就绪时先等待，就绪后才载入`, async () => {
    editorStore.editor = null
    mountComposable()
    const pending = bridgeOptions().onInit(init)
    await Promise.resolve()
    expect(editorStore.importContent).not.toHaveBeenCalled()
    expect(postStore.posts).toHaveLength(0)
    editorStore.editor = {}
    await pending
    expect(editorStore.importContent).toHaveBeenCalledWith(`# 正文`)
    expect(postStore.posts).toHaveLength(1)
  })

  it(`编辑器 5 秒内一直没就绪时报错，不载入`, async () => {
    vi.useFakeTimers()
    editorStore.editor = null
    mountComposable()
    const pending = bridgeOptions().onInit(init)
    const settled = expect(pending).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(5000)
    await settled
    expect(editorStore.importContent).not.toHaveBeenCalled()
    expect(postStore.posts).toHaveLength(0)
  })

  it(`卸载应用时调用桥接的停止函数`, () => {
    const app = mountComposable()
    expect(bridge.stop).not.toHaveBeenCalled()
    app.unmount()
    expect(bridge.stop).toHaveBeenCalledTimes(1)
  })

  it(`协议版本不一致时弹出错误提示`, () => {
    mountComposable()
    bridgeOptions().onProtocolMismatch?.(99)
    expect(toast.error).toHaveBeenCalledWith(`Obsidian 插件与墨笔的协议版本不一致，请更新插件`)
  })

  it(`写回开启：当前稿子正文变化 1.5 秒后向宿主发 change`, async () => {
    vi.useFakeTimers()
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    postStore.posts[0].content = `# 正文\n新增`
    await nextTick()
    await vi.advanceTimersByTimeAsync(1499)
    expect(bridge.post).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(bridge.post).toHaveBeenCalledWith(expect.objectContaining({ type: `change`, docId: `a.md`, markdown: `# 正文\n新增`, force: false }))
  })

  it(`写回开启：稿子早已存在且已是当前稿子（刷新页面后的常见情况）时，正文变化同样会发 change`, async () => {
    vi.useFakeTimers()
    postStore.posts.push({ id: `old`, title: `标题`, content: `# 正文`, history: [], createDatetime: new Date(), updateDatetime: new Date(), obsidianPath: `a.md` })
    postStore.currentPostId = `old`
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    postStore.posts[0].content = `# 正文\n新增`
    await nextTick()
    await vi.advanceTimersByTimeAsync(1500)
    expect(bridge.post).toHaveBeenCalledWith(expect.objectContaining({ type: `change`, docId: `a.md`, markdown: `# 正文\n新增` }))
  })

  it(`写回关闭：正文变化不发 change`, async () => {
    vi.useFakeTimers()
    mountComposable()
    await bridgeOptions().onInit(init)
    postStore.posts[0].content = `# 正文\n新增`
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(bridge.post).not.toHaveBeenCalled()
  })

  it(`写回开启：别的稿子的正文变化不会被写进这篇笔记`, async () => {
    vi.useFakeTimers()
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    const other = postStore.addPost(`别的稿子`, null)
    postStore.updatePostContent(other.id, `完全无关的内容`)
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(bridge.post).not.toHaveBeenCalled()
  })

  it(`收到不冲突的 update：应用到稿子并回 ack`, async () => {
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    await bridgeOptions().onUpdate?.(createUpdate({ docId: `a.md`, markdown: `笔记里的新正文`, assets: {}, force: false }))
    expect(postStore.posts[0].content).toBe(`笔记里的新正文`)
    expect(postStore.posts[0].history[0].content).toBe(`# 正文`)
    expect(bridge.post).toHaveBeenCalledWith(createAck(`a.md`))
  })

  it(`墨笔里刚输入、还没写进稿子（编辑器 300 毫秒防抖内）时收到 update：按冲突处理，不覆盖`, async () => {
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    vi.mocked(editorStore.getContent).mockReturnValue(`# 正文\n刚输入的`)
    await bridgeOptions().onUpdate?.(createUpdate({ docId: `a.md`, markdown: `笔记里的`, assets: {}, force: false }))
    expect(toast.warning).toHaveBeenCalled()
    expect(editorStore.importContent).toHaveBeenCalledTimes(1)
    expect(bridge.post).not.toHaveBeenCalledWith(createAck(`a.md`))
  })

  it(`强制 update 替换内容前，先把编辑器里还没存的内容记进历史`, async () => {
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    vi.mocked(editorStore.getContent).mockReturnValue(`# 正文\n刚输入的`)
    await bridgeOptions().onUpdate?.(createUpdate({ docId: `a.md`, markdown: `笔记里的`, assets: {}, force: true }))
    expect(postStore.posts[0].content).toBe(`笔记里的`)
    expect(postStore.posts[0].history[0].content).toBe(`# 正文\n刚输入的`)
  })

  it(`和笔记冲突时弹出带两个选项的提示`, async () => {
    mountComposable()
    await bridgeOptions().onInit(createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 正文`, writeBack: true }))
    postStore.posts[0].content = `# 正文\n我的改动`
    await bridgeOptions().onUpdate?.(createUpdate({ docId: `a.md`, markdown: `笔记里的`, assets: {}, force: false }))
    expect(toast.warning).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      id: `obsidian-conflict`,
      action: expect.objectContaining({ label: `用笔记版本` }),
      cancel: expect.objectContaining({ label: `用墨笔版本` }),
    }))
    expect(postStore.posts[0].content).toContain(`我的改动`)
  })
})
