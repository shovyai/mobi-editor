import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// 真实挂载 AiReviewCard.vue（手机底部的单处审阅卡）：useAiRewrite、useAiGate、uiStore 和 BottomSheet 换成可控的假实现
interface Item { id: string, kind: `changed` | `added` | `removed`, original: string, revised: string, summary: string }
interface Harness {
  calls: unknown[][]
  ui: { isMobile: boolean }
  ai: {
    active: { value: boolean }
    reviewItems: { value: Item[] }
    selectedRowId: { value: string | null }
    busy: { value: boolean }
  }
}

const harness = { calls: [] } as unknown as Harness
type VueRuntime = typeof import('vue')

function item(id: string, kind: Item[`kind`] = `changed`, overrides: Partial<Item> = {}): Item {
  return {
    id,
    kind,
    original: kind === `added` ? `` : `原文 ${id}`,
    revised: kind === `removed` ? `` : `改后 ${id}`,
    summary: kind === `added` ? `新增的段` : kind === `removed` ? `删除的段` : `改了 1 处词句`,
    ...overrides,
  }
}

describe(`aI 单处审阅卡组件`, () => {
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  let server: { close: () => Promise<void> } | undefined
  let vue: VueRuntime
  let app: { unmount: () => void } | undefined
  let container: HTMLDivElement | undefined

  beforeAll(async () => {
    Object.assign(globalThis, { __AI_CARD_HARNESS__: harness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: resolve(tmpdir(), `mobi-ai-card-vitest`),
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
          name: `mock-ai-card-deps`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            if (id === `@/composables/useAiRewrite` || id.endsWith(`/composables/useAiRewrite`) || id.endsWith(`/composables/useAiRewrite.ts`))
              return `\0virtual:mock-use-ai-rewrite`
            if (id === `@/composables/useAiGate` || id.endsWith(`/composables/useAiGate`) || id.endsWith(`/composables/useAiGate.ts`))
              return `\0virtual:mock-use-ai-gate`
            if (id === `@/stores/ui` || id.endsWith(`/stores/ui`) || id.endsWith(`/stores/ui.ts`))
              return `\0virtual:mock-ui`
            if (id === `@/components/drawers/BottomSheet.vue` || id.endsWith(`/drawers/BottomSheet.vue`))
              return `\0virtual:mock-sheet`
            return null
          },
          load(id) {
            if (id === `\0virtual:mock-use-ai-rewrite`) {
              return `
                import { ref } from 'vue'
                const h = globalThis.__AI_CARD_HARNESS__
                const ai = {
                  active: ref(false),
                  reviewItems: ref([]),
                  selectedRowId: ref(null),
                  busy: ref(false),
                  selectReviewItem(id) { h.calls.push(['select', id]); ai.selectedRowId.value = id },
                  restoreReviewItem(id) { h.calls.push(['restore', id]); ai.reviewItems.value = ai.reviewItems.value.filter(item => item.id !== id) },
                  keepReviewItem(id) { h.calls.push(['keep', id]); ai.reviewItems.value = ai.reviewItems.value.filter(item => item.id !== id) },
                  stepReviewItem(direction) { h.calls.push(['step', direction]) },
                  finish() { h.calls.push(['finish']); ai.active.value = false },
                  revertAll() { h.calls.push(['revertAll']) },
                }
                h.ai = ai
                export function useAiRewrite() { return ai }
              `
            }
            if (id === `\0virtual:mock-use-ai-gate`) {
              return `
                const h = globalThis.__AI_CARD_HARNESS__
                export function openAiRewrite(intent) { h.calls.push(['openAiRewrite', intent]) }
              `
            }
            if (id === `\0virtual:mock-ui`) {
              return `
                const h = globalThis.__AI_CARD_HARNESS__
                const ui = { isMobile: true }
                h.ui = ui
                export function useUIStore() { return ui }
              `
            }
            if (id === `\0virtual:mock-sheet`) {
              return `
                import { defineComponent, h } from 'vue'
                export default defineComponent({ props: ['open', 'title', 'size'], emits: ['update:open'], setup: (p, { slots }) => () => p.open ? h('div', { class: 'sheet-mock' }, slots.default?.()) : null })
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

    const loaded = await server.ssrLoadModule(`/src/components/ai/AiReviewCard.vue`) as { default: object }
    vue = await server.ssrLoadModule(`vue`) as VueRuntime
    Object.assign(server, { component: loaded.default })
  }, 60_000)

  beforeEach(() => {
    harness.calls.length = 0
    harness.ui.isMobile = true
    harness.ai.active.value = true
    harness.ai.reviewItems.value = [item(`a`), item(`b`, `added`), item(`c`, `removed`), item(`d`)]
    harness.ai.selectedRowId.value = `a`
    harness.ai.busy.value = false
  })

  afterEach(() => {
    app?.unmount()
    container?.remove()
    app = undefined
    container = undefined
  })

  afterAll(async () => {
    await server?.close()
    delete (globalThis as { __AI_CARD_HARNESS__?: Harness }).__AI_CARD_HARNESS__
  })

  async function mountCard() {
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = vue.createApp((server as unknown as { component: object }).component)
    app.mount(container)
    await vue.nextTick()
    return container
  }

  const q = (root: ParentNode, selector: string) => root.querySelector<HTMLElement>(selector)
  const clean = (text: string | null | undefined) => (text ?? ``).replace(/\s+/g, ` `).trim()
  const tick = async () => {
    await vue.nextTick()
    await vue.nextTick()
  }

  async function click(element: Element | null | undefined) {
    if (!element)
      throw new Error(`找不到可点击的元素`)
    element.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await tick()
  }

  function swipe(element: HTMLElement, dx: number, dy = 0) {
    element.dispatchEvent(new MouseEvent(`pointerdown`, { bubbles: true, clientX: 200, clientY: 300 }))
    element.dispatchEvent(new MouseEvent(`pointerup`, { bubbles: true, clientX: 200 + dx, clientY: 300 + dy }))
  }

  it(`桌面、没有会话、没有可审阅的处：不显示`, async () => {
    harness.ui.isMobile = false
    expect(q(await mountCard(), `[data-ai-review-card]`)).toBeNull()
    app?.unmount()
    container?.remove()

    harness.ui.isMobile = true
    harness.ai.active.value = false
    expect(q(await mountCard(), `[data-ai-review-card]`)).toBeNull()
  })

  it(`头部：种类 · 第几处，右边「i / n」，一句话说明改了什么`, async () => {
    const root = await mountCard()
    expect(clean(q(root, `[data-ai-card-kind]`)?.textContent)).toBe(`改写 · 第 1 处`)
    expect(clean(q(root, `[data-ai-card-position]`)?.textContent)).toBe(`1 / 4`)
    expect(clean(q(root, `[data-ai-card-summary]`)?.textContent)).toBe(`改了 1 处词句`)

    harness.ai.selectedRowId.value = `b`
    await tick()
    expect(clean(q(root, `[data-ai-card-kind]`)?.textContent)).toBe(`新增 · 第 2 处`)
    expect(clean(q(root, `[data-ai-card-position]`)?.textContent)).toBe(`2 / 4`)
    harness.ai.selectedRowId.value = `c`
    await tick()
    expect(clean(q(root, `[data-ai-card-kind]`)?.textContent)).toBe(`删除 · 第 3 处`)
  })

  it(`还没选中（或选中的处已经不在）：自动选中第一处`, async () => {
    harness.ai.selectedRowId.value = null
    await mountCard()
    expect(harness.calls).toContainEqual([`select`, `a`])
  })

  it(`「看原文」：点开显示这一处的原文，再点收起；换到另一处自动收起`, async () => {
    const root = await mountCard()
    expect(q(root, `[data-ai-card-original]`)).toBeNull()
    const toggle = q(root, `[data-ai-card-toggle]`)!
    expect(clean(toggle.textContent)).toBe(`看原文`)
    expect(toggle.getAttribute(`aria-pressed`)).toBe(`false`)
    await click(toggle)
    expect(clean(q(root, `[data-ai-card-original]`)?.textContent)).toBe(`原文 a`)
    expect(clean(toggle.textContent)).toBe(`收起原文`)
    expect(toggle.getAttribute(`aria-pressed`)).toBe(`true`)

    harness.ai.selectedRowId.value = `d`
    await tick()
    expect(q(root, `[data-ai-card-original]`)).toBeNull()
  })

  it(`新增的段没有原文：不给「看原文」；删除的段原文一直显示`, async () => {
    const root = await mountCard()
    harness.ai.selectedRowId.value = `b`
    await tick()
    expect(q(root, `[data-ai-card-toggle]`)).toBeNull()
    harness.ai.selectedRowId.value = `c`
    await tick()
    expect(q(root, `[data-ai-card-toggle]`)).toBeNull()
    expect(clean(q(root, `[data-ai-card-original]`)?.textContent)).toBe(`原文 c`)
  })

  it(`「保留」：保留这一处，然后滑到下一处（同一位置上顶上来的那一处）`, async () => {
    const root = await mountCard()
    await click(q(root, `[data-ai-card-keep]`))
    expect(harness.calls).toContainEqual([`keep`, `a`])
    expect(harness.calls).toContainEqual([`select`, `b`])
  })

  it(`「还原」：还原这一处并滑到下一处；是最后一处时选中前一处`, async () => {
    harness.ai.selectedRowId.value = `d`
    const root = await mountCard()
    await click(q(root, `[data-ai-card-restore]`))
    expect(harness.calls).toContainEqual([`restore`, `d`])
    expect(harness.calls).toContainEqual([`select`, `c`])
  })

  it(`所有处都处理完（还在会话里，比如都保留了）：自动结束会话`, async () => {
    harness.ai.reviewItems.value = [item(`a`)]
    const root = await mountCard()
    await click(q(root, `[data-ai-card-keep]`))
    await tick()
    expect(harness.calls).toContainEqual([`finish`])
    expect(q(root, `[data-ai-review-card]`)).toBeNull()
  })

  it(`横滑翻页：向左滑下一处，向右滑上一处；竖着滚不翻页`, async () => {
    const root = await mountCard()
    const body = q(root, `[data-ai-card-body]`)!
    swipe(body, -80)
    swipe(body, 80)
    swipe(body, -20)
    swipe(body, -90, 80)
    expect(harness.calls.filter(call => call[0] === `step`)).toEqual([[`step`, 1], [`step`, -1]])
  })

  it(`上一处 / 下一处按钮（读屏和不方便滑的人用）`, async () => {
    const root = await mountCard()
    await click(q(root, `[data-ai-card-prev]`))
    await click(q(root, `[data-ai-card-next]`))
    expect(harness.calls.filter(call => call[0] === `step`)).toEqual([[`step`, -1], [`step`, 1]])
    expect(q(root, `[data-ai-card-prev]`)?.getAttribute(`aria-label`)).toBe(`上一处`)
  })

  it(`busy 时「还原」「保留」禁用`, async () => {
    const root = await mountCard()
    harness.ai.busy.value = true
    await tick()
    expect((q(root, `[data-ai-card-keep]`) as HTMLButtonElement).disabled).toBe(true)
    expect((q(root, `[data-ai-card-restore]`) as HTMLButtonElement).disabled).toBe(true)
  })

  it(`「⋯」面板：全部还原、换一版、在此基础上继续`, async () => {
    const root = await mountCard()
    expect(q(root, `.sheet-mock`)).toBeNull()
    await click(q(root, `[data-ai-card-more]`))
    const labels = Array.from(root.ownerDocument.querySelectorAll(`.sheet-mock button`), el => clean(el.textContent))
    expect(labels).toEqual([`全部还原`, `换一版`, `在此基础上继续`])
    await click(root.ownerDocument.querySelector(`[data-ai-card-revert-all]`))
    await click(q(root, `[data-ai-card-more]`))
    await click(root.ownerDocument.querySelector(`[data-ai-card-regenerate]`))
    await click(q(root, `[data-ai-card-more]`))
    await click(root.ownerDocument.querySelector(`[data-ai-card-continue]`))
    expect(harness.calls.filter(call => call[0] === `revertAll` || call[0] === `openAiRewrite`)).toEqual([[`revertAll`], [`openAiRewrite`, `regenerate`], [`openAiRewrite`, `continue`]])
  })
})

describe(`aI 审阅卡的样式约定`, () => {
  const css = readFileSync(resolve(process.cwd(), `apps/web/src/components/ai/ai-review-card.css`), `utf8`)

  it(`贴底的面板：上两角面板圆角、抬高阴影；只用令牌（没有写死的字号和时长）`, () => {
    expect(css).toMatch(/\.ai-card\s*\{[^}]*border-radius: var\(--mobi-radius-panel\) var\(--mobi-radius-panel\) 0 0/u)
    expect(css).toMatch(/\.ai-card\s*\{[^}]*box-shadow: var\(--mobi-elev-3\)/u)
    expect(css).not.toMatch(/font-size:\s*\d/u)
    expect(css.replaceAll(`transition-duration: 1ms`, ``)).not.toMatch(/\d+ms/u)
  })

  it(`「保留」是墨色主按钮，「还原」是次级；两个按钮 48 高`, () => {
    expect(css).toMatch(/\.ai-card__keep\s*\{[^}]*background: var\(--mobi-ink-solid\)/u)
    expect(css).toMatch(/\.ai-card__btn\s*\{[^}]*height: 48px/u)
  })
})
