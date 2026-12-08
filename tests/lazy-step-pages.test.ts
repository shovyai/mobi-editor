import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

// 运行时测试：没有 vue 编译插件，.vue 一律换成替身
vi.mock(`@/components/ui/button`, async () => {
  const { defineComponent, h } = await import(`vue`)
  const Button = defineComponent({
    name: `ButtonStub`,
    setup: (_, { slots, attrs }) => () => h(`button`, attrs, slots.default?.()),
  })
  return { Button }
})

const MOTION = { x: 12, opacity: 0.4, duration: 200, easing: `ease` }

/** 桩 requestAnimationFrame：手动一帧一帧推进 */
function stubFrames() {
  let queue: FrameRequestCallback[] = []
  vi.stubGlobal(`requestAnimationFrame`, (cb: FrameRequestCallback) => {
    queue.push(cb)
    return queue.length
  })
  return {
    flush() {
      const run = queue
      queue = []
      for (const cb of run) cb(0)
    },
    get pending() {
      return queue.length
    },
  }
}

describe(`写页不再常驻挂载稿子页和发布页`, () => {
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`不再静态 import 两个视图，改从 lazy-pages 引入`, () => {
    expect(editor).not.toMatch(/import\s+\w+\s+from\s+['"]@\/views\/(?:DraftsView|PublishView)\.vue['"]/u)
    expect(editor).toMatch(/import\s*\{[^}]*DraftsViewAsync as DraftsView[^}]*\}\s*from\s*'@\/views\/lazy-pages'/u)
    expect(editor).toMatch(/import\s*\{[^}]*PublishViewAsync as PublishView[^}]*\}\s*from\s*'@\/views\/lazy-pages'/u)
  })

  it(`两个视图用 v-if 按需挂载，写页和排版页的 main 仍然 v-show`, () => {
    expect(editor).toContain(`<DraftsView v-if="step === 'drafts'" ref="draftsViewRef" />`)
    expect(editor).toContain(`<PublishView v-if="step === 'publish'" ref="publishViewRef" />`)
    expect(editor).not.toContain(`v-show="step === 'drafts'"`)
    expect(editor).not.toContain(`v-show="step === 'publish'"`)
    expect(editor).toContain(`<main v-show="step !== 'drafts' && step !== 'publish'"`)
  })

  it(`首屏空闲时预取两页的代码`, () => {
    expect(editor).toContain(`prefetchStepPages()`)
  })

  it(`入场动画的 watcher：同步调用 playStepEntryWhenReady，不再 await loader，带过期保护`, () => {
    const watcher = editor.slice(editor.indexOf(`watch(step, (to, from)`), editor.indexOf(`const editorRef = useTemplateRef`))
    // 再 await 一次 import() 会晚于异步组件自己的那次完成，页面先被画出来，rAF 才注册
    expect(watcher).not.toContain(`async (to, from)`)
    expect(watcher).not.toContain(`await`)
    expect(watcher).not.toContain(`loadDraftsView`)
    expect(watcher).not.toContain(`loadPublishView`)
    expect(watcher).not.toContain(`setTimeout`)
    expect(watcher).toContain(`playStepEntryWhenReady(() => (to === \`drafts\` ? draftsViewRef : publishViewRef).value?.$el, motion, () => step.value !== to)`)
    expect(watcher).not.toContain(`v-show 切换后`)
    // 编辑器不再引用 loader，只用异步组件和预取
    expect(editor).not.toMatch(/\bload(?:Drafts|Publish)View\b/u)
  })

  it(`apps/web/src 里只有 lazy-pages.ts 静态 import 这两个视图`, () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name)
        if (statSync(full).isDirectory())
          walk(full)
        else if (/\.(?:vue|ts|tsx)$/u.test(name))
          files.push(full)
      }
    }
    walk(resolve(ROOT, `apps/web/src`))
    const offenders = files
      .filter(file => /^\s*import\s[^\n]*['"]@\/views\/(?:DraftsView|PublishView)(?:\.vue)?['"]/mu.test(readFileSync(file, `utf8`)))
      .map(file => relative(ROOT, file).split(sep).join(`/`))
    expect(offenders).toEqual([])
  })
})

describe(`lazy-pages.ts 的源码约定`, () => {
  const source = read(`apps/web/src/views/lazy-pages.ts`)

  it(`导出两个 loader、两个异步组件和预取函数`, () => {
    expect(source).toMatch(/export const loadPublishView = \(\) => import\('@\/views\/PublishView\.vue'\)/u)
    expect(source).toMatch(/export const loadDraftsView = \(\) => import\('@\/views\/DraftsView\.vue'\)/u)
    expect(source).toContain(`export const PublishViewAsync`)
    expect(source).toContain(`export const DraftsViewAsync`)
    expect(source).toContain(`export function prefetchStepPages`)
  })

  it(`用 defineAsyncComponent，配了 loadingComponent 和 errorComponent，不做重试也没有外壳组件`, () => {
    expect(source).toContain(`defineAsyncComponent`)
    expect(source).not.toContain(`shallowRef`)
    expect(source).not.toContain(`retry`)
    expect(source).toContain(`loadingComponent`)
    expect(source).toContain(`errorComponent`)
    expect(source).not.toContain(`onError`)
  })

  it(`占位延迟是带注释的命名常量，类名只用令牌类`, () => {
    expect(source).toMatch(/const LOADING_DELAY_MS = 200/u)
    expect(source).toContain(`min-h-0 flex-1 bg-mobi-desk`)
    expect(source).toContain(`flex min-h-0 flex-1 bg-mobi-bg`)
    expect(source).not.toMatch(/(?:text|bg|border)-(?:red|gray|slate|zinc|neutral|stone|amber|blue|green)-\d{2,3}/u)
    expect(source).not.toMatch(/\d(?:px|rem)\b/u)
  })

  it(`「刷新页面」调用 location.reload，按钮来自 ui/button`, () => {
    expect(source).toContain(`location.reload()`)
    expect(source).toContain(`from '@/components/ui/button'`)
    expect(source).toContain(`页面加载失败`)
  })
})

describe(`prefetchStepPages：空闲时只预取代码`, () => {
  const loaded = { publish: 0, drafts: 0 }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    loaded.publish = 0
    loaded.drafts = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.doUnmock(`@/views/PublishView.vue`)
    vi.doUnmock(`@/views/DraftsView.vue`)
  })

  // 视图模块的工厂只在真正被 import 时执行一次，拿它当「loader 触发过」的信号
  function mockViews(failing = false) {
    vi.doMock(`@/views/PublishView.vue`, () => {
      loaded.publish++
      if (failing)
        throw new Error(`chunk 404`)
      return { default: { name: `PublishViewStub`, render: () => null } }
    })
    vi.doMock(`@/views/DraftsView.vue`, () => {
      loaded.drafts++
      if (failing)
        throw new Error(`chunk 404`)
      return { default: { name: `DraftsViewStub`, render: () => null } }
    })
  }

  it(`有 requestIdleCallback：注册回调时不加载，空闲回调里触发两个 loader`, async () => {
    mockViews()
    let idle: (() => void) | undefined
    vi.stubGlobal(`requestIdleCallback`, (cb: () => void) => {
      idle = cb
      return 1
    })
    const { prefetchStepPages } = await import(`@/views/lazy-pages`)
    prefetchStepPages()
    await vi.advanceTimersByTimeAsync(5000)
    expect(loaded).toEqual({ publish: 0, drafts: 0 })
    idle!()
    await vi.advanceTimersByTimeAsync(0)
    expect(loaded).toEqual({ publish: 1, drafts: 1 })
  })

  it(`没有 requestIdleCallback：退回 setTimeout，同样只在回调里加载`, async () => {
    mockViews()
    vi.stubGlobal(`requestIdleCallback`, undefined)
    const { prefetchStepPages } = await import(`@/views/lazy-pages`)
    prefetchStepPages()
    expect(loaded).toEqual({ publish: 0, drafts: 0 })
    await vi.runAllTimersAsync()
    expect(loaded).toEqual({ publish: 1, drafts: 1 })
  })

  it(`loader 失败不产生未处理的 rejection`, async () => {
    mockViews(true)
    const unhandled = vi.fn()
    process.on(`unhandledRejection`, unhandled)
    vi.stubGlobal(`requestIdleCallback`, (cb: () => void) => {
      cb()
      return 1
    })
    const { prefetchStepPages } = await import(`@/views/lazy-pages`)
    prefetchStepPages()
    await vi.runAllTimersAsync()
    // unhandledRejection 在微任务清空后的 process tick 才触发，真实定时器让出一次
    vi.useRealTimers()
    await new Promise(done => setTimeout(done, 20))
    process.off(`unhandledRejection`, unhandled)
    expect(loaded).toEqual({ publish: 1, drafts: 1 })
    expect(unhandled).not.toHaveBeenCalled()
  })
})

describe(`失败页只有「刷新页面」`, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ``
  })

  function mountPage(Page: unknown) {
    return import(`vue`).then(({ createApp, h }) => {
      const host = document.createElement(`div`)
      document.body.appendChild(host)
      const app = createApp({ render: () => h(Page as never) })
      app.config.warnHandler = () => {}
      app.config.errorHandler = () => {}
      app.mount(host)
      return { app, host }
    })
  }

  it(`加载失败显示一句提示和「刷新页面」，没有「重试」，点刷新调用 location.reload`, async () => {
    const { createAsyncPage } = await import(`@/views/lazy-pages`)
    const reload = vi.fn()
    vi.stubGlobal(`location`, { ...window.location, reload })
    const { app, host } = await mountPage(createAsyncPage(() => Promise.reject(new Error(`chunk 404`)), `flex min-h-0 flex-1 bg-mobi-bg`))
    await new Promise(done => setTimeout(done, 0))

    expect(host.textContent).toContain(`页面加载失败`)
    expect([...host.querySelectorAll(`button`)].map(b => b.textContent)).toEqual([`刷新页面`])
    expect(host.textContent).not.toContain(`重试`)
    host.querySelector(`button`)!.click()
    expect(reload).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  it(`失败页铺满和正常页同一块区域`, async () => {
    const { createAsyncPage } = await import(`@/views/lazy-pages`)
    const { app, host } = await mountPage(createAsyncPage(() => Promise.reject(new Error(`chunk 404`)), `min-h-0 flex-1 bg-mobi-desk`))
    await new Promise(done => setTimeout(done, 0))
    const box = host.firstElementChild as HTMLElement
    expect(box.className).toContain(`min-h-0 flex-1 bg-mobi-desk`)
    expect(box.getAttribute(`role`)).toBe(`alert`)
    app.unmount()
  })

  it(`v-if 挂上后，等 loader，再在 rAF 里等到真元素才播（和 CodemirrorEditor 同一顺序）`, async () => {
    const { createApp, defineComponent, h, ref } = await import(`vue`)
    const { createAsyncPage } = await import(`@/views/lazy-pages`)
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const Real = defineComponent({ name: `Real`, setup: () => () => h(`section`, { id: `real` }, `真页面`) })
    const loader = () => Promise.resolve({ __esModule: true, default: Real })
    const Page = createAsyncPage(loader, `min-h-0 flex-1 bg-mobi-desk`)

    const raf = stubFrames()
    const animate = vi.fn()
    // jsdom 没有 Element.prototype.animate
    ;(Element.prototype as unknown as { animate: unknown }).animate = animate

    const open = ref(false)
    const pageRef = ref<{ $el: Element } | null>(null)
    const host = document.createElement(`div`)
    document.body.appendChild(host)
    const app = createApp({ render: () => (open.value ? h(Page, { ref: pageRef }) : null) })
    app.mount(host)

    open.value = true
    await loader()
    playStepEntryWhenReady(() => pageRef.value?.$el, MOTION, () => false)
    // 微任务（异步组件解析、重渲染）都在第一帧回调之前跑完
    await Promise.resolve()
    await new Promise<void>(done => queueMicrotask(done))
    raf.flush()
    for (let i = 0; i < 8 && !animate.mock.calls.length; i++) {
      await new Promise<void>(done => setTimeout(done))
      raf.flush()
    }

    expect(animate).toHaveBeenCalledTimes(1)
    expect((pageRef.value?.$el as Element).id).toBe(`real`)
    app.unmount()
    delete (Element.prototype as unknown as { animate?: unknown }).animate
  })
})

describe(`playStepEntryWhenReady：赶在第一次绘制前播放入场`, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function makeEl() {
    const el = document.createElement(`section`)
    const animate = vi.fn()
    ;(el as unknown as { animate: unknown }).animate = animate
    return { el, animate }
  }

  it(`el 一开始就是真元素：第 1 帧就播，只播一次`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const { el, animate } = makeEl()
    playStepEntryWhenReady(() => el, MOTION, () => false)
    expect(animate).not.toHaveBeenCalled()
    raf.flush()
    expect(animate).toHaveBeenCalledTimes(1)
    expect(raf.pending).toBe(0)
    raf.flush()
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it(`第 1 帧还是注释节点不播，第 2 帧变成真元素才播一次`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const { el, animate } = makeEl()
    let current: Element | Comment = document.createComment(``)
    playStepEntryWhenReady(() => current as Element, MOTION, () => false)
    raf.flush()
    expect(animate).not.toHaveBeenCalled()
    expect(raf.pending).toBe(1)
    current = el
    raf.flush()
    expect(animate).toHaveBeenCalledTimes(1)
    expect(raf.pending).toBe(0)
  })

  it(`isStale 为真：不播，也不再排下一帧`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const { el, animate } = makeEl()
    let stale = false
    playStepEntryWhenReady(() => el, MOTION, () => stale)
    stale = true
    raf.flush()
    expect(animate).not.toHaveBeenCalled()
    expect(raf.pending).toBe(0)
  })

  it(`等帧过程中变成过期：停止`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const { animate } = makeEl()
    let stale = false
    playStepEntryWhenReady(() => document.createComment(``) as unknown as Element, MOTION, () => stale)
    raf.flush()
    expect(raf.pending).toBe(1)
    stale = true
    raf.flush()
    expect(animate).not.toHaveBeenCalled()
    expect(raf.pending).toBe(0)
  })

  it(`maxFrames 用完仍没有真元素：静默放弃，不抛错`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const getEl = vi.fn(() => document.createComment(``) as unknown as Element)
    playStepEntryWhenReady(getEl, MOTION, () => false, 3)
    expect(() => {
      for (let i = 0; i < 10; i++) raf.flush()
    }).not.toThrow()
    expect(getEl).toHaveBeenCalledTimes(3)
    expect(raf.pending).toBe(0)
  })

  it(`默认最多等 60 帧（约 1 秒，覆盖冷加载 chunk）`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const getEl = vi.fn(() => null)
    playStepEntryWhenReady(getEl, MOTION, () => false)
    for (let i = 0; i < 100; i++) raf.flush()
    expect(getEl).toHaveBeenCalledTimes(60)
  })

  it(`motion 为空（没有入场）：什么都不做`, async () => {
    const { playStepEntryWhenReady } = await import(`@/utils/motion`)
    const raf = stubFrames()
    const { el, animate } = makeEl()
    playStepEntryWhenReady(() => el, null, () => false)
    raf.flush()
    expect(animate).not.toHaveBeenCalled()
  })
})
