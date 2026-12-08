import type { Extension } from '@codemirror/state'
import { history, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const unmountHooks: Array<() => void> = []
vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, onBeforeUnmount: (hook: () => void) => unmountHooks.push(hook) }
})

const transferStore = {
  bind: vi.fn(),
  scan: vi.fn(),
  reset: vi.fn(),
  retry: vi.fn(),
  statusOf: vi.fn(),
  version: 0,
  queue: { entries: () => [] as Array<[string, unknown]> },
}
vi.mock('../apps/web/src/stores/imageTransfer', () => ({ useImageTransferStore: () => transferStore }))
vi.mock('../apps/web/src/composables/useImageUploader', () => ({ useImageUploader: () => ({ upload: vi.fn() }) }))
vi.mock('../apps/web/src/utils/toast', () => ({ toast: { error: vi.fn() } }))

const storage = vi.hoisted(() => ({
  imgHost: null as string | null,
  gate: null as Promise<void> | null,
}))
vi.mock('../apps/web/src/utils/storage', () => ({
  store: {
    get: async () => {
      await storage.gate
      return storage.imgHost
    },
  },
}))

const { applyImageReplacement, useImageAutoTransfer } = await import('../apps/web/src/composables/useImageAutoTransfer')

// 没挂到 DOM 上的视图也会排一次 rAF 量字体，jsdom 量不了；用完即销毁
const views: EditorView[] = []
afterEach(() => {
  views.splice(0).forEach(view => view.destroy())
})

function makeView(doc: string, extensions: Extension[] = []) {
  const view = new EditorView({ state: EditorState.create({ doc, extensions: [history(), ...extensions] }) })
  views.push(view)
  return view
}

describe(`applyImageReplacement`, () => {
  it(`只换图片语法里的地址`, () => {
    const view = makeView(`![a](https://a.com/x.png)\n\`https://a.com/x.png\``)
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(view.state.doc.toString()).toBe(`![a](https://img/u/s/1.png)\n\`https://a.com/x.png\``)
  })

  it(`替换不进撤销栈：撤销只撤用户自己的输入`, () => {
    const view = makeView(`![a](https://a.com/x.png)`)
    view.dispatch({ changes: { from: view.state.doc.length, insert: `\n用户输入` } })
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    undo(view)
    expect(view.state.doc.toString()).toBe(`![a](https://img/u/s/1.png)`)
  })

  it(`替换后再撤销，地址不会变回外链`, () => {
    const view = makeView(`![a](https://a.com/x.png)`)
    view.dispatch({ changes: { from: 0, insert: `前文\n` } })
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    undo(view)
    undo(view)
    expect(view.state.doc.toString()).toBe(`![a](https://img/u/s/1.png)`)
  })

  it(`文档里已经没有这个地址时什么也不做`, () => {
    const view = makeView(`没有图`)
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(view.state.doc.toString()).toBe(`没有图`)
  })

  it(`转存期间在图片前面继续写字，替换仍落在当前文档里图片的位置上`, () => {
    const view = makeView(`![a](https://a.com/x.png)`)
    // 入队时图片地址在偏移 5；用户随后在前面连续输入，偏移早已不是 5
    view.dispatch({ changes: { from: 0, insert: `第一段文字\n\n` } })
    view.dispatch({ changes: { from: 0, insert: `标题\n` } })
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(view.state.doc.toString()).toBe(`标题\n第一段文字\n\n![a](https://img/u/s/1.png)`)
  })

  it(`转存期间用户把图片挪到别处或又贴了一张，只换仍然指向该地址的引用`, () => {
    const view = makeView(`![a](https://a.com/x.png)\n![b](https://b.com/y.png)`)
    view.dispatch({ changes: { from: 0, to: 26, insert: `` } })
    view.dispatch({ changes: { from: view.state.doc.length, insert: `\n![c](https://a.com/x.png)` } })
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(view.state.doc.toString()).toBe(`![b](https://b.com/y.png)\n![c](https://img/u/s/1.png)`)
  })

  it(`替换事务带 image.transfer 标记，供编辑器监听器跳过重新扫描`, () => {
    const seen: boolean[] = []
    const listening = EditorView.updateListener.of((update) => {
      if (update.docChanged)
        seen.push(update.transactions.some(tr => tr.isUserEvent(`image.transfer`)))
    })
    const view = makeView(`![a](https://a.com/x.png)`, [listening])
    applyImageReplacement(view, `https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(seen).toEqual([true])
  })
})

/** 只暴露扫描要用的接口；真的 EditorView 在假计时器下会走 rAF 量字体，jsdom 不支持 */
function fakeView(initial: string) {
  let doc = initial
  return {
    state: { doc: { toString: () => doc } },
    dispatch: vi.fn(),
    edit(next: string) {
      doc = next
    },
  } as unknown as EditorView & { edit: (next: string) => void }
}

describe(`useImageAutoTransfer`, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    storage.imgHost = null
    storage.gate = null
    unmountHooks.length = 0
    Object.values(transferStore).forEach(value => typeof value === `function` && `mockReset` in value && value.mockReset())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it(`防抖后按当前文档扫描，不是按排队时的文档`, async () => {
    const view = fakeView(`![a](https://a.com/x.png)`)
    const auto = useImageAutoTransfer(() => view)
    auto.schedule()
    view.edit(`加了字\n![a](https://a.com/x.png)`)
    auto.schedule()
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).toHaveBeenCalledTimes(1)
    expect(transferStore.scan).toHaveBeenCalledWith(`加了字\n![a](https://a.com/x.png)`)
  })

  it(`绑定的替换回调落在当前编辑器视图上`, () => {
    const view = makeView(`![a](https://a.com/x.png)`)
    useImageAutoTransfer(() => view)
    const onReplace = transferStore.bind.mock.calls[0][1] as (from: string, to: string) => void
    onReplace(`https://a.com/x.png`, `https://img/u/s/1.png`)
    expect(view.state.doc.toString()).toBe(`![a](https://img/u/s/1.png)`)
  })

  it(`编辑器已销毁（取不到视图）时，转存完成的替换静默忽略`, () => {
    let view: EditorView | null = makeView(`![a](https://a.com/x.png)`)
    useImageAutoTransfer(() => view)
    const onReplace = transferStore.bind.mock.calls[0][1] as (from: string, to: string) => void
    view = null
    expect(() => onReplace(`https://a.com/x.png`, `https://img/u/s/1.png`)).not.toThrow()
  })

  it(`没开图片空间时不扫描`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.schedule()
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).not.toHaveBeenCalled()
  })

  it(`选了自定义图床时写稿不自动转存`, async () => {
    storage.imgHost = `github`
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.schedule()
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).not.toHaveBeenCalled()
  })

  it(`图床设为 default 时照常转存`, async () => {
    storage.imgHost = `default`
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.schedule()
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).toHaveBeenCalledTimes(1)
  })

  it(`切换稿子先重置队列再重新扫描`, async () => {
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.switchPost()
    expect(transferStore.reset).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).toHaveBeenCalledTimes(1)
  })

  it(`组件卸载时清掉待执行的扫描`, async () => {
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.schedule()
    unmountHooks.forEach(hook => hook())
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).not.toHaveBeenCalled()
  })

  it(`卸载发生在读图床配置期间，也不会再扫描`, async () => {
    let release!: () => void
    storage.gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const auto = useImageAutoTransfer(() => fakeView(`![a](https://a.com/x.png)`))
    auto.schedule()
    await vi.advanceTimersByTimeAsync(400)
    unmountHooks.forEach(hook => hook())
    release()
    await vi.advanceTimersByTimeAsync(1000)
    expect(transferStore.scan).not.toHaveBeenCalled()
  })

  it(`读图床配置期间又编辑了，扫描用的是读完之后的最新文档`, async () => {
    let release!: () => void
    storage.gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const view = fakeView(`![a](https://a.com/x.png)`)
    const auto = useImageAutoTransfer(() => view)
    auto.schedule()
    await vi.advanceTimersByTimeAsync(400)
    view.edit(`新字![a](https://a.com/x.png)`)
    release()
    await vi.advanceTimersByTimeAsync(10)
    expect(transferStore.scan).toHaveBeenCalledWith(`新字![a](https://a.com/x.png)`)
  })
})
