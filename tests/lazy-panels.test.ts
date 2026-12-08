import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)
const src = (path: string) => read(`apps/web/src/${path}`)

// 运行时测试：没有 vue 编译插件，.vue 一律换成替身；toast 换成桩，看失败时有没有提示
const toastError = vi.fn()
vi.mock(`@/utils/toast`, () => ({ toast: { error: (...args: unknown[]) => toastError(...args), success: vi.fn() } }))

/** 第 4b-1 批：三个点击才出现的弹窗/抽屉（useLazyMount + v-if）和两个侧栏（只换成异步组件） */
const DIALOGS = [
  {
    name: `ImageLayoutDialog`,
    file: `components/editor/ImageLayoutDialog.vue`,
    loader: `loadImageLayoutDialog`,
    mounted: `imageLayoutDialogMounted`,
    hosts: [`views/CodemirrorEditor.vue`],
    open: `uiStore.isShowImageLayoutDialog`,
  },
  {
    name: `FeedbackDialog`,
    file: `components/editor/editor-header/FeedbackDialog.vue`,
    loader: `loadFeedbackDialog`,
    mounted: `feedbackDialogMounted`,
    hosts: [`components/shell/HeaderUtilities.vue`, `components/shell/MoreMenu.vue`],
    open: `uiStore.isShowFeedbackDialog`,
  },
  {
    name: `AccountDrawer`,
    file: `components/publish/AccountDrawer.vue`,
    loader: `loadAccountDrawer`,
    mounted: `accountDrawerMounted`,
    hosts: [`components/wechat-draft/WechatDraftPushButton.vue`],
    open: `store.accountOpen`,
  },
] as const

const PANELS = [
  { name: `PostSlider`, file: `components/editor/post-slider/index.vue`, loader: `loadPostSlider` },
  { name: `FolderSourcePanel`, file: `components/editor/FolderSourcePanel.vue`, loader: `loadFolderSourcePanel` },
] as const

const ALL = [...DIALOGS, ...PANELS]

describe(`5 个组件不再静态 import，也不靠自动导入`, () => {
  for (const dialog of DIALOGS) {
    for (const host of dialog.hosts) {
      const source = src(host)

      it(`${host} 不静态 import ${dialog.name}`, () => {
        expect(source).not.toMatch(new RegExp(`import\\s+${dialog.name}\\s+from`, `u`))
        expect(source).not.toMatch(new RegExp(`from\\s+['"][^'"]*/${dialog.name}(?:\\.vue)?['"]`, `u`))
      })

      // unplugin-vue-components 会把模板里没有绑定的标签补成静态 import，所以必须有同名的显式绑定
      it(`${host} 里 ${dialog.name} 有显式的 createAsyncDialog 绑定，模板用 ${dialog.mounted}`, () => {
        expect(source).toMatch(new RegExp(`const ${dialog.name} = createAsyncDialog\\(${dialog.loader},`, `u`))
        expect(source).toMatch(new RegExp(`const ${dialog.mounted} = useLazyMount\\(\\(\\) => ${dialog.open.replace(`.`, `\\.`)}\\)`, `u`))
        expect(source).toMatch(new RegExp(`<${dialog.name} v-if="[^"]*\\b${dialog.mounted}\\b[^"]*"\\s*/>`, `u`))
        expect(source).toMatch(/import\s*\{[^}]*\bcreateAsyncDialog\b[^}]*\}\s*from\s*'@\/views\/lazy-dialogs'/u)
        expect(source).toMatch(new RegExp(`import\\s*\\{[^}]*\\b${dialog.loader}\\b[^}]*\\}\\s*from\\s*'@/views/lazy-dialogs'`, `u`))
      })
    }
  }

  const editor = src(`views/CodemirrorEditor.vue`)

  for (const panel of PANELS) {
    it(`CodemirrorEditor 不静态 import ${panel.name}，有显式的 createAsyncPanel 绑定`, () => {
      expect(editor).not.toMatch(new RegExp(`import\\s+${panel.name}\\s+from`, `u`))
      expect(editor).not.toMatch(/from\s+['"][^'"]*post-slider(?:\/index(?:\.vue)?)?['"]/u)
      expect(editor).not.toMatch(/from\s+['"][^'"]*\/FolderSourcePanel(?:\.vue)?['"]/u)
      expect(editor).toMatch(new RegExp(`const ${panel.name} = createAsyncPanel\\(${panel.loader},`, `u`))
      expect(editor).toMatch(new RegExp(`import\\s*\\{[^}]*\\b${panel.loader}\\b[^}]*\\}\\s*from\\s*'@/views/lazy-dialogs'`, `u`))
      expect(editor).toMatch(/import\s*\{[^}]*\bcreateAsyncPanel\b[^}]*\}\s*from\s*'@\/views\/lazy-dialogs'/u)
    })
  }

  it(`侧栏保留原有的 v-if 条件：桌面在 ResizablePanel 里，手机在 isMobile 块里`, () => {
    expect(editor).toMatch(/<ResizablePanel\s+v-if="showPostRail"[\s\S]*?<PostSlider \/>\s*<\/ResizablePanel>/u)
    expect(editor).toMatch(/<ResizablePanel\s+v-if="showFolderRail"[\s\S]*?<FolderSourcePanel \/>\s*<\/ResizablePanel>/u)
    // 文章列表侧栏、文件夹面板退场（config/retired-features.ts）：手机块的渲染条件多了一层开关
    expect(editor).toContain(`<PostSlider v-if="!isFeatureRetired('postsPanel') && isOpenPostSlider" />`)
    expect(editor).toMatch(/<div v-if="!isFeatureRetired\('folderPanel'\) && isOpenFolderPanel" class="fixed inset-0 z-55 bg-background">\s*<FolderSourcePanel \/>/u)
  })

  it(`侧栏加载失败时把各自的开关复位`, () => {
    expect(editor).toMatch(/PostSlider = createAsyncPanel\(loadPostSlider, \(\) => \{ isOpenPostSlider\.value = false \}\)/u)
    expect(editor).toMatch(/FolderSourcePanel = createAsyncPanel\(loadFolderSourcePanel, \(\) => \{ isOpenFolderPanel\.value = false \}\)/u)
  })

  it(`弹窗加载失败时把各自的开关复位，并传 isOpen 让再次打开时重新提示`, () => {
    expect(src(`views/CodemirrorEditor.vue`)).toMatch(/ImageLayoutDialog = createAsyncDialog\(loadImageLayoutDialog, \(\) => [^)]*isShowImageLayoutDialog = false[^)]*\) => uiStore\.isShowImageLayoutDialog\)/u)
    for (const host of [`components/shell/HeaderUtilities.vue`, `components/shell/MoreMenu.vue`])
      expect(src(host)).toMatch(/FeedbackDialog = createAsyncDialog\(loadFeedbackDialog, \(\) => [^)]*isShowFeedbackDialog = false[^)]*\) => uiStore\.isShowFeedbackDialog\)/u)
    expect(src(`components/wechat-draft/WechatDraftPushButton.vue`))
      .toMatch(/AccountDrawer = createAsyncDialog\(loadAccountDrawer, \(\) => [^)]*accountOpen = false[^)]*\) => store\.accountOpen\)/u)
  })

  it(`组件 ImageLayoutDialog 仍只在手机上渲染：v-if 里保留 isMobile`, () => {
    expect(src(`views/CodemirrorEditor.vue`)).toMatch(/<ImageLayoutDialog v-if="isMobile && imageLayoutDialogMounted"\s*\/>/u)
  })

  it(`组件 AccountDrawer 仍在 WechatDraftPushButton 的 visible 分支里，按钮部分原样`, () => {
    const source = src(`components/wechat-draft/WechatDraftPushButton.vue`)
    expect(source).toContain(`<template v-if="visible">`)
    expect(source).toContain(`v-if="props.showButton"`)
    expect(source).toContain(`subscribeCaptureLock`)
    expect(source).toMatch(/<AccountDrawer v-if="accountDrawerMounted"\s*\/>/u)
  })

  it(`apps/web/src 里只有 lazy-dialogs.ts 静态引用这 5 个文件及其内部件`, () => {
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
    const names = `ImageLayoutDialog|ImageLayoutWorkspace|FeedbackDialog|AccountDrawer|FolderSourcePanel|FolderTree\\.vue|PostItem|post-slider(?:/index)?`
    const staticImport = new RegExp(`^\\s*import\\s[^\\n]*['"][^'"\\n]*/(?:${names})(?:\\.vue)?['"]`, `mu`)
    const offenders = files
      .filter(file => staticImport.test(readFileSync(file, `utf8`)))
      .map(file => relative(ROOT, file).split(sep).join(`/`))
    // FolderSourcePanel 用相对路径 import 自己的 FolderTree，同处异步 chunk 里
    expect(offenders).toEqual([`apps/web/src/components/editor/FolderSourcePanel.vue`])
  })
})

describe(`被按需挂载的弹窗：依赖「开关由 false 变 true」的 watch 带 immediate`, () => {
  // 一个 watch 语句：从 head 起到第一个 `}, { immediate: true })` 为止
  const immediateWatch = (source: string, head: string) =>
    new RegExp(`${head}[\\s\\S]*?\\n\\}, \\{ immediate: true \\}\\)`, `u`).test(source)

  it(`组件 FeedbackDialog：打开时带上 preset 的 watch 带 immediate`, () => {
    const source = src(`components/editor/editor-header/FeedbackDialog.vue`)
    expect(immediateWatch(source, `watch\\(isShowFeedbackDialog, \\(visible\\) => \\{`)).toBe(true)
    expect(source).toContain(`const preset = feedbackPreset.value`)
    expect(source).toContain(`focusMessage()`)
  })

  it(`组件 AccountDrawer：打开时 reloadDevice / resetForm / listAccounts 的 watch 带 immediate`, () => {
    const source = src(`components/publish/AccountDrawer.vue`)
    expect(immediateWatch(source, `watch\\(open, \\(value\\) => \\{`)).toBe(true)
    expect(source).toContain(`store.reloadDevice()`)
    expect(source).toContain(`listAccounts()`)
    // 关闭分支只是复位 pushAfterSave，挂载时开关恰好已关上也安全（和关上时的效果一样）
    expect(source).toMatch(/if \(!value\) \{\s*store\.pushAfterSave = false\s*return\s*\}/u)
  })

  it(`组件 ImageLayoutDialog 本身没有 watch：内容（ImageLayoutWorkspace）在 DialogContent 里，打开才挂载，挂载时的信号它自己已经 immediate`, () => {
    expect(src(`components/editor/ImageLayoutDialog.vue`)).not.toContain(`watch(`)
    const workspace = src(`components/editor/ImageLayoutWorkspace.vue`)
    expect(workspace).toMatch(/watch\(blockSelection, [\s\S]*?\}, \{ immediate: true \}\)/u)
    expect(workspace).toMatch(/watch\(\(\) => uiStore\.blockLibraryCategoryRequest, [\s\S]*?\}, \{ immediate: true \}\)/u)
  })

  it(`组件 ImageLayoutDialog / FeedbackDialog / AccountDrawer 没有 onMounted、provide、defineExpose：晚挂载不影响别处`, () => {
    for (const dialog of DIALOGS) {
      const source = src(dialog.file)
      expect(source).not.toMatch(/\bdefineExpose\b|\bprovide\(/u)
      expect(source).not.toMatch(/\bonMounted\(/u)
      expect(source).not.toMatch(/\baddEventListener\(/u)
    }
  })
})

describe(`侧栏：内部的 watch 保持原样，没有被加 immediate`, () => {
  it(`post-slider/index.vue 和 PostItem.vue 没有 immediate`, () => {
    expect(src(`components/editor/post-slider/index.vue`)).not.toContain(`immediate`)
    expect(src(`components/editor/post-slider/PostItem.vue`)).not.toContain(`immediate`)
  })

  it(`组件 FolderSourcePanel.vue 和 FolderTree.vue 没有 immediate，onMounted 仍在原处读文件夹来源`, () => {
    const panel = src(`components/editor/FolderSourcePanel.vue`)
    expect(panel).not.toContain(`immediate`)
    expect(src(`components/editor/FolderTree.vue`)).not.toContain(`immediate`)
    expect(panel).toMatch(/onMounted\(async \(\) => \{\s*maybeRemind\(\)\s*await folderSourceStore\.restoreSavedFolders\(\)/u)
  })
})

describe(`lazy-dialogs.ts 的源码约定`, () => {
  const source = src(`views/lazy-dialogs.ts`)

  it(`5 个 loader 各指向各自的 .vue`, () => {
    for (const item of ALL)
      expect(source).toContain(`export const ${item.loader} = () => import('@/${item.file}')`)
  })

  it(`5 个 loader 都在 DIALOG_LOADERS 里（空闲时和其它对话框一起预取）`, () => {
    const list = source.match(/const DIALOG_LOADERS = \[([\s\S]*?)\]/u)?.[1] ?? ``
    for (const item of ALL)
      expect(list).toMatch(new RegExp(`\\b${item.loader},`, `u`))
  })

  it(`导出 createAsyncPanel：loadingComponent + delay 用命名常量 0 + errorComponent，不重试`, () => {
    expect(source).toContain(`export function createAsyncPanel`)
    expect(source).toMatch(/const PANEL_LOADING_DELAY_MS = 0\b/u)
    const body = source.slice(source.indexOf(`export function createAsyncPanel`))
    expect(body).toContain(`loadingComponent`)
    expect(body).toContain(`delay: PANEL_LOADING_DELAY_MS`)
    expect(body).toContain(`errorComponent`)
    expect(source).not.toMatch(/\bretry\b/u)
  })

  it(`createAsyncDialog 仍然没有 loadingComponent（对话框加载中不显示占位）`, () => {
    const start = source.indexOf(`export function createAsyncDialog`)
    const end = source.indexOf(`export function createAsyncPanel`)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    expect(source.slice(start, end)).not.toContain(`loadingComponent`)
  })

  it(`不写死 px / rem，失败提示文案不变`, () => {
    expect(source).toContain(`加载失败，请刷新页面`)
    expect(source).not.toMatch(/\d(?:px|rem)\b/u)
  })
})

describe(`createAsyncPanel：撑满的空占位，失败时提示并复位开关`, () => {
  beforeEach(() => {
    toastError.mockClear()
  })
  afterEach(() => {
    document.body.innerHTML = ``
  })

  async function mountPanel(Panel: unknown) {
    const { createApp, h } = await import(`vue`)
    const host = document.createElement(`div`)
    document.body.appendChild(host)
    const app = createApp({ render: () => h(Panel as never) })
    app.config.warnHandler = () => {}
    app.config.errorHandler = () => {}
    app.mount(host)
    return { app, host }
  }

  it(`加载中：delay 为 0，挂载后立刻就有撑满的空占位（不等任何计时器），里面没有内容`, async () => {
    const { createAsyncPanel } = await import(`@/views/lazy-dialogs`)
    const never = new Promise<never>(() => {})
    const { app, host } = await mountPanel(createAsyncPanel(() => never, vi.fn()))
    const box = host.firstElementChild as HTMLElement | null
    expect(box).not.toBeNull()
    expect(box!.className).toContain(`h-full`)
    expect(box!.textContent).toBe(``)
    expect(box!.children.length).toBe(0)
    expect(toastError).not.toHaveBeenCalled()
    app.unmount()
  })

  it(`可以换占位的外框 class`, async () => {
    const { createAsyncPanel } = await import(`@/views/lazy-dialogs`)
    const never = new Promise<never>(() => {})
    const { app, host } = await mountPanel(createAsyncPanel(() => never, vi.fn(), `h-full w-full`))
    expect((host.firstElementChild as HTMLElement).className).toBe(`h-full w-full`)
    app.unmount()
  })

  it(`加载失败：toast「加载失败，请刷新页面」，调用 onFail 复位开关，占位撤掉，页面上没有按钮`, async () => {
    const { createAsyncPanel } = await import(`@/views/lazy-dialogs`)
    const onFail = vi.fn()
    const { app, host } = await mountPanel(createAsyncPanel(() => Promise.reject(new Error(`chunk 404`)), onFail))
    await new Promise(done => setTimeout(done, 0))
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(toastError).toHaveBeenCalledWith(`加载失败，请刷新页面`)
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(host.querySelector(`button`)).toBeNull()
    expect(host.textContent).toBe(``)
    app.unmount()
  })

  it(`加载成功：渲染真组件，占位撤掉，不提示`, async () => {
    const { defineComponent, h } = await import(`vue`)
    const { createAsyncPanel } = await import(`@/views/lazy-dialogs`)
    const Real = defineComponent({ name: `Real`, setup: () => () => h(`aside`, { id: `real` }, `真面板`) })
    const onFail = vi.fn()
    const { app, host } = await mountPanel(createAsyncPanel(() => Promise.resolve({ __esModule: true, default: Real }), onFail))
    await new Promise(done => setTimeout(done, 0))
    expect(host.querySelector(`#real`)?.textContent).toBe(`真面板`)
    expect(host.querySelector(`.h-full`)).toBeNull()
    expect(toastError).not.toHaveBeenCalled()
    expect(onFail).not.toHaveBeenCalled()
    app.unmount()
  })

  it(`失败后开关被复位，面板随 v-if 卸载；用户再打开：新实例再提示一次并再复位`, async () => {
    const { createApp, h, ref } = await import(`vue`)
    const { createAsyncPanel } = await import(`@/views/lazy-dialogs`)
    const open = ref(true)
    const Panel = createAsyncPanel(() => Promise.reject(new Error(`chunk 404`)), () => { open.value = false })
    const host = document.createElement(`div`)
    document.body.appendChild(host)
    const app = createApp({ render: () => open.value ? h(Panel) : null })
    app.config.warnHandler = () => {}
    app.config.errorHandler = () => {}
    app.mount(host)
    await new Promise(done => setTimeout(done, 0))
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(open.value).toBe(false)

    open.value = true
    await new Promise(done => setTimeout(done, 0))
    expect(toastError).toHaveBeenCalledTimes(2)
    expect(open.value).toBe(false)
    app.unmount()
  })
})

describe(`prefetchDialogs：5 个新增 loader 也在空闲时被触发`, () => {
  const loaded: Record<string, number> = {}

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    for (const item of ALL) loaded[item.name] = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    for (const item of ALL) vi.doUnmock(`@/${item.file}`)
  })

  // 组件模块的工厂只在真正被 import 时执行一次，拿它当「loader 触发过」的信号
  function mockAll() {
    for (const item of ALL) {
      vi.doMock(`@/${item.file}`, () => {
        loaded[item.name]++
        return { default: { name: `${item.name}Stub`, render: () => null } }
      })
    }
  }
  const allOne = () => Object.fromEntries(ALL.map(item => [item.name, 1]))
  const allZero = () => Object.fromEntries(ALL.map(item => [item.name, 0]))

  it(`注册回调时不加载，空闲回调里触发这 5 个 loader`, async () => {
    mockAll()
    let idle: (() => void) | undefined
    vi.stubGlobal(`requestIdleCallback`, (cb: () => void) => {
      idle = cb
      return 1
    })
    const { prefetchDialogs } = await import(`@/views/lazy-dialogs`)
    prefetchDialogs()
    await vi.advanceTimersByTimeAsync(5000)
    expect(loaded).toEqual(allZero())
    idle!()
    await vi.advanceTimersByTimeAsync(0)
    expect(loaded).toEqual(allOne())
  })

  it(`5 个 loader 导出的是同一个函数引用（预取和异步组件共用，才会合成一个 chunk）`, async () => {
    mockAll()
    const mod = await import(`@/views/lazy-dialogs`) as unknown as Record<string, () => Promise<unknown>>
    for (const item of ALL)
      expect(typeof mod[item.loader]).toBe(`function`)
    // 同一个导出被引用两次拿到的是同一个函数
    const again = await import(`@/views/lazy-dialogs`) as unknown as Record<string, () => Promise<unknown>>
    for (const item of ALL)
      expect(again[item.loader]).toBe(mod[item.loader])
  })
})
