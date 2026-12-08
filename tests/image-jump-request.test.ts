import type { StateEffect } from '@codemirror/state'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

const unmountHooks: Array<() => void> = []
vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, onBeforeUnmount: (hook: () => void) => unmountHooks.push(hook) }
})

const transferStore = reactive({ requestJump: false, failedUrls: [] as string[] })
vi.mock('../apps/web/src/stores/imageTransfer', () => ({ useImageTransferStore: () => transferStore }))

const { scrollToImageRef, useImageJumpRequest } = await import('../apps/web/src/composables/useImageJumpRequest')

/** CodeMirror 内部的滚动目标（未导出类型），这里只看用到的字段 */
interface ScrollTargetLike {
  y: string
  range: { from: number }
}

/** 只暴露跳转要用的接口；真的 EditorView 在 jsdom 里会走 rAF 量字体 */
function fakeView(doc: string) {
  return {
    state: { doc: { toString: () => doc } },
    dispatch: vi.fn(),
    focus: vi.fn(),
  }
}

/**
 * 跳转要把图所在的行放到可视区中部：只用 scrollIntoView: true 时，该行会贴在滚动区底边，
 * 被浮动工具栏盖住一半。断言 dispatch 带的是居中的 scrollIntoView 效果，而不是事务上的 scrollIntoView 标志。
 */
function expectCenteredJump(view: ReturnType<typeof fakeView>, anchor: number) {
  expect(view.dispatch).toHaveBeenCalledTimes(1)
  const spec = view.dispatch.mock.calls[0]![0] as { selection: { anchor: number }, scrollIntoView?: boolean, effects?: StateEffect<ScrollTargetLike> | StateEffect<ScrollTargetLike>[] }
  expect(spec.selection).toEqual({ anchor })
  expect(spec.scrollIntoView).toBeUndefined()
  const effects = Array.isArray(spec.effects) ? spec.effects : [spec.effects]
  const scroll = effects.find(effect => effect?.value?.y === `center`)
  expect(scroll).toBeDefined()
  expect(scroll!.value.range.from).toBe(anchor)
}

async function flush() {
  await nextTick()
  await nextTick()
}

beforeEach(() => {
  // 上一条用例留下的监听要先停掉，否则它们会抢先把 requestJump 置回
  unmountHooks.splice(0).forEach(hook => hook())
  Object.assign(transferStore, { requestJump: false, failedUrls: [] })
})

describe(`scrollToImageRef`, () => {
  it(`光标落到这张图的地址上并滚到可见位置，焦点回到编辑器`, () => {
    const view = fakeView(`前文\n![a](https://a.com/x.png)`)
    expect(scrollToImageRef(view as never, `https://a.com/x.png`)).toBe(true)
    expectCenteredJump(view, 8)
    expect(view.focus).toHaveBeenCalled()
  })

  it(`真实编辑器接受这次跳转：光标落在地址上`, () => {
    const view = new EditorView({ state: EditorState.create({ doc: `前文\n![a](https://a.com/x.png)` }) })
    try {
      expect(scrollToImageRef(view, `https://a.com/x.png`)).toBe(true)
      expect(view.state.selection.main.head).toBe(8)
    }
    finally {
      // 没挂到 DOM 上的视图也会排一次 rAF 量字体，jsdom 量不了；用完即销毁
      view.destroy()
    }
  })

  it(`文档里已经没有这张图时返回 false，不动编辑器`, () => {
    const view = fakeView(`没有图`)
    expect(scrollToImageRef(view as never, `https://a.com/x.png`)).toBe(false)
    expect(view.dispatch).not.toHaveBeenCalled()
  })
})

describe(`useImageJumpRequest`, () => {
  it(`发布页发出请求后，等编辑区显示出来，再跳到第一张没存好的图并把请求置回`, async () => {
    const view = fakeView(`![a](https://a.com/1.png)\n![b](https://a.com/2.png)`)
    transferStore.failedUrls = [`https://a.com/2.png`, `https://a.com/1.png`]
    useImageJumpRequest(() => view as never)
    transferStore.requestJump = true
    expect(view.dispatch).not.toHaveBeenCalled()
    await flush()
    expect(transferStore.requestJump).toBe(false)
    expect(view.dispatch).toHaveBeenCalledTimes(1)
    // 第二张图的地址在文档里的位置
    expectCenteredJump(view, 31)
  })

  it(`第一张没存好的图已经不在文档里时，跳到下一张还在的`, async () => {
    const view = fakeView(`![b](https://a.com/2.png)`)
    transferStore.failedUrls = [`https://a.com/gone.png`, `https://a.com/2.png`]
    useImageJumpRequest(() => view as never)
    transferStore.requestJump = true
    await flush()
    expectCenteredJump(view, 5)
  })

  it(`重试已经成功、没有没存好的图时，只把请求置回，不乱跳`, async () => {
    const view = fakeView(`![b](https://img/u/s/2.png)`)
    useImageJumpRequest(() => view as never)
    transferStore.requestJump = true
    await flush()
    expect(transferStore.requestJump).toBe(false)
    expect(view.dispatch).not.toHaveBeenCalled()
  })

  it(`编辑器视图还没建好时不报错，请求也会被置回`, async () => {
    transferStore.failedUrls = [`https://a.com/1.png`]
    useImageJumpRequest(() => null)
    transferStore.requestJump = true
    await flush()
    expect(transferStore.requestJump).toBe(false)
  })

  it(`组件卸载后不再响应请求`, async () => {
    const view = fakeView(`![a](https://a.com/1.png)`)
    transferStore.failedUrls = [`https://a.com/1.png`]
    useImageJumpRequest(() => view as never)
    unmountHooks.forEach(hook => hook())
    transferStore.requestJump = true
    await flush()
    expect(view.dispatch).not.toHaveBeenCalled()
  })
})

describe(`汇总条和发布页走同一条跳转路径`, () => {
  it(`编辑器里汇总条的 jumpToImage 交给 scrollToImageRef，自己不再发贴边的 scrollIntoView`, () => {
    const editor = readFileSync(resolve(process.cwd(), `apps/web/src/views/CodemirrorEditor.vue`), `utf8`)
    const jump = /function jumpToImage\(url: string\) \{[\s\S]*?\n\}/.exec(editor)?.[0] ?? ``
    expect(jump).toContain(`scrollToImageRef(view, url)`)
    expect(jump).not.toContain(`scrollIntoView`)
    expect(editor).toContain(`useImageJumpRequest(`)
  })
})
