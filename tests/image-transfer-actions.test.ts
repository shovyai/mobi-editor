import type { Extension } from '@codemirror/state'
import { history, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const unmountHooks: Array<() => void> = []
vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, onBeforeUnmount: (hook: () => void) => unmountHooks.push(hook) }
})

interface Entry { status: `pending` | `running` | `done` | `failed`, code?: string, message?: string }
interface MockQueue { entries: () => Array<[string, Entry]>, forget: ReturnType<typeof vi.fn> }

vi.mock('../apps/web/src/stores/imageTransfer', async () => {
  const { reactive } = await import('vue')
  const mock = reactive({
    version: 0,
    queue: { entries: () => [], forget: vi.fn() } as MockQueue,
    entries: {} as Record<string, Entry>,
    bind: vi.fn(),
    scan: vi.fn(),
    reset: vi.fn(),
    retry: vi.fn(),
    statusOf: (url: string): Entry | undefined => mock.entries[url],
  })
  return { useImageTransferStore: () => mock }
})

const upload = vi.fn()
vi.mock('../apps/web/src/composables/useImageUploader', () => ({ useImageUploader: () => ({ upload }) }))
const toast = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn() }))
vi.mock('../apps/web/src/utils/toast', () => ({ toast }))
vi.mock('../apps/web/src/utils/storage', () => ({ store: { get: async () => null } }))

const { useImageAutoTransfer } = await import('../apps/web/src/composables/useImageAutoTransfer')
const { useImageTransferStore } = await import('../apps/web/src/stores/imageTransfer')
const { imageTransferDecorations } = await import('../apps/web/src/utils/image-transfer-field')

const store = useImageTransferStore() as unknown as {
  version: number
  queue: MockQueue
  entries: Record<string, Entry>
  retry: ReturnType<typeof vi.fn>
}

const URL_A = `https://a.com/1.png`

// 没挂到 DOM 上的视图也会排一次 rAF 量字体，jsdom 量不了；用完即销毁
const views: EditorView[] = []
function makeView(doc: string, extensions: Extension[] = []) {
  const parent = document.createElement(`div`)
  document.body.append(parent)
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [history(), imageTransferDecorations, ...extensions] }),
    parent,
  })
  views.push(view)
  return view
}

/** 模拟队列里的状态变化：改状态表，再像真 store 一样把 version 加一 */
function setEntries(entries: Record<string, Entry>) {
  store.entries = entries
  store.queue.entries = () => Object.entries(entries)
  store.version += 1
}

function buttons(view: EditorView) {
  return [...view.dom.querySelectorAll<HTMLButtonElement>(`.cm-image-transfer-actions button`)]
}

function buttonByName(view: EditorView, name: string) {
  const found = buttons(view).find(button => button.getAttribute(`aria-label`) === name)
  if (!found)
    throw new Error(`没找到按钮：${name}`)
  return found
}

beforeEach(() => {
  vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
  unmountHooks.length = 0
  store.entries = {}
  store.queue = { entries: () => [], forget: vi.fn() }
  store.version = 0
  store.retry.mockReset()
  upload.mockReset()
  toast.error.mockReset()
})

afterEach(() => {
  views.splice(0).forEach(view => view.destroy())
  unmountHooks.forEach(hook => hook())
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe(`转存状态同步到编辑器`, () => {
  it(`队列状态变化后，图片所在行加上对应样式`, async () => {
    const view = makeView(`![](${URL_A})\n文字`)
    useImageAutoTransfer(() => view)
    setEntries({ [URL_A]: { status: `running` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer--pending`)).not.toBeNull()
    setEntries({ [URL_A]: { status: `failed`, code: `FETCH_FORBIDDEN` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer--failed`)).not.toBeNull()
    expect(view.dom.querySelector(`.cm-image-transfer--pending`)).toBeNull()
    setEntries({ [URL_A]: { status: `done` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer`)).toBeNull()
  })

  it(`没存好的原因显示队列里记着的错误码对应的文案`, async () => {
    const view = makeView(`![](${URL_A})`)
    useImageAutoTransfer(() => view)
    setEntries({ [URL_A]: { status: `failed`, code: `FETCH_NOT_FOUND` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer-actions__reason`)?.textContent).toBe(`图片链接已经失效`)
  })

  it(`hEIC 这类队列文案表里没有的错误，显示错误自带的说明`, async () => {
    const view = makeView(`![](${URL_A})`)
    useImageAutoTransfer(() => view)
    setEntries({ [URL_A]: { status: `failed`, code: `HEIC`, message: `HEIC 照片请先转成 JPG` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer-actions__reason`)?.textContent).toBe(`HEIC 照片请先转成 JPG`)
  })

  it(`视图重建后下一次扫描把现有状态补发给新视图`, async () => {
    vi.useFakeTimers()
    try {
      setEntries({ [URL_A]: { status: `failed`, code: `TIMEOUT` } })
      let current = makeView(`![](${URL_A})`)
      const auto = useImageAutoTransfer(() => current)
      current.destroy()
      current = makeView(`![](${URL_A})`)
      expect(current.dom.querySelector(`.cm-image-transfer`)).toBeNull()
      auto.schedule()
      await vi.advanceTimersByTimeAsync(1000)
      expect(current.dom.querySelector(`.cm-image-transfer--failed`)).not.toBeNull()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it(`组件卸载后不再向视图派发`, async () => {
    const view = makeView(`![](${URL_A})`)
    useImageAutoTransfer(() => view)
    unmountHooks.forEach(hook => hook())
    setEntries({ [URL_A]: { status: `failed`, code: `TIMEOUT` } })
    await nextTick()
    expect(view.dom.querySelector(`.cm-image-transfer`)).toBeNull()
  })
})

describe(`没存好的三个操作`, () => {
  async function setup(doc = `![](${URL_A})`, extensions: Extension[] = []) {
    const view = makeView(doc, extensions)
    useImageAutoTransfer(() => view)
    setEntries({ [URL_A]: { status: `failed`, code: `TIMEOUT` } })
    await nextTick()
    return view
  }

  it(`重试交给队列重试这张图`, async () => {
    const view = await setup()
    buttonByName(view, `重试保存这张图片`).click()
    expect(store.retry).toHaveBeenCalledWith(URL_A)
  })

  it(`删除：图片独占一行时整行删掉，撤销能找回`, async () => {
    const view = await setup(`前\n![](${URL_A})\n后`)
    buttonByName(view, `删除这张图片`).click()
    expect(view.state.doc.toString()).toBe(`前\n后`)
    undo(view)
    expect(view.state.doc.toString()).toBe(`前\n![](${URL_A})\n后`)
  })

  it(`删除：同一行有文字时只删图片语法`, async () => {
    const view = await setup(`看这张 ![](${URL_A}) 很好`)
    buttonByName(view, `删除这张图片`).click()
    expect(view.state.doc.toString()).toBe(`看这张  很好`)
  })

  it(`删除的事务标成 delete.image，不带 image.transfer：编辑器会重新扫描，把已删的图从队列里忘掉`, async () => {
    const seen: Array<{ remove: boolean, transfer: boolean }> = []
    const listening = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        seen.push({
          remove: update.transactions.some(tr => tr.isUserEvent(`delete.image`)),
          transfer: update.transactions.some(tr => tr.isUserEvent(`image.transfer`)),
        })
      }
    })
    const view = await setup(`![](${URL_A})`, [listening])
    buttonByName(view, `删除这张图片`).click()
    expect(seen).toEqual([{ remove: true, transfer: false }])
  })

  describe(`换一张`, () => {
    /** 点「换一张」，拿到页面里造出来的文件选择框 */
    function openPicker(view: EditorView) {
      const click = vi.spyOn(HTMLInputElement.prototype, `click`).mockImplementation(() => {})
      buttonByName(view, `换一张图片`).click()
      return click.mock.contexts[0] as HTMLInputElement
    }

    function choose(input: HTMLInputElement, file: File) {
      Object.defineProperty(input, `files`, { value: [file], configurable: true })
      input.dispatchEvent(new Event(`change`))
    }

    const file = new File([`x`], `new.png`, { type: `image/png` })

    it(`只接受图片`, async () => {
      const view = await setup()
      const input = openPicker(view)
      expect(input.type).toBe(`file`)
      expect(input.accept).toBe(`image/*`)
    })

    it(`选好图片、传完后把正文里的地址换成新地址，并让队列忘掉旧地址；这次替换进撤销栈`, async () => {
      upload.mockResolvedValue(`https://img/u/s/new.png`)
      const view = await setup(`前\n![a](${URL_A})`)
      choose(openPicker(view), file)
      await vi.waitFor(() => expect(view.state.doc.toString()).toBe(`前\n![a](https://img/u/s/new.png)`))
      expect(upload).toHaveBeenCalledWith(file)
      expect(store.queue.forget).toHaveBeenCalledWith(URL_A)
      undo(view)
      expect(view.state.doc.toString()).toBe(`前\n![a](${URL_A})`)
    })

    it(`没选文件（取消）什么也不做`, async () => {
      const view = await setup()
      const input = openPicker(view)
      Object.defineProperty(input, `files`, { value: [], configurable: true })
      input.dispatchEvent(new Event(`change`))
      await nextTick()
      expect(upload).not.toHaveBeenCalled()
    })

    it(`上传失败时提示原因，正文不动`, async () => {
      upload.mockRejectedValue(Object.assign(new Error(`HEIC 照片请先转成 JPG`), { code: `HEIC` }))
      const view = await setup()
      choose(openPicker(view), file)
      await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(`HEIC 照片请先转成 JPG`))
      expect(view.state.doc.toString()).toBe(`![](${URL_A})`)
      expect(store.queue.forget).not.toHaveBeenCalled()
    })

    it(`用户主动跳过（没同意说明）时不弹错误`, async () => {
      upload.mockRejectedValue(Object.assign(new Error(`skip`), { code: `SKIPPED` }))
      const view = await setup()
      choose(openPicker(view), file)
      await vi.waitFor(() => expect(upload).toHaveBeenCalled())
      await nextTick()
      expect(toast.error).not.toHaveBeenCalled()
    })

    it(`上传期间换了稿子（队列已重建），结果丢弃，不改新稿子`, async () => {
      let finish!: (url: string) => void
      upload.mockReturnValue(new Promise<string>((resolve) => {
        finish = resolve
      }))
      const view = await setup()
      choose(openPicker(view), file)
      const oldQueue = store.queue
      store.queue = { entries: () => [], forget: vi.fn() }
      finish(`https://img/u/s/new.png`)
      await vi.waitFor(() => expect(upload).toHaveBeenCalled())
      await nextTick()
      expect(view.state.doc.toString()).toBe(`![](${URL_A})`)
      expect(oldQueue.forget).not.toHaveBeenCalled()
      expect(store.queue.forget).not.toHaveBeenCalled()
    })

    it(`上传期间图片已被删掉，不会误改别处，也不让队列忘掉`, async () => {
      let finish!: (url: string) => void
      upload.mockReturnValue(new Promise<string>((resolve) => {
        finish = resolve
      }))
      const view = await setup(`前\n![](${URL_A})`)
      choose(openPicker(view), file)
      view.dispatch({ changes: { from: 1, to: view.state.doc.length, insert: `` } })
      finish(`https://img/u/s/new.png`)
      await vi.waitFor(() => expect(upload).toHaveBeenCalled())
      await nextTick()
      expect(view.state.doc.toString()).toBe(`前`)
      expect(store.queue.forget).not.toHaveBeenCalled()
    })

    it(`同一张图上一次换图还没传完时，再点「换一张」不再开选择框`, async () => {
      upload.mockReturnValue(new Promise<string>(() => {}))
      const view = await setup()
      const click = vi.spyOn(HTMLInputElement.prototype, `click`).mockImplementation(function (this: HTMLInputElement) {
        choose(this, file)
      })
      buttonByName(view, `换一张图片`).click()
      buttonByName(view, `换一张图片`).click()
      expect(click).toHaveBeenCalledTimes(1)
      expect(upload).toHaveBeenCalledTimes(1)
    })
  })

  it(`卸载后按钮不再起作用`, async () => {
    const view = await setup()
    unmountHooks.forEach(hook => hook())
    buttonByName(view, `重试保存这张图片`).click()
    expect(store.retry).not.toHaveBeenCalled()
  })

  it(`新编辑器先挂上、旧编辑器后卸载：旧的卸载不会清掉新的按钮处理`, async () => {
    const oldView = makeView(`![](${URL_A})`)
    useImageAutoTransfer(() => oldView)
    const oldHooks = unmountHooks.splice(0)
    const newView = makeView(`![](${URL_A})`)
    useImageAutoTransfer(() => newView)
    oldHooks.forEach(hook => hook())
    setEntries({ [URL_A]: { status: `failed`, code: `TIMEOUT` } })
    await nextTick()
    buttonByName(newView, `重试保存这张图片`).click()
    expect(store.retry).toHaveBeenCalledWith(URL_A)
  })
})
