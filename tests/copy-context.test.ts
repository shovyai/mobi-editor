import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_RESTORED_EVENT } from '@/services/images/preview-marks'
import { processClipboardContent } from '@/utils'
import {
  blockCategories,
  buildBlockMarkup,
  getBlockPreset,
  parseBlockEntries,
} from '@/utils/blocks/registry'
import { bucketCount } from '@/utils/telemetry'

const requireFromWeb = createRequire(resolve(`apps/web/src/composables/useEditorCopyActions.ts`))
const { ref } = requireFromWeb(`vue`) as typeof import('vue')

const harness = vi.hoisted(() => ({
  content: ``,
  docLength: 0,
  events: [] as Array<{ event: string, props: Record<string, unknown> }>,
  info: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  noteFirstPublish: vi.fn(),
  hasMpUploadConfig: vi.fn(async () => false),
}))

const editor = ref({
  get state() {
    return { doc: { length: harness.docLength } }
  },
})
const theme = ref(`ink`)
const fontFamily = ref(`'Songti SC', 'STSong', 'SimSun', serif`)
const fontSize = ref(`18px`)
const primaryColor = ref(`#1e6bb8`)
const output = ref(``)

vi.mock(`@/stores/editor`, () => ({
  useEditorStore: () => ({
    editor,
    getContent: () => harness.content,
  }),
}))

vi.mock(`@/stores/post`, () => ({
  usePostStore: () => ({ currentPostId: `copy-context-post` }),
}))

vi.mock(`@/stores/theme`, () => ({
  useThemeStore: () => ({
    theme,
    fontFamily,
    fontSize,
    primaryColor,
    updateCodeTheme: () => {},
  }),
}))

vi.mock(`@/stores/render`, () => ({
  useRenderStore: () => ({
    output,
    render: () => {},
    resolvePreviewContent: (content: string) => content,
  }),
}))

vi.mock(`@/stores/export`, () => ({
  useExportStore: () => ({
    editorContent2HTML: () => ``,
  }),
}))

vi.mock(`@/stores/ui`, () => ({
  useUIStore: () => ({
    openFeedback: () => {},
    openUploadImgDialog: () => {},
    toggleShowUploadImgDialog: () => {},
  }),
}))

vi.mock(`@/composables/useNoteFirstPublish`, () => ({
  noteFirstPublishWithSpaceImages: () => harness.noteFirstPublish(),
}))

vi.mock(`@/composables/useCopyNudge`, () => ({
  armCopyNudge: () => {},
}))

vi.mock(`@/utils/toast`, () => ({
  toast: {
    success: harness.success,
    error: () => {},
    warning: harness.warning,
    info: harness.info,
    dismiss: () => {},
  },
}))

vi.mock(`@/utils/file`, () => ({
  getMpUploadConfig: async () => null,
  hasMpUploadConfig: harness.hasMpUploadConfig,
  uploadFileToMp: async () => {},
}))

vi.mock(`@/utils/telemetry`, async () => {
  const actual = await vi.importActual<typeof import('@/utils/telemetry')>(`@/utils/telemetry`)
  return {
    ...actual,
    trackEvent: (event: string, props: Record<string, unknown> = {}) => {
      harness.events.push({ event, props })
    },
    trackError: () => {},
  }
})

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

function headingMarkup(presetId: string) {
  const preset = getBlockPreset(presetId)!
  const category = blockCategories.find(item => item.id === `heading`)!
  return buildBlockMarkup(preset, category.createDefaultState(preset))
}

function installOutput(html: string) {
  document.head.innerHTML = `<style id="md-theme">#output { color:#17233a; }</style>`
  document.body.innerHTML = `<section id="output">${html}</section>`
  output.value = html
  return document.getElementById(`output`)!
}

function forbidPresetQuery() {
  const original = Element.prototype.querySelectorAll
  Element.prototype.querySelectorAll = function (this: Element, selector: string) {
    if (String(selector).includes(`data-block-preset`)) {
      throw new Error(`不应再从 DOM 查询 data-block-preset`)
    }
    return original.call(this, selector)
  } as typeof original
  return () => {
    Element.prototype.querySelectorAll = original
  }
}

async function copyAndRead(mode: `txt` | `html` = `txt`) {
  harness.events.length = 0
  const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
  const actions = useEditorCopyActions()
  const restore = forbidPresetQuery()
  try {
    await actions.handleCopy(mode)
    await vi.waitFor(() => {
      if (!harness.events.some(item => item.event === `copy`)) {
        throw new Error(`copy event missing`)
      }
    }, { timeout: 8000 })
  }
  finally {
    restore()
  }
  return harness.events.find(item => item.event === `copy`)!.props
}

beforeEach(() => {
  localStorage.clear()
  harness.events.length = 0
  harness.info.mockClear()
  harness.warning.mockClear()
  harness.success.mockClear()
  harness.noteFirstPublish.mockClear()
  harness.content = ``
  harness.docLength = 0
  theme.value = `ink`
  primaryColor.value = `#1e6bb8`
  vi.stubGlobal(`ClipboardItem`, class ClipboardItem {
    constructor(public items: Record<string, Blob>) {}
  })
  Object.defineProperty(navigator, `clipboard`, {
    configurable: true,
    value: { write: vi.fn(async () => {}) },
  })
})

afterEach(() => {
  document.head.innerHTML = ``
  document.body.innerHTML = ``
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe(`复制板块计数`, () => {
  it(`成功复制记录同一操作的配置与各阶段`, async () => {
    installOutput(`<section class="container" style="font-family:serif"><p>正文</p></section>`)
    await copyAndRead()
    const stages = harness.events.filter(item => item.event === `copy_stage`)
    expect(stages.map(item => item.props.stage)).toEqual([`start`, `processing`, `processed`, `clipboard_write`, `success`])
    expect(new Set(stages.map(item => item.props.attempt)).size).toBe(1)
    expect(stages[0].props).toMatchObject({ font: `宋体`, fontSize: `18px` })
    expect(stages[2].props.fontInline).toBe(true)
    // 恢复码提示挂在复制成功之后
    expect(harness.noteFirstPublish).toHaveBeenCalledTimes(1)
  })

  it(`剪贴板 API 和兼容复制均失败时记录失败阶段`, async () => {
    installOutput(`<p>正文</p>`)
    vi.mocked(navigator.clipboard.write).mockRejectedValueOnce(new Error(`denied`))
    const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
    await useEditorCopyActions().handleCopy(`txt`)
    await vi.waitFor(() => {
      expect(harness.events.some(item => item.event === `copy_stage` && item.props.stage === `failed`)).toBe(true)
    }, { timeout: 8000 })
    const stages = harness.events.filter(item => item.event === `copy_stage`)
    expect(stages.slice(-2).map(item => item.props.stage)).toEqual([`fallback`, `failed`])
    expect(stages.at(-1)?.props.reason).toBe(`clipboard_write`)
    expect(harness.events.some(item => item.event === `copy`)).toBe(false)
    expect(harness.noteFirstPublish).not.toHaveBeenCalled()
  })

  it(`两个 md-block 在转换后丢掉 data-block-preset，copy props.blocks 仍是 2`, async () => {
    const first = headingMarkup(`heading-signal-banner`)
    const second = headingMarkup(`heading-editorial-rail`)
    const content = `${first}\n\n段落\n\n${second}`
    expect(parseBlockEntries(content)).toHaveLength(2)

    harness.content = content
    harness.docLength = content.length
    const preview = `${first}${second}<p><img src="https://cdn.example.com/a.png" alt=""></p>`
    const root = installOutput(preview)
    expect(root.querySelectorAll(`[data-block-preset]`)).toHaveLength(2)

    const props = await copyAndRead(`txt`)

    expect(props.blocks).toBe(2)
    expect(props.images).toBe(1)
    expect(props.unsafeImages).toBe(1)
    expect(props.theme).toBe(`ink`)
    expect(props.chars).toBe(bucketCount(content.length))
    expect(props.mpConfigured).toBe(false)
    expect(props.mode).toBe(`txt`)

    const converted = installOutput(preview)
    await processClipboardContent(`#1e6bb8`)
    expect(converted.querySelectorAll(`[data-block-preset]`)).toHaveLength(0)
    expect(parseBlockEntries(content)).toHaveLength(2)
  })

  it(`普通 Markdown 的 copy props.blocks 是 0，即使 DOM 上还留着 data-block-preset`, async () => {
    const content = `# 标题\n\n这是一段普通正文，没有板块。`
    expect(parseBlockEntries(content)).toHaveLength(0)
    harness.content = content
    harness.docLength = content.length
    const root = installOutput(`<h1>标题</h1><p>这是一段普通正文，没有板块。</p><section data-block-preset="leftover">残留</section>`)
    expect(root.querySelectorAll(`[data-block-preset]`)).toHaveLength(1)

    const props = await copyAndRead(`txt`)

    expect(props.blocks).toBe(0)
    expect(props.images).toBe(0)
    expect(props.unsafeImages).toBe(0)
    expect(root.querySelectorAll(`[data-block-preset]`)).toHaveLength(1)
  })

  it(`板块数在 processClipboardContent 之前从正文源数据取`, () => {
    const source = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    const copyFn = source.slice(source.indexOf(`async function copy`))
    expect(copyFn.indexOf(`parseBlockEntries(editorStore.getContent())`)).toBeGreaterThan(-1)
    expect(copyFn.indexOf(`parseBlockEntries(editorStore.getContent())`)).toBeLessThan(copyFn.indexOf(`processClipboardContent`))
    expect(source).not.toContain(`data-block-preset`)
    expect(source).toContain(`blocks: sourceBlockCount`)
  })
})

describe(`草稿推送的复制兜底兼容性`, () => {
  it(`无参数调用 useEditorCopyActions 后 copyToWeChat 可写入 HTML 剪贴板`, async () => {
    installOutput(`<h2>草稿兜底</h2><p>仍可复制</p>`)
    const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
    const { copyToWeChat } = useEditorCopyActions()
    await copyToWeChat()
    await vi.waitFor(() => {
      expect(navigator.clipboard.write).toHaveBeenCalledTimes(1)
    }, { timeout: 8000 })
    const calls = vi.mocked(navigator.clipboard.write).mock.calls
    const item = calls[0]?.[0]?.[0] as unknown as { items: Record<string, Blob | Promise<Blob>> }
    // 真实浏览器会等 ClipboardItem 里的 Promise 都有结果才写入
    expect(await (await item.items[`text/html`]).text()).toContain(`仍可复制`)
  })
})

describe(`复制 HTML 不受图片提示开关影响`, () => {
  it(`同一文章在两种开关下的 text/html 逐字节相同`, async () => {
    const html = `<h2>标题</h2><ul><li>列表</li></ul><blockquote>引用</blockquote><pre>code</pre><table><tr><td>表格</td></tr></table><p><img src="https://cdn.example.com/a.png"></p>`
    const copies: string[] = []
    for (const enabled of [`false`, `true`]) {
      vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, enabled)
      installOutput(html)
      let copied: string | null = null
      Object.defineProperty(navigator, `clipboard`, {
        configurable: true,
        value: { write: vi.fn(async (items: Array<{ items: Record<string, Blob | Promise<Blob>> }>) => {
          copied = await (await items[0].items[`text/html`]).text()
        }) },
      })
      await copyAndRead(`txt`)
      expect(copied).toBeTypeOf(`string`)
      copies.push(copied!)
    }
    expect(copies[1]).toBe(copies[0])
  })
})

describe(`复制图片提示实际路径`, () => {
  const mobi = `https://images.example.com/u/demo/2026/09/abcdefghijklmnopqrstuv.png`

  it(`关闭时无图床配置的警告短语只出现一次`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    installOutput(`<p><img src="https://external.example/a.png"></p>`)
    await copyAndRead(`txt`)
    expect(harness.warning).toHaveBeenCalledTimes(1)
    const message = String(harness.warning.mock.calls[0]?.[0])
    expect(message.match(/微信可能留下或丢掉/g)).toHaveLength(1)
  })

  it(`开启时空 src 进入复制风险提示`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    installOutput(`<p><img src=""></p>`)
    const props = await copyAndRead(`txt`)
    expect(props.unsafeImages).toBe(1)
    expect(harness.warning).toHaveBeenCalledTimes(1)
    expect(String(harness.warning.mock.calls[0]?.[0])).toContain(`空地址`)
  })

  it(`开启时仅首次给 4 秒 info，文章外链仍 warning，均不阻止复制`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    installOutput(`<p><img src="${mobi}"></p>`)
    await copyAndRead(`txt`)
    expect(harness.info).toHaveBeenCalledWith(expect.any(String), { duration: 4000 })
    expect(harness.warning).not.toHaveBeenCalled()
    expect(harness.success).not.toHaveBeenCalled()
    installOutput(`<p><img src="${mobi}"></p>`)
    await copyAndRead(`txt`)
    expect(harness.info).toHaveBeenCalledTimes(1)
    expect(harness.warning).not.toHaveBeenCalled()
    expect(harness.success).not.toHaveBeenCalled()
    installOutput(`<p><img src="https://third.example/a.png"></p>`)
    await copyAndRead(`txt`)
    expect(harness.warning).toHaveBeenCalledTimes(1)
  })
})

describe(`复制与图片转存角标`, () => {
  const marked = `<p>正文</p><img src="https://a.com/1.png" data-mobi-transfer="failed"><img src="https://a.com/2.png" data-mobi-transfer="pending">`

  it(`公众号复制：写进剪贴板的 text/html 里没有角标，复制结束后通知预览重新打标`, async () => {
    installOutput(marked)
    const restored = vi.fn()
    window.addEventListener(PREVIEW_RESTORED_EVENT, restored)
    try {
      await copyAndRead(`txt`)
      const items = vi.mocked(navigator.clipboard.write).mock.calls[0][0] as unknown as Array<{ items: Record<string, Promise<Blob>> }>
      const html = await (await items[0].items[`text/html`]).text()
      expect(html).not.toContain(`data-mobi-transfer`)
      expect(html).toContain(`https://a.com/1.png`)
      expect(restored).toHaveBeenCalledTimes(1)
    }
    finally {
      window.removeEventListener(PREVIEW_RESTORED_EVENT, restored)
    }
  })

  it(`复制 HTML 源码：写进剪贴板的字符串里没有角标`, async () => {
    installOutput(marked)
    // jsdom 里没有剪贴板权限接口，vueuse 走 execCommand 兼容路径：从临时 textarea 里读出实际写入的字符串
    const written: string[] = []
    const original = document.execCommand
    document.execCommand = vi.fn(() => {
      written.push(document.querySelector(`textarea`)?.value ?? ``)
      return true
    })
    try {
      await copyAndRead(`html`)
    }
    finally {
      document.execCommand = original
    }
    expect(written).toHaveLength(1)
    expect(written[0]).toContain(`https://a.com/1.png`)
    expect(written[0]).not.toContain(`data-mobi-transfer`)
  })

  it(`复制失败收尾时同样通知预览重新打标`, async () => {
    installOutput(marked)
    vi.mocked(navigator.clipboard.write).mockRejectedValueOnce(new Error(`denied`))
    const restored = vi.fn()
    window.addEventListener(PREVIEW_RESTORED_EVENT, restored)
    try {
      const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
      await useEditorCopyActions().handleCopy(`txt`)
      await vi.waitFor(() => {
        expect(harness.events.some(item => item.event === `copy_stage` && item.props.stage === `failed`)).toBe(true)
      }, { timeout: 8000 })
      expect(restored).toHaveBeenCalled()
    }
    finally {
      window.removeEventListener(PREVIEW_RESTORED_EVENT, restored)
    }
  })
})

describe(`copy attempt ownership`, () => {
  it(`copies on HTTP when crypto.randomUUID is unavailable`, async () => {
    vi.stubGlobal(`crypto`, { getRandomValues: crypto.getRandomValues.bind(crypto) })
    installOutput(`<p>LAN</p>`)
    await copyAndRead()
    expect(harness.events.find(item => item.event === `copy_stage`)?.props.attempt).toMatch(/^[0-9a-f]{8}$/u)
  })

  it(`only reserves and processes one concurrent copy`, async () => {
    installOutput(`<p>LAN</p>`)
    const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
    const onEnd = vi.fn()
    const actions = useEditorCopyActions({ onEnd })
    await Promise.all([actions.handleCopy(`txt`), actions.handleCopy(`txt`), useEditorCopyActions().handleCopy(`txt`)])
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalled())
    expect(navigator.clipboard.write).toHaveBeenCalledTimes(1)
    expect(harness.events.filter(item => item.event === `copy`)).toHaveLength(1)
  })

  it(`restores the preview and cancels the reservation if copy context fails`, async () => {
    const original = `<p>Original preview</p>`
    const element = installOutput(original)
    const failure = new Error(`could not load image host configuration`)
    harness.hasMpUploadConfig.mockRejectedValueOnce(failure)
    const { useEditorCopyActions } = await import(`@/composables/useEditorCopyActions`)
    const onEnd = vi.fn()
    const onError = vi.fn()
    const actions = useEditorCopyActions({ onEnd, onError })
    await actions.handleCopy(`txt`)
    const item = vi.mocked(navigator.clipboard.write).mock.calls[0][0][0] as unknown as { items: Record<string, Promise<Blob>> }
    await expect(item.items[`text/html`]).rejects.toBe(failure)
    expect(element.innerHTML).toBe(original)
    expect(onError).toHaveBeenCalledOnce()
    expect(onEnd).toHaveBeenCalledOnce()
    await actions.handleCopy(`txt`)
    expect(harness.events.filter(item => item.event === `copy`)).toHaveLength(1)
  })

  it(`checks the asset library once for image warnings and once for success feedback`, () => {
    const source = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    expect(source.match(/isAssetLibraryEnabled\(\)/gu)).toHaveLength(2)
  })
})
