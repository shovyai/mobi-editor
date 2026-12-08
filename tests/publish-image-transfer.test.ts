import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const flags = vi.hoisted(() => ({ enabled: true }))
vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => flags.enabled }))

const transferStore = reactive({
  summary: { pending: 0, failed: 0, done: 0 },
  requestJump: false,
  scan: vi.fn(),
  untracked: vi.fn((_doc: string) => 0),
})
vi.mock('../apps/web/src/stores/imageTransfer', () => ({ useImageTransferStore: () => transferStore }))

const postStore = reactive({ currentPost: { content: `![](https://a.com/1.png)` } as { content: string } | null })
vi.mock('../apps/web/src/stores/post', () => ({ usePostStore: () => postStore }))

const editorStore = reactive({ getContent: vi.fn(() => `![](https://a.com/live.png)`) })
vi.mock('../apps/web/src/stores/editor', () => ({ useEditorStore: () => editorStore }))

const uiStore = reactive({ step: `publish` as string })
vi.mock('../apps/web/src/stores/ui', () => ({ useUIStore: () => uiStore }))

const { usePublishImageTransfer } = await import('../apps/web/src/composables/usePublishImageTransfer')

beforeEach(() => {
  flags.enabled = true
  Object.assign(transferStore, { summary: { pending: 0, failed: 0, done: 0 }, requestJump: false })
  transferStore.scan.mockReset()
  transferStore.untracked.mockReset()
  transferStore.untracked.mockReturnValue(0)
  postStore.currentPost = { content: `![](https://a.com/1.png)` }
  editorStore.getContent.mockReset()
  editorStore.getContent.mockReturnValue(`![](https://a.com/live.png)`)
  uiStore.step = `publish`
})

describe(`发布页读取转存状态`, () => {
  it(`汇总直接取自转存队列，随队列变化`, () => {
    const { summary } = usePublishImageTransfer()
    expect(summary.value).toEqual({ pending: 0, failed: 0, done: 0 })
    transferStore.summary = { pending: 1, failed: 2, done: 3 }
    expect(summary.value).toEqual({ pending: 1, failed: 2, done: 3 })
  })

  it(`还没进队列的待转存图算作正在存：扫描没轮到它们时，检查不能提前通过`, () => {
    transferStore.untracked.mockReturnValue(2)
    transferStore.summary = { pending: 1, failed: 0, done: 0 }
    const { summary } = usePublishImageTransfer()
    expect(summary.value.pending).toBe(3)
    // 用稿子当前内容去数，不是上一次扫描时的旧文档
    expect(transferStore.untracked).toHaveBeenCalledWith(`![](https://a.com/1.png)`)
  })

  it(`没开图片空间时不报任何转存状态`, () => {
    flags.enabled = false
    transferStore.untracked.mockReturnValue(5)
    transferStore.summary = { pending: 1, failed: 2, done: 0 }
    const { summary, scanNow } = usePublishImageTransfer()
    expect(summary.value).toEqual({ pending: 0, failed: 0, done: 0 })
    scanNow()
    expect(transferStore.scan).not.toHaveBeenCalled()
  })

  it(`进发布页时用编辑器里此刻的内容扫一遍，自定义图床用户的图也在这里入队`, () => {
    const { scanNow } = usePublishImageTransfer()
    scanNow()
    expect(transferStore.scan).toHaveBeenCalledTimes(1)
    expect(transferStore.scan).toHaveBeenCalledWith(`![](https://a.com/live.png)`)
  })

  it(`编辑器还没拿到内容时退回稿子里存的内容，不会拿空文档把队列清掉`, () => {
    editorStore.getContent.mockReturnValue(``)
    const { scanNow } = usePublishImageTransfer()
    scanNow()
    expect(transferStore.scan).toHaveBeenCalledWith(`![](https://a.com/1.png)`)
  })

  it(`「去处理」回到写稿页，并请编辑器跳到第一张没存好的图`, () => {
    const { fixImages } = usePublishImageTransfer()
    fixImages()
    expect(uiStore.step).toBe(`write`)
    expect(transferStore.requestJump).toBe(true)
  })
})
