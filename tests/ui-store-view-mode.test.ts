import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

// ui.ts 整个文件靠 unplugin-auto-import 注入 vue / pinia / @vueuse 的全局函数，
// 这里用真实实现手动 stub 上去，让 store 能在 vitest 里原样跑起来。
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const vue = await import(`vue`)
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { useDark, useToggle } = requireFromWeb(`@vueuse/core`) as typeof import('@vueuse/core')

for (const [name, value] of Object.entries({
  ref: vue.ref,
  computed: vue.computed,
  watch: vue.watch,
  onMounted: vue.onMounted,
  onBeforeUnmount: vue.onBeforeUnmount,
  defineStore,
  useDark,
  useToggle,
}))
  vi.stubGlobal(name, value)

const { useUIStore } = await import(`@/stores/ui`)

describe(`ui store：AI 并排对照收起预览不应该写进用户偏好`, () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  // 等待异步落盘完成
  async function flushPersist() {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve()
      await new Promise(r => setTimeout(r, 0))
    }
  }

  it(`进入并排：界面显示 edit，但落盘的 viewMode 仍是用户原来的偏好`, async () => {
    const ui = useUIStore()
    await flushPersist()
    // 用户本来的偏好是「纯预览」（故意选一个不等于默认值 split 的档，免得赋值因为值没变而不触发落盘）
    ui.setViewModeByUser(`preview`)
    await flushPersist()
    expect(localStorage.getItem(`viewMode`)).toBe(`preview`)

    // 模拟整篇 AI 改写进入并排对照：收起预览
    ui.setViewModeCompareOverride(`edit`)
    await flushPersist()

    expect(ui.viewMode).toBe(`edit`)
    // 关键断言：落盘的用户偏好没被这次临时收起改掉
    expect(localStorage.getItem(`viewMode`)).toBe(`preview`)
  })

  it(`退出并排：界面回到用户原来的模式，落盘的偏好从没被动过`, async () => {
    const ui = useUIStore()
    await flushPersist()
    ui.setViewModeByUser(`preview`)
    await flushPersist()

    ui.setViewModeCompareOverride(`edit`)
    expect(ui.viewMode).toBe(`edit`)

    // 退出对照（切到行内或会话结束）：清掉临时顶替
    ui.setViewModeCompareOverride(null)
    expect(ui.viewMode).toBe(`preview`)
    await flushPersist()
    expect(localStorage.getItem(`viewMode`)).toBe(`preview`)
  })

  it(`并排期间刷新页面（store 重新从本地存储读取）：预览不会永久消失`, async () => {
    const first = useUIStore()
    await flushPersist()
    first.setViewModeByUser(`preview`)
    await flushPersist()
    first.setViewModeCompareOverride(`edit`)
    await flushPersist()

    // 刷新页面：新开一个 pinia，store 重新从 localStorage 读取初始值
    setActivePinia(createPinia())
    const second = useUIStore()
    expect(second.viewMode).toBe(`preview`)
  })
})

describe(`ui store：目录显示偏好用的是原来的存储键，默认显示`, () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  async function flushPersist() {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve()
      await new Promise(r => setTimeout(r, 0))
    }
  }

  it(`没有旧键时，新建 store 后目录显示偏好默认 true`, () => {
    const ui = useUIStore()
    expect(ui.isOutlineShown).toBe(true)
  })

  it(`旧键 isShowFloatingToc 存着 true：目录显示偏好读出来仍是 true`, () => {
    localStorage.setItem(`MOBI__isShowFloatingToc`, `true`)
    const ui = useUIStore()
    expect(ui.isOutlineShown).toBe(true)
  })

  it(`旧键 isShowFloatingToc 存着 false：目录显示偏好读出来保持 false，不会被默认值盖掉`, () => {
    localStorage.setItem(`MOBI__isShowFloatingToc`, `false`)
    const ui = useUIStore()
    expect(ui.isOutlineShown).toBe(false)
  })

  it(`旧键不会被清掉（语义和原来一致，不需要迁移）`, () => {
    localStorage.setItem(`MOBI__isShowFloatingToc`, `true`)
    useUIStore()
    expect(localStorage.getItem(`MOBI__isShowFloatingToc`)).toBe(`true`)
  })

  it(`切换偏好后落盘到同一个键 isShowFloatingToc`, async () => {
    const ui = useUIStore()
    await flushPersist()
    expect(ui.isOutlineShown).toBe(true)
    ui.toggleOutlineShown()
    await flushPersist()
    expect(localStorage.getItem(`MOBI__isShowFloatingToc`)).toBe(`false`)
  })
})

describe(`ui store：目录浮层开合状态不落盘`, () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  async function flushPersist() {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve()
      await new Promise(r => setTimeout(r, 0))
    }
  }

  it(`默认收起`, () => {
    const ui = useUIStore()
    expect(ui.isFloatingTocOpen).toBe(false)
  })

  it(`展开后不写入本地存储（新键从未发布过，不需要持久化）`, async () => {
    const ui = useUIStore()
    await flushPersist()
    ui.toggleFloatingTocOpen()
    await flushPersist()
    expect(ui.isFloatingTocOpen).toBe(true)
    expect(localStorage.getItem(`MOBI__isFloatingTocOpen`)).toBeNull()
    expect(localStorage.getItem(`isFloatingTocOpen`)).toBeNull()
  })

  it(`和目录显示偏好是两个独立状态：切换浮层不影响偏好，也不影响旧键`, async () => {
    const ui = useUIStore()
    await flushPersist()
    ui.toggleFloatingTocOpen()
    await flushPersist()
    expect(ui.isOutlineShown).toBe(true)
    expect(localStorage.getItem(`MOBI__isShowFloatingToc`)).toBeNull()
  })
})

describe(`component library navigation`, () => {
  it(`opens the component library from the desktop write step`, async () => {
    setActivePinia(createPinia())
    const ui = useUIStore()
    ui.isMobile = false
    ui.step = `write`
    ui.toggleBlockLibrary()
    await vue.nextTick()
    expect(ui.step).toBe(`layout`)
    expect(ui.libraryPage).toBe(`block`)
    expect(ui.isLibraryCollapsed).toBe(false)
  })

  it(`opens the existing mobile sheet from the write step`, async () => {
    setActivePinia(createPinia())
    const ui = useUIStore()
    ui.isMobile = true
    ui.step = `write`
    // Use the action that the toolbar and assets drawer share.
    await ui.openBlockLibrary()
    expect(ui.step).toBe(`layout`)
    expect(ui.libraryPage).toBe(`block`)
    expect(ui.mobileThemeSheet).toBe(true)
  })
})
