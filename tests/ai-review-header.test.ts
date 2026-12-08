import type { CompareRow } from '@/composables/useAiRewrite'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// 真实挂载 AiReviewHeader.vue（编辑区顶部的 AI 改写头部）：useAiRewrite、useAiGate 和 uiStore 换成可控的假实现
interface Harness {
  calls: unknown[][]
  ui: { isMobile: boolean }
  ai: {
    active: { value: boolean }
    sessionMode: { value: `whole` | `segment` | null }
    liveHunks: { value: unknown[] }
    compareRows: { value: CompareRow[] }
    compareOpen: { value: boolean }
    onlyChanged: { value: boolean }
    selectedRowId: { value: string | null }
    busy: { value: boolean }
  }
}

const harness = { calls: [] } as unknown as Harness
type VueRuntime = typeof import('vue')

let sequence = 0

function makeRow(kind: CompareRow['kind']): CompareRow {
  sequence += 1
  return {
    kind,
    original: kind === `added` ? `` : `原文第 ${sequence} 段`,
    revised: kind === `removed` ? `` : `改后第 ${sequence} 段`,
    revisedFrom: sequence * 10,
    revisedTo: sequence * 10 + 5,
    originalFrom: sequence * 10,
    originalTo: sequence * 10 + 5,
    confidence: kind === `same` ? `exact` : `high`,
    key: `k${sequence}`,
    id: `1:k${sequence}`,
    segmentId: 1,
    segmentFrom: 0,
    accepted: false,
  }
}

describe(`aI 改写头部组件`, () => {
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  let server: { close: () => Promise<void> } | undefined
  let vue: VueRuntime
  let app: { unmount: () => void } | undefined
  let container: HTMLDivElement | undefined
  const originalMatchMedia = window.matchMedia

  beforeAll(async () => {
    Object.assign(globalThis, { __AI_HEADER_HARNESS__: harness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: resolve(tmpdir(), `mobi-ai-header-vitest`),
      clearScreen: false,
      server: { middlewareMode: true, hmr: false, watch: null, preTransformRequests: false },
      appType: `custom`,
      optimizeDeps: { noDiscovery: true, include: [] },
      define: {
        'process.env.NODE_ENV': JSON.stringify(`test`),
        '__VUE_OPTIONS_API__': `true`,
        '__VUE_PROD_DEVTOOLS__': `false`,
        '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__': `false`,
      },
      resolve: {
        alias: { '@': resolve(webRoot, `src`) },
        conditions: [`import`, `module`, `browser`, `default`],
      },
      ssr: {
        noExternal: true,
        resolve: {
          conditions: [`import`, `module`, `browser`, `default`],
          externalConditions: [`import`, `module`, `browser`, `default`],
        },
      },
      plugins: [
        {
          name: `mock-ai-header-deps`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            if (id === `@/composables/useAiRewrite` || id.endsWith(`/composables/useAiRewrite`) || id.endsWith(`/composables/useAiRewrite.ts`))
              return `\0virtual:mock-use-ai-rewrite`
            if (id === `@/composables/useAiGate` || id.endsWith(`/composables/useAiGate`) || id.endsWith(`/composables/useAiGate.ts`))
              return `\0virtual:mock-use-ai-gate`
            if (id === `@/stores/ui` || id.endsWith(`/stores/ui`) || id.endsWith(`/stores/ui.ts`))
              return `\0virtual:mock-ui`
            // 真正的下拉菜单组件用 reka-ui 的类型做 defineProps，这个只编译 script 的测试环境解析不了；换成只渲染插槽的替身
            if (id === `@/components/ui/dropdown-menu` || id.endsWith(`/components/ui/dropdown-menu`) || id.endsWith(`/components/ui/dropdown-menu/index.ts`))
              return `\0virtual:mock-dropdown`
            return null
          },
          load(id) {
            if (id === `\0virtual:mock-use-ai-rewrite`) {
              return `
                import { ref } from 'vue'
                const h = globalThis.__AI_HEADER_HARNESS__
                const ai = {
                  active: ref(false),
                  sessionMode: ref(null),
                  liveHunks: ref([]),
                  compareRows: ref([]),
                  compareOpen: ref(false),
                  onlyChanged: ref(true),
                  selectedRowId: ref(null),
                  busy: ref(false),
                  setCompareOpen(open) { h.calls.push(['setCompareOpen', open]); ai.compareOpen.value = open },
                  stepReview(direction) { h.calls.push(['stepReview', direction]) },
                  finish() { h.calls.push(['finish']); ai.active.value = false },
                  revertAll() { h.calls.push(['revertAll']) },
                }
                h.ai = ai
                export function useAiRewrite() { return ai }
              `
            }
            if (id === `\0virtual:mock-use-ai-gate`) {
              return `
                const h = globalThis.__AI_HEADER_HARNESS__
                export function openAiRewrite(intent) { h.calls.push(['openAiRewrite', intent]) }
              `
            }
            if (id === `\0virtual:mock-dropdown`) {
              return `
                import { defineComponent, h } from 'vue'
                const slotOnly = tag => defineComponent({ inheritAttrs: true, setup: (_, { slots }) => () => h(tag, {}, slots.default?.()) })
                export const DropdownMenu = slotOnly('div')
                export const DropdownMenuTrigger = defineComponent({ setup: (_, { slots }) => () => slots.default?.() })
                export const DropdownMenuContent = slotOnly('div')
                export const DropdownMenuItem = defineComponent({ emits: ['select'], props: ['disabled'], setup: (_, { slots, emit }) => () => h('div', { onClick: () => emit('select') }, slots.default?.()) })
              `
            }
            if (id === `\0virtual:mock-ui`) {
              return `
                const h = globalThis.__AI_HEADER_HARNESS__
                const ui = { isMobile: false }
                h.ui = ui
                export function useUIStore() { return ui }
              `
            }
            return null
          },
        },
        {
          name: `vue-client-sfc`,
          transform(code, id) {
            const filename = id.split(`?`)[0] ?? id
            if (!filename.endsWith(`.vue`))
              return null
            const parsed = compiler.parse(code, { filename })
            if (parsed.errors.length)
              throw new Error(parsed.errors.map(String).join(`\n`))
            const scopeId = `data-v-${filename.replace(/\W/g, ``).slice(-8)}`
            const script = compiler.compileScript(parsed.descriptor, { id: scopeId, inlineTemplate: true })
            return {
              code: typescript.transpileModule(script.content, {
                compilerOptions: { module: typescript.ModuleKind.ESNext, target: typescript.ScriptTarget.ESNext },
                fileName: filename.replace(/\.vue$/, `.ts`),
              }).outputText,
              map: null,
            }
          },
        },
      ],
    })

    const loaded = await server.ssrLoadModule(`/src/components/ai/AiReviewHeader.vue`) as { default: object }
    vue = await server.ssrLoadModule(`vue`) as VueRuntime
    Object.assign(server, { component: loaded.default })
  }, 60_000)

  beforeEach(() => {
    // v-sliding-thumb 用 ResizeObserver 量滑块位置，jsdom 没有
    vi.stubGlobal(`ResizeObserver`, class { observe() {} unobserve() {} disconnect() {} })
    harness.calls.length = 0
    harness.ui.isMobile = false
    harness.ai.active.value = true
    harness.ai.sessionMode.value = `whole`
    harness.ai.liveHunks.value = []
    harness.ai.compareRows.value = []
    harness.ai.compareOpen.value = true
    harness.ai.onlyChanged.value = true
    harness.ai.selectedRowId.value = null
    harness.ai.busy.value = false
    sequence = 0
    // 默认开着「减少动态效果」：不等涟漪，点「全部保留」立刻收起
    window.matchMedia = ((query: string) => ({ matches: query.includes(`reduce`), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  })

  afterEach(() => {
    app?.unmount()
    container?.remove()
    app = undefined
    container = undefined
    window.matchMedia = originalMatchMedia
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await server?.close()
    delete (globalThis as { __AI_HEADER_HARNESS__?: Harness }).__AI_HEADER_HARNESS__
  })

  async function mountHeader() {
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = vue.createApp((server as unknown as { component: object }).component)
    app.mount(container)
    await vue.nextTick()
    return container
  }

  const q = (root: ParentNode, selector: string) => root.querySelector<HTMLElement>(selector)
  const clean = (text: string | null | undefined) => (text ?? ``).replace(/\s+/g, ` `).trim()

  async function click(element: Element | null | undefined) {
    if (!element)
      throw new Error(`找不到可点击的元素`)
    element.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await vue.nextTick()
  }

  it(`没有会话时不显示；手机上也不显示（手机沿用修订栏，第 6 批再改）`, async () => {
    harness.ai.active.value = false
    const hidden = await mountHeader()
    expect(q(hidden, `[data-ai-review-header]`)).toBeNull()
    app?.unmount()
    hidden.remove()

    harness.ai.active.value = true
    harness.ui.isMobile = true
    const mobile = await mountHeader()
    expect(q(mobile, `[data-ai-review-header]`)).toBeNull()
  })

  it(`整篇会话：「AI 改了 N 处」按有改动的行数，分类里 0 的省掉`, async () => {
    harness.ai.compareRows.value = [makeRow(`same`), makeRow(`changed`), makeRow(`changed`), makeRow(`added`), makeRow(`removed`), makeRow(`same`)]
    const root = await mountHeader()
    expect(clean(q(root, `[data-ai-revision-count]`)?.textContent)).toBe(`AI 改了 4 处`)
    expect(clean(q(root, `[data-ai-review-detail]`)?.textContent)).toBe(`改写 2 · 新增 1 · 删除 1`)
  })

  it(`整篇会话没有任何改动行：写「AI 没有改动」`, async () => {
    harness.ai.compareRows.value = [makeRow(`same`)]
    const root = await mountHeader()
    expect(clean(q(root, `[data-ai-revision-count]`)?.textContent)).toBe(`AI 没有改动`)
    expect(q(root, `[data-ai-review-detail]`)).toBeNull()
  })

  it(`逐段会话：按处数，没有并排 / 行内切换、没有「只看改动」、没有位置`, async () => {
    harness.ai.sessionMode.value = `segment`
    harness.ai.liveHunks.value = [{}, {}, {}]
    harness.ai.compareOpen.value = false
    const root = await mountHeader()
    expect(clean(q(root, `[data-ai-revision-count]`)?.textContent)).toBe(`AI 改了 3 处`)
    expect(q(root, `[data-ai-review-detail]`)).toBeNull()
    expect(q(root, `[data-ai-mode-side]`)).toBeNull()
    expect(q(root, `[data-ai-mode-inline]`)).toBeNull()
    expect(q(root, `[data-ai-only-changed]`)).toBeNull()
    expect(q(root, `[data-ai-position]`)).toBeNull()
    expect(q(root, `[data-ai-prev]`)).toBeTruthy()
  })

  it(`并排 / 行内：按 compareOpen 标出当前的，点另一个才切换`, async () => {
    harness.ai.compareRows.value = [makeRow(`changed`)]
    const root = await mountHeader()
    const side = q(root, `[data-ai-mode-side]`)!
    const inline = q(root, `[data-ai-mode-inline]`)!
    expect(clean(side.textContent)).toBe(`并排`)
    expect(clean(inline.textContent)).toBe(`行内`)
    expect([side, inline].map(el => el.getAttribute(`aria-pressed`))).toEqual([`true`, `false`])

    await click(inline)
    expect(harness.calls).toEqual([[`setCompareOpen`, false]])
    expect([side, inline].map(el => el.getAttribute(`aria-pressed`))).toEqual([`false`, `true`])
    expect(side.classList.contains(`is-on`)).toBe(false)
    expect(inline.classList.contains(`is-on`)).toBe(true)

    harness.calls.length = 0
    await click(side)
    expect(harness.calls).toEqual([[`setCompareOpen`, true]])
  })

  it(`「只看改动」只在并排时出现，读写 ai.onlyChanged`, async () => {
    harness.ai.compareRows.value = [makeRow(`same`), makeRow(`changed`)]
    const root = await mountHeader()
    const toggle = q(root, `[data-ai-only-changed]`)!
    expect(toggle.getAttribute(`role`)).toBe(`switch`)
    expect(toggle.getAttribute(`aria-checked`)).toBe(`true`)
    await click(toggle)
    expect(harness.ai.onlyChanged.value).toBe(false)
    expect(toggle.getAttribute(`aria-checked`)).toBe(`false`)

    harness.ai.compareOpen.value = false
    await vue.nextTick()
    expect(q(root, `[data-ai-only-changed]`)).toBeNull()
  })

  it(`上一处 / 下一处调用 stepReview；位置按选中的行显示「第几处 / 共几处」`, async () => {
    const rows = [makeRow(`same`), makeRow(`changed`), makeRow(`added`), makeRow(`removed`)]
    harness.ai.compareRows.value = rows
    const root = await mountHeader()
    // 还没选中任何一处：只写总数，不写「0 / 3」
    expect(clean(q(root, `[data-ai-position]`)?.textContent)).toBe(`共 3 处`)
    harness.ai.selectedRowId.value = rows[2].id
    await vue.nextTick()
    expect(clean(q(root, `[data-ai-position]`)?.textContent)).toBe(`2 / 3`)

    await click(q(root, `[data-ai-prev]`))
    await click(q(root, `[data-ai-next]`))
    expect(harness.calls).toEqual([[`stepReview`, -1], [`stepReview`, 1]])
    expect(q(root, `[data-ai-prev]`)?.getAttribute(`aria-label`)).toBe(`上一处`)
    expect(q(root, `[data-ai-next]`)?.getAttribute(`aria-label`)).toBe(`下一处`)
  })

  it(`「全部保留」调用 finish，「全部还原」调用 revertAll；busy 时「全部还原」禁用`, async () => {
    harness.ai.compareRows.value = [makeRow(`changed`)]
    const root = await mountHeader()
    const revert = q(root, `[data-ai-revert-all]`) as HTMLButtonElement
    expect(clean(revert.textContent)).toBe(`全部还原`)
    expect(clean(q(root, `[data-ai-finish]`)?.textContent)).toBe(`全部保留`)

    harness.ai.busy.value = true
    await vue.nextTick()
    expect(revert.disabled).toBe(true)
    harness.ai.busy.value = false
    await vue.nextTick()

    await click(revert)
    expect(harness.calls).toEqual([[`revertAll`]])
    harness.calls.length = 0
    await click(q(root, `[data-ai-finish]`))
    expect(harness.calls).toEqual([[`finish`]])
  })

  it(`「⋯」菜单里放换一版和在此基础上继续，各自打开改写面板（菜单用替身渲染，真实的点开 / 键盘行为在浏览器里验）`, async () => {
    harness.ai.compareRows.value = [makeRow(`changed`)]
    const root = await mountHeader()
    expect(q(root, `[data-ai-more]`)?.getAttribute(`aria-label`)).toBe(`更多`)
    expect(clean(q(root, `[data-ai-regenerate]`)?.textContent)).toBe(`换一版`)
    expect(clean(q(root, `[data-ai-continue]`)?.textContent)).toBe(`在此基础上继续`)
    await click(q(root, `[data-ai-regenerate]`))
    await click(q(root, `[data-ai-continue]`))
    expect(harness.calls).toEqual([[`openAiRewrite`, `regenerate`], [`openAiRewrite`, `continue`]])
  })

  it(`动效开着时点「全部保留」：会话立刻结束，头部多留一个强调时长（计数涟漪），期间不能再点`, async () => {
    window.matchMedia = originalMatchMedia
    vi.useFakeTimers({ toFake: [`setTimeout`, `clearTimeout`] })
    harness.ai.compareRows.value = [makeRow(`changed`), makeRow(`added`)]
    const root = await mountHeader()
    await click(q(root, `[data-ai-finish]`))
    expect(harness.calls).toEqual([[`finish`]])
    const header = q(root, `[data-ai-review-header]`)
    expect(header).toBeTruthy()
    expect(header?.hasAttribute(`inert`)).toBe(true)
    // 计数冻结在点击那一刻，不会变成「AI 没有改动」
    expect(clean(q(root, `[data-ai-revision-count]`)?.textContent)).toBe(`AI 改了 2 处`)

    vi.advanceTimersByTime(400)
    await vue.nextTick()
    await vue.nextTick()
    expect(q(root, `[data-ai-review-header]`)).toBeNull()
  })
})

describe(`aI 改写头部的样式约定`, () => {
  const css = readFileSync(resolve(process.cwd(), `apps/web/src/components/ai/ai-review-header.css`), `utf8`)

  it(`只用令牌：没有写死的字号、时长和曲线`, () => {
    expect(css).not.toMatch(/font-size:\s*\d/)
    // 减少动态效果时的 1ms 是「几乎没有过渡」，不算写死的时长
    expect(css.replaceAll(`transition-duration: 1ms`, ``)).not.toMatch(/\d+ms/)
    expect(css).not.toMatch(/cubic-bezier|[\s:]ease(-in|-out|-in-out)?\s*[;)]/)
  })

  it(`卡片窄的时候先收掉分类统计，再换行；小字号不用宋体`, () => {
    expect(css).toMatch(/\.ai-review\s*\{[^}]*container-type:\s*inline-size/)
    expect(css).toMatch(/@container \(max-width: \d+px\)\s*\{[^}]*\.ai-review__detail\s*\{[^}]*display:\s*none/)
    expect(css).not.toMatch(/font-family:\s*var\(--mobi-font-title\)/)
  })

  it(`头部一行放下，窄了换行；「全部保留」是朱砂主按钮，其余是次级`, () => {
    expect(css).toMatch(/\.ai-review\s*\{[^}]*flex-wrap:\s*wrap/)
    expect(css).toMatch(/\.ai-review__primary\s*\{[^}]*background:\s*var\(--mobi-primary-fill\)/)
  })
})

describe(`aI 改写头部的接线`, () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
  const bar = read(`apps/web/src/components/ai/AiRevisionBar.vue`)

  it(`桌面写页：头部是正文卡片的第一个子元素，在稿名之前；手机不挂`, () => {
    const header = editor.indexOf(`<AiReviewHeader v-if="!isMobile" />`)
    expect(header).toBeGreaterThan(0)
    expect(header).toBeLessThan(editor.indexOf(`class="editor-paper"`))
    expect(header).toBeGreaterThan(editor.indexOf(`<div class="workspace-panel editor-panel"`))
  })

  it(`行内标注的界面层挂在修订栏组件里（它在写页里无条件挂载，桌面手机都在），编辑器装的是带行内标注的 aiRevision()`, () => {
    expect(bar).toContain(`useAiInlineDiff()`)
    expect(read(`apps/web/src/utils/ai/revision-field.ts`)).toContain(`aiInlineDiff()`)
  })

  it(`修订栏组件不再渲染任何条（桌面是编辑区头部，手机是底部审阅卡）；预览高亮和原句卡片的逻辑还在它里面`, () => {
    expect(bar).not.toContain(`data-ai-revision-bar`)
    expect(bar).toContain(`paintHighlights`)
    expect(bar).toContain(`data-ai-revision-card`)
  })
})
