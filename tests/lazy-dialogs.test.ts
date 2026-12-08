import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

// 运行时测试：没有 vue 编译插件，.vue 一律换成替身；toast 换成桩，看失败时有没有提示
const toastError = vi.fn()
vi.mock(`@/utils/toast`, () => ({ toast: { error: (...args: unknown[]) => toastError(...args), success: vi.fn() } }))

/** 点击才出现的 9 个对话框：组件名、文件、loader 导出名、CodemirrorEditor / EditorContextMenu 里的挂载标记 */
const DIALOGS = [
  { name: `UploadImgDialog`, file: `components/editor/UploadImgDialog.vue`, loader: `loadUploadImgDialog`, mounted: `uploadImgDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `TemplateDialog`, file: `components/editor/TemplateDialog.vue`, loader: `loadTemplateDialog`, mounted: `templateDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `ImageQuickInsertDialog`, file: `components/editor/ImageQuickInsertDialog.vue`, loader: `loadImageQuickInsertDialog`, mounted: `imageQuickInsertDialogMounted`, host: `components/editor/EditorContextMenu.vue` },
  { name: `AiRewritePanel`, file: `components/ai/AiRewritePanel.vue`, loader: `loadAiRewritePanel`, mounted: `aiRewritePanelMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `AiLayoutDialog`, file: `components/ai/AiLayoutDialog.vue`, loader: `loadAiLayoutDialog`, mounted: `aiLayoutDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `AiSettingsDialog`, file: `components/ai/AiSettingsDialog.vue`, loader: `loadAiSettingsDialog`, mounted: `aiSettingsDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `ImportMarkdownDialog`, file: `components/editor/ImportMarkdownDialog.vue`, loader: `loadImportMarkdownDialog`, mounted: `importMarkdownDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `InsertMpCardDialog`, file: `components/editor/InsertMpCardDialog.vue`, loader: `loadInsertMpCardDialog`, mounted: `insertMpCardDialogMounted`, host: `views/CodemirrorEditor.vue` },
  { name: `InsertFormDialog`, file: `components/editor/InsertFormDialog.vue`, loader: `loadInsertFormDialog`, mounted: `insertFormDialogMounted`, host: `views/CodemirrorEditor.vue` },
] as const

describe(`对话框不再静态 import，也不靠自动导入`, () => {
  for (const dialog of DIALOGS) {
    const source = read(`apps/web/src/${dialog.host}`)

    it(`${dialog.host} 不静态 import ${dialog.name}`, () => {
      expect(source).not.toMatch(new RegExp(`import\\s+${dialog.name}\\s+from`, `u`))
      expect(source).not.toMatch(new RegExp(`from\\s+['"][^'"]*/${dialog.name}(?:\\.vue)?['"]`, `u`))
    })

    // unplugin-vue-components 会把模板里没有绑定的标签补成静态 import，所以必须有同名的显式绑定
    it(`${dialog.host} 里 ${dialog.name} 有显式的 createAsyncDialog 绑定，模板用 v-if="${dialog.mounted}"`, () => {
      expect(source).toMatch(new RegExp(`const ${dialog.name} = createAsyncDialog\\(`, `u`))
      expect(source).toMatch(new RegExp(`const ${dialog.mounted} = useLazyMount\\(`, `u`))
      expect(source).toMatch(new RegExp(`<${dialog.name} v-if="${dialog.mounted}"\\s*/>`, `u`))
      expect(source).toContain(`${dialog.loader}`)
    })
  }

  it(`apps/web/src 里只有 lazy-dialogs.ts 静态引用这 9 个文件`, () => {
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
    const names = DIALOGS.map(dialog => dialog.name).join(`|`)
    const staticImport = new RegExp(`^\\s*import\\s[^\\n]*['"][^'"\\n]*/(?:${names})(?:\\.vue)?['"]`, `mu`)
    const offenders = files
      .filter(file => staticImport.test(readFileSync(file, `utf8`)))
      .map(file => relative(ROOT, file).split(sep).join(`/`))
    expect(offenders).toEqual([])
  })

  it(`保持常驻的组件原样：AiRevisionBar 仍在模板里（挂着 useAiInlineDiff）`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`<AiRevisionBar />`)
    expect(editor).toContain(`<AiConsentDialog />`)
    // ImageLayoutDialog 第 4b-1 批也改成按需挂载了（见 lazy-panels.test.ts），仍只在手机上渲染
    expect(editor).toContain(`<ImageLayoutDialog v-if="isMobile && imageLayoutDialogMounted" />`)
  })

  it(`对话框开关取自真实的状态`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`useLazyMount(() => uiStore.isShowUploadImgDialog)`)
    expect(editor).toContain(`useLazyMount(() => uiStore.isShowTemplateDialog)`)
    expect(editor).toContain(`useLazyMount(() => uiStore.isShowImportMdDialog)`)
    expect(editor).toContain(`useLazyMount(() => uiStore.isShowInsertMpCardDialog)`)
    expect(editor).toContain(`useLazyMount(() => uiStore.isShowInsertFormDialog)`)
    expect(editor).toContain(`useLazyMount(() => aiLayoutOpen.value)`)
    expect(editor).toContain(`useLazyMount(() => aiSettingsOpen.value)`)
    expect(editor).toContain(`useLazyMount(() => aiRewriteIntent.value !== null)`)
    const menu = read(`apps/web/src/components/editor/EditorContextMenu.vue`)
    expect(menu).toMatch(/useLazyMount\(\(\) => \w+\.value\)/u)
  })

  it(`加载失败时把各自的开关复位`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toMatch(/UploadImgDialog = createAsyncDialog\(loadUploadImgDialog, \(\) => [^)]*isShowUploadImgDialog = false/u)
    expect(editor).toMatch(/TemplateDialog = createAsyncDialog\(loadTemplateDialog, \(\) => [^)]*isShowTemplateDialog = false/u)
    expect(editor).toMatch(/AiLayoutDialog = createAsyncDialog\(loadAiLayoutDialog, \(\) => [^)]*aiLayoutOpen\.value = false/u)
    expect(editor).toMatch(/AiSettingsDialog = createAsyncDialog\(loadAiSettingsDialog, \(\) => [^)]*aiSettingsOpen\.value = false/u)
    expect(editor).toMatch(/AiRewritePanel = createAsyncDialog\(loadAiRewritePanel, \(\) => [^)]*aiRewriteIntent\.value = null/u)
    expect(editor).toMatch(/ImportMarkdownDialog = createAsyncDialog\(loadImportMarkdownDialog, \(\) => [^)]*isShowImportMdDialog = false/u)
    expect(editor).toMatch(/InsertMpCardDialog = createAsyncDialog\(loadInsertMpCardDialog, \(\) => [^)]*isShowInsertMpCardDialog = false/u)
    expect(editor).toMatch(/InsertFormDialog = createAsyncDialog\(loadInsertFormDialog, \(\) => [^)]*isShowInsertFormDialog = false/u)
    const menu = read(`apps/web/src/components/editor/EditorContextMenu.vue`)
    expect(menu).toMatch(/ImageQuickInsertDialog = createAsyncDialog\(loadImageQuickInsertDialog, \(\) => [^)]*false/u)
  })

  it(`首屏空闲时预取全部对话框，并用 setTimeout 排在两个步骤页预取之后`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`prefetchStepPages()`)
    expect(editor).toMatch(/setTimeout\(prefetchDialogs, DIALOG_PREFETCH_DELAY_MS\)/u)
    expect(editor).toMatch(/import\s*\{[^}]*\bcreateAsyncDialog\b[^}]*\}\s*from\s*'@\/views\/lazy-dialogs'/u)
  })
})

describe(`被按需挂载的对话框：依赖「开关由 false 变 true」的 watch 都带 immediate`, () => {
  const src = (file: string) => read(`apps/web/src/components/${file}`)
  // 一个 watch 语句：从 `watch(` 起到第一个 `}, { immediate: true })` 为止，中间不许再出现另一个 `\nwatch(`
  const immediateWatch = (source: string, head: string) =>
    new RegExp(`${head}[\\s\\S]*?\\n\\}, \\{ immediate: true \\}\\)`, `u`).test(source)

  it(`uploadImgDialog：打开时定位页签的 watch 带 immediate`, () => {
    const source = src(`editor/UploadImgDialog.vue`)
    expect(immediateWatch(source, `watch\\(\\(\\) => uiStore\\.isShowUploadImgDialog, \\(open\\) => \\{`)).toBe(true)
    // 定位页签的两个分支都在回调里：指定页签 uploadImgDialogInitialTab，或按当前图床落到默认页签
    expect(source).toContain(`activeName.value = uiStore.uploadImgDialogInitialTab`)
    expect(source).toContain(`uiStore.uploadImgDialogInitialTab = null`)
    expect(source).toContain(`activeName.value = host`)
  })

  it(`templateDialog：打开时取 templateDialogTab 并复位成 builtin`, () => {
    const source = src(`editor/TemplateDialog.vue`)
    expect(immediateWatch(source, `watch\\(\\(\\) => uiStore\\.isShowTemplateDialog, \\(open\\) => \\{`)).toBe(true)
    expect(source).toContain(`activeTab.value = uiStore.templateDialogTab`)
    expect(source).toContain(`uiStore.templateDialogTab = \`builtin\``)
  })

  it(`aiLayoutDialog：打开时 refreshOnOpen；关闭分支只是 abort，空闲时调用安全`, () => {
    const source = src(`ai/AiLayoutDialog.vue`)
    expect(immediateWatch(source, `watch\\(aiLayoutOpen, \\(open\\) => \\{`)).toBe(true)
    expect(source).toContain(`ai.refreshOnOpen()`)
    expect(source).toContain(`ai.cancel()`)
    // cancel 只是 controller?.abort()，从没发过请求时 controller 为空，什么也不做
    const layout = read(`apps/web/src/composables/useAiLayout.ts`)
    expect(layout).toMatch(/function cancel\(\) \{\s*controller\?\.abort\(\)\s*\}/u)
  })

  it(`aiRewritePanel：打开时重算范围说明并清消息`, () => {
    const source = src(`ai/AiRewritePanel.vue`)
    expect(immediateWatch(source, `watch\\(open, \\(isOpen\\) => \\{`)).toBe(true)
    expect(source).toContain(`ai.describeScope(intent.value)`)
    expect(source).toContain(`ai.clearMessages()`)
  })

  it(`aiSettingsDialog：打开时重新读配置`, () => {
    const source = src(`ai/AiSettingsDialog.vue`)
    expect(immediateWatch(source, `watch\\(aiSettingsOpen, \\(open\\) => \\{`)).toBe(true)
    expect(source).toContain(`Object.assign(form, loadAiConfig())`)
  })

  it(`importMarkdownDialog：打开时消费 importMdOpenUrl`, () => {
    const source = src(`editor/ImportMarkdownDialog.vue`)
    expect(immediateWatch(source, `watch\\(isShowImportMdDialog, \\(visible\\) => \\{`)).toBe(true)
    expect(source).toContain(`uiStore.importMdOpenUrl = null`)
  })

  it(`imageQuickInsertDialog：三个 watch 都带 immediate`, () => {
    const source = src(`editor/ImageQuickInsertDialog.vue`)
    expect(immediateWatch(source, `watch\\(hasImageHost, \\(ready\\) => \\{`)).toBe(true)
    expect(immediateWatch(source, `watch\\(isOpen, \\(open\\) => \\{`)).toBe(true)
    expect(immediateWatch(source, `watch\\(\\[isOpen, activeTab\\], \\(\\[open, tab\\]\\) => \\{`)).toBe(true)
    expect(source).toContain(`recentImages.value = readRecentImages()`)
  })
})

describe(`useLazyMount：第一次打开时才挂载，之后一直保持`, () => {
  it(`初始为 false；开关变 true 后为 true；再变 false 仍是 true`, async () => {
    const { ref } = await import(`vue`)
    const { useLazyMount } = await import(`@/composables/useLazyMount`)
    const open = ref(false)
    const mounted = useLazyMount(() => open.value)
    expect(mounted.value).toBe(false)
    open.value = true
    // flush: 'sync'：开关一变就置位，不等下一个 tick
    expect(mounted.value).toBe(true)
    open.value = false
    expect(mounted.value).toBe(true)
    open.value = true
    expect(mounted.value).toBe(true)
  })

  it(`初始就为 true：立刻为 true`, async () => {
    const { useLazyMount } = await import(`@/composables/useLazyMount`)
    expect(useLazyMount(() => true).value).toBe(true)
  })

  it(`开关一直是 false：保持 false`, async () => {
    const { ref, nextTick } = await import(`vue`)
    const { useLazyMount } = await import(`@/composables/useLazyMount`)
    const open = ref(false)
    const mounted = useLazyMount(() => open.value)
    await nextTick()
    expect(mounted.value).toBe(false)
  })

  it(`返回只读 ref`, async () => {
    const { isReadonly } = await import(`vue`)
    const { useLazyMount } = await import(`@/composables/useLazyMount`)
    expect(isReadonly(useLazyMount(() => false))).toBe(true)
  })
})

describe(`lazy-dialogs.ts 的源码约定`, () => {
  const source = read(`apps/web/src/views/lazy-dialogs.ts`)

  it(`每个对话框导出一个 loader，指向各自的 .vue`, () => {
    for (const dialog of DIALOGS)
      expect(source).toContain(`export const ${dialog.loader} = () => import('@/${dialog.file}')`)
  })

  it(`导出 createAsyncDialog 和 prefetchDialogs`, () => {
    expect(source).toContain(`export function createAsyncDialog`)
    expect(source).toContain(`export function prefetchDialogs`)
  })

  it(`用 defineAsyncComponent，createAsyncDialog 没有 loadingComponent，不做重试`, () => {
    expect(source).toContain(`defineAsyncComponent`)
    expect(source).toContain(`errorComponent`)
    // loadingComponent 只给侧栏用的 createAsyncPanel（lazy-panels.test.ts）；对话框加载中不显示占位
    const dialogPart = source.slice(source.indexOf(`export function createAsyncDialog`), source.indexOf(`function createPanelPlaceholder`))
    expect(dialogPart).not.toContain(`loadingComponent`)
    expect(source).not.toMatch(/\bretry\b/u)
  })

  it(`失败提示和延时用命名常量，不写死 px / rem`, () => {
    expect(source).toContain(`加载失败，请刷新页面`)
    expect(source).toMatch(/export const DIALOG_PREFETCH_DELAY_MS = \d+/u)
    expect(source).toMatch(/const PREFETCH_IDLE_TIMEOUT_MS = \d+/u)
    expect(source).not.toMatch(/\d(?:px|rem)\b/u)
  })
})

describe(`createAsyncDialog：失败时提示并复位开关`, () => {
  beforeEach(() => {
    toastError.mockClear()
  })
  afterEach(() => {
    document.body.innerHTML = ``
  })

  async function mountDialog(Dialog: unknown) {
    const { createApp, h } = await import(`vue`)
    const host = document.createElement(`div`)
    document.body.appendChild(host)
    const app = createApp({ render: () => h(Dialog as never) })
    app.config.warnHandler = () => {}
    app.config.errorHandler = () => {}
    app.mount(host)
    return { app, host }
  }

  it(`加载失败：toast「加载失败，请刷新页面」，调用 onFail 复位开关，页面上没有占位或按钮`, async () => {
    const { createAsyncDialog } = await import(`@/views/lazy-dialogs`)
    const onFail = vi.fn()
    const { app, host } = await mountDialog(createAsyncDialog(() => Promise.reject(new Error(`chunk 404`)), onFail))
    await new Promise(done => setTimeout(done, 0))
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(toastError).toHaveBeenCalledWith(`加载失败，请刷新页面`)
    expect(onFail).toHaveBeenCalledTimes(1)
    expect(host.querySelector(`button`)).toBeNull()
    app.unmount()
  })

  it(`加载中没有占位：host 里什么都没有`, async () => {
    const { createAsyncDialog } = await import(`@/views/lazy-dialogs`)
    const never = new Promise<never>(() => {})
    const { app, host } = await mountDialog(createAsyncDialog(() => never, vi.fn()))
    await new Promise(done => setTimeout(done, 20))
    expect(host.textContent).toBe(``)
    expect(host.querySelector(`[role="status"]`)).toBeNull()
    expect(toastError).not.toHaveBeenCalled()
    app.unmount()
  })

  it(`加载成功：渲染真组件，不提示`, async () => {
    const { defineComponent, h } = await import(`vue`)
    const { createAsyncDialog } = await import(`@/views/lazy-dialogs`)
    const Real = defineComponent({ name: `Real`, setup: () => () => h(`section`, { id: `real` }, `真对话框`) })
    const onFail = vi.fn()
    const { app, host } = await mountDialog(createAsyncDialog(() => Promise.resolve({ __esModule: true, default: Real }), onFail))
    await new Promise(done => setTimeout(done, 0))
    expect(host.querySelector(`#real`)?.textContent).toBe(`真对话框`)
    expect(toastError).not.toHaveBeenCalled()
    expect(onFail).not.toHaveBeenCalled()
    app.unmount()
  })

  it(`失败之后开关被复位，用户再点一次又变 true：再提示一次并再复位（同页重试无效，提示用户刷新）`, async () => {
    const { createApp, h, ref } = await import(`vue`)
    const { createAsyncDialog } = await import(`@/views/lazy-dialogs`)
    const open = ref(true)
    const Dialog = createAsyncDialog(
      () => Promise.reject(new Error(`chunk 404`)),
      () => { open.value = false },
      () => open.value,
    )
    const host = document.createElement(`div`)
    document.body.appendChild(host)
    const app = createApp({ render: () => h(Dialog) })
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

describe(`prefetchDialogs：空闲时只预取代码`, () => {
  const loaded: Record<string, number> = {}
  // 第 4b-1 批新增的 5 个 loader 也在同一个预取列表里；vitest 没有 vue 编译插件，真 .vue 导入不了，一并换成替身
  const EXTRA = [
    `components/editor/ImageLayoutDialog.vue`,
    `components/editor/editor-header/FeedbackDialog.vue`,
    `components/publish/AccountDrawer.vue`,
    `components/editor/post-slider/index.vue`,
    `components/editor/FolderSourcePanel.vue`,
  ]

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    for (const dialog of DIALOGS) loaded[dialog.name] = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    for (const dialog of DIALOGS) vi.doUnmock(`@/${dialog.file}`)
    for (const file of EXTRA) vi.doUnmock(`@/${file}`)
  })

  // 组件模块的工厂只在真正被 import 时执行一次，拿它当「loader 触发过」的信号
  function mockDialogs(failing = false) {
    for (const file of EXTRA)
      vi.doMock(`@/${file}`, () => ({ default: { name: `ExtraStub`, render: () => null } }))
    for (const dialog of DIALOGS) {
      vi.doMock(`@/${dialog.file}`, () => {
        loaded[dialog.name]++
        if (failing)
          throw new Error(`chunk 404`)
        return { default: { name: `${dialog.name}Stub`, render: () => null } }
      })
    }
  }
  const allZero = () => Object.fromEntries(DIALOGS.map(dialog => [dialog.name, 0]))
  const allOne = () => Object.fromEntries(DIALOGS.map(dialog => [dialog.name, 1]))

  it(`有 requestIdleCallback：注册回调时不加载，空闲回调里触发全部 9 个 loader`, async () => {
    mockDialogs()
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

  it(`没有 requestIdleCallback：退回 setTimeout，同样只在回调里加载`, async () => {
    mockDialogs()
    vi.stubGlobal(`requestIdleCallback`, undefined)
    const { prefetchDialogs } = await import(`@/views/lazy-dialogs`)
    prefetchDialogs()
    expect(loaded).toEqual(allZero())
    await vi.runAllTimersAsync()
    expect(loaded).toEqual(allOne())
  })

  it(`loader 失败不产生未处理的 rejection`, async () => {
    mockDialogs(true)
    const unhandled = vi.fn()
    process.on(`unhandledRejection`, unhandled)
    vi.stubGlobal(`requestIdleCallback`, (cb: () => void) => {
      cb()
      return 1
    })
    const { prefetchDialogs } = await import(`@/views/lazy-dialogs`)
    prefetchDialogs()
    await vi.runAllTimersAsync()
    // unhandledRejection 在微任务清空后的 process tick 才触发，真实定时器让出一次
    vi.useRealTimers()
    await new Promise(done => setTimeout(done, 20))
    process.off(`unhandledRejection`, unhandled)
    expect(loaded).toEqual(allOne())
    expect(unhandled).not.toHaveBeenCalled()
  })
})
