import type { CompareRow } from '@/composables/useAiRewrite'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// 真实挂载 AiCompareColumn.vue：起一个只服务本组件的 vite 服务，useAiRewrite 和 uiStore 换成可控的假实现
interface Harness {
  calls: unknown[][]
  ui: { isMobile: boolean }
  ai: {
    compareRows: { value: CompareRow[] }
    activeRowId: { value: string | null }
    onlyChanged: { value: boolean }
    selectedRowId: { value: string | null }
    scrollRowId: { value: string | null }
    busy: { value: boolean }
  }
}

const harness = { calls: [] } as unknown as Harness
type VueRuntime = typeof import('vue')

let sequence = 0

function makeRow(kind: CompareRow['kind'], overrides: Partial<CompareRow> = {}): CompareRow {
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
    ...overrides,
  }
}

describe(`aI 对照栏组件`, () => {
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  let server: { close: () => Promise<void> } | undefined
  let vue: VueRuntime
  let app: { unmount: () => void } | undefined
  let container: HTMLDivElement | undefined
  const scrollIntoView = vi.fn()

  beforeAll(async () => {
    Object.assign(globalThis, { __AI_COMPARE_HARNESS__: harness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: resolve(tmpdir(), `mobi-ai-compare-vitest`),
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
          name: `mock-ai-compare-deps`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            if (id === `@/composables/useAiRewrite` || id.endsWith(`/composables/useAiRewrite`) || id.endsWith(`/composables/useAiRewrite.ts`))
              return `\0virtual:mock-use-ai-rewrite`
            if (id === `@/stores/ui` || id.endsWith(`/stores/ui`) || id.endsWith(`/stores/ui.ts`))
              return `\0virtual:mock-ui`
            return null
          },
          load(id) {
            if (id === `\0virtual:mock-use-ai-rewrite`) {
              return `
                import { ref } from 'vue'
                const h = globalThis.__AI_COMPARE_HARNESS__
                const ai = {
                  compareRows: ref([]),
                  activeRowId: ref(null),
                  onlyChanged: ref(true),
                  selectedRowId: ref(null),
                  scrollRowId: ref(null),
                  busy: ref(false),
                  selectRow(id) { ai.selectedRowId.value = id },
                  restoreRow(id) { h.calls.push(['restoreRow', id]) },
                  keepRow(id) { h.calls.push(['keepRow', id]) },
                  focusRow(id) { h.calls.push(['focusRow', id]) },
                  scrollPreviewToRow(id) { h.calls.push(['scrollPreviewToRow', id]) },
                  setCompareOpen(open) { h.calls.push(['setCompareOpen', open]) },
                }
                h.ai = ai
                export function useAiRewrite() { return ai }
              `
            }
            if (id === `\0virtual:mock-ui`) {
              return `
                const h = globalThis.__AI_COMPARE_HARNESS__
                const ui = {
                  isMobile: false,
                  setViewModeByUser(mode) { h.calls.push(['setViewModeByUser', mode]) },
                }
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

    const loaded = await server.ssrLoadModule(`/src/components/ai/AiCompareColumn.vue`) as { default: object }
    vue = await server.ssrLoadModule(`vue`) as VueRuntime
    Object.assign(server, { component: loaded.default })
  }, 60_000)

  beforeEach(() => {
    harness.calls.length = 0
    harness.ui.isMobile = false
    harness.ai.compareRows.value = []
    harness.ai.activeRowId.value = null
    harness.ai.onlyChanged.value = true
    harness.ai.selectedRowId.value = null
    harness.ai.scrollRowId.value = null
    harness.ai.busy.value = false
    sequence = 0
    scrollIntoView.mockReset()
    Object.defineProperty(Element.prototype, `scrollIntoView`, { configurable: true, value: scrollIntoView })
  })

  afterEach(() => {
    app?.unmount()
    container?.remove()
    app = undefined
    container = undefined
    vi.useRealTimers()
  })

  afterAll(async () => {
    await server?.close()
    delete (globalThis as { __AI_COMPARE_HARNESS__?: Harness }).__AI_COMPARE_HARNESS__
  })

  async function mountWith(rows: CompareRow[]) {
    harness.ai.compareRows.value = rows
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = vue.createApp((server as unknown as { component: object }).component)
    app.mount(container)
    await vue.nextTick()
    return container
  }

  function rowEls(root: ParentNode) {
    return Array.from(root.querySelectorAll<HTMLElement>(`[data-ai-compare-row]`))
  }

  function clean(text: string | null | undefined) {
    return (text ?? ``).replace(/\s+/g, ` `).trim()
  }

  async function click(element: Element | null | undefined) {
    if (!element)
      throw new Error(`找不到可点击的元素`)
    element.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await vue.nextTick()
  }

  it(`没有可对照的行时显示空状态`, async () => {
    const root = await mountWith([])
    expect(root.querySelector(`[data-ai-compare]`)).toBeTruthy()
    expect(clean(root.querySelector(`[data-ai-compare-empty]`)?.textContent)).toBe(`还没有可对照的改动`)
    expect(rowEls(root)).toHaveLength(0)
    expect(root.querySelector(`[data-ai-compare-stats]`)).toBeNull()
    expect(root.querySelector(`[data-ai-compare-only-changed]`)).toBeNull()
  })

  it(`对照栏自己没有头部（统计、只看改动、全部保留、返回编辑都在编辑区顶部的 AiReviewHeader 里；手机没有对照栏，用底部审阅卡）`, async () => {
    const root = await mountWith([makeRow(`changed`), makeRow(`same`)])
    expect(root.querySelector(`[data-ai-compare-stats]`)).toBeNull()
    expect(root.querySelector(`[data-ai-compare-only-changed]`)).toBeNull()
    expect(root.querySelector(`[data-ai-compare-back]`)).toBeNull()
    expect(root.querySelector(`[data-ai-compare-keep-all]`)).toBeNull()
    expect(root.querySelector(`[data-ai-compare-revert-all]`)).toBeNull()
  })

  it(`「只看有改动的」默认开：连续的未改动行合成一条摘要，点开展开这一批`, async () => {
    const root = await mountWith([
      makeRow(`same`),
      makeRow(`same`),
      makeRow(`changed`),
      makeRow(`same`),
      makeRow(`added`),
    ])
    // 开关在 ai.onlyChanged 里（头部和对照栏共用），默认开
    expect(harness.ai.onlyChanged.value).toBe(true)
    // 两条摘要（2 段、1 段）+ 两个有改动的行
    expect(Array.from(root.querySelectorAll(`[data-ai-compare-fold]`)).map(el => clean(el.textContent))).toEqual([`未改动 · 2 段`, `未改动 · 1 段`])
    expect(rowEls(root).map(el => el.dataset.kind)).toEqual([`changed`, `added`])

    await click(root.querySelector(`[data-ai-compare-fold]`))
    expect(rowEls(root).map(el => el.dataset.kind)).toEqual([`same`, `same`, `changed`, `added`])
    expect(root.querySelector(`[data-ai-compare-fold]`)?.getAttribute(`aria-expanded`)).toBe(`true`)

    await click(root.querySelector(`[data-ai-compare-fold]`))
    expect(rowEls(root).map(el => el.dataset.kind)).toEqual([`changed`, `added`])
  })

  it(`关掉「只看有改动的」后全部展开，没有摘要`, async () => {
    const root = await mountWith([makeRow(`same`), makeRow(`changed`), makeRow(`same`)])
    harness.ai.onlyChanged.value = false
    await vue.nextTick()
    expect(root.querySelector(`[data-ai-compare-fold]`)).toBeNull()
    expect(rowEls(root).map(el => el.dataset.kind)).toEqual([`same`, `changed`, `same`])
    // 未改动的行没有任何动作
    const same = rowEls(root)[0]
    expect(same.querySelector(`[data-ai-compare-restore]`)).toBeNull()
    expect(same.querySelector(`[data-ai-compare-keep]`)).toBeNull()
  })

  it(`changed 两栏都有文字；added 左栏占位「新增」；removed 右栏占位「已删」`, async () => {
    const changed = makeRow(`changed`, { original: `旧的一句\n第二行`, revised: `新的一句` })
    const added = makeRow(`added`, { revised: `凭空多出来的` })
    const removed = makeRow(`removed`, { original: `被删掉的` })
    const root = await mountWith([changed, added, removed])
    const [changedEl, addedEl, removedEl] = rowEls(root)

    const cell = (el: HTMLElement, side: `original` | `revised`) => el.querySelector(`.ai-compare__cell--${side}`)
    expect(clean(cell(changedEl, `original`)?.textContent)).toContain(`旧的一句 第二行`)
    expect(cell(changedEl, `original`)?.querySelector(`.ai-compare__text`)?.textContent?.trim()).toBe(`旧的一句\n第二行`)
    expect(clean(cell(changedEl, `revised`)?.textContent)).toContain(`新的一句`)

    expect(cell(addedEl, `original`)?.querySelector(`.ai-compare__placeholder`)?.textContent?.trim()).toBe(`新增`)
    expect(clean(cell(addedEl, `revised`)?.textContent)).toContain(`凭空多出来的`)

    expect(clean(cell(removedEl, `original`)?.textContent)).toContain(`被删掉的`)
    expect(cell(removedEl, `revised`)?.querySelector(`.ai-compare__placeholder`)?.textContent?.trim()).toBe(`已删`)
  })

  it(`改了几个字的行逐字标注：原文一侧删掉的字带 del，改后一侧新增的字带 ins，文字拼起来不变`, async () => {
    const row = makeRow(`changed`, { original: `先看成稿，再动手改`, revised: `先看成品，再动手改` })
    const root = await mountWith([row])
    const original = root.querySelector(`.ai-compare__cell--original .ai-compare__text`)!
    const revised = root.querySelector(`.ai-compare__cell--revised .ai-compare__text`)!
    expect(Array.from(original.querySelectorAll(`del`), el => el.textContent)).toEqual([`稿`])
    expect(Array.from(revised.querySelectorAll(`ins`), el => el.textContent)).toEqual([`品`])
    expect(original.querySelector(`ins`)).toBeNull()
    expect(revised.querySelector(`del`)).toBeNull()
    expect(original.textContent).toBe(`先看成稿，再动手改`)
    expect(revised.textContent).toBe(`先看成品，再动手改`)
  })

  it(`改动超过一半（重写）的行不逐字标，只显示两边的文字`, async () => {
    const row = makeRow(`changed`, { original: `最后，别忘了给文章留一个收尾。`, revised: `结尾常被忽略，不如回到读者最在意的问题上。` })
    const root = await mountWith([row])
    expect(root.querySelector(`[data-ai-compare-row] del, [data-ai-compare-row] ins`)).toBeNull()
    expect(root.querySelector(`.ai-compare__cell--revised .ai-compare__text`)?.textContent).toBe(row.revised)
  })

  it(`新增、删除的行和「对应不确定」的行不逐字标（没有可靠的前后对应）`, async () => {
    const rows = [
      makeRow(`added`, { revised: `全新的一段` }),
      makeRow(`removed`, { original: `被删的一段` }),
      makeRow(`changed`, { original: `先看成稿，再动手改`, revised: `先看成品，再动手改`, confidence: `low` }),
    ]
    const root = await mountWith(rows)
    expect(root.querySelector(`[data-ai-compare-row] del, [data-ai-compare-row] ins`)).toBeNull()
  })

  it(`文字按字符串显示，不当作 HTML 解析`, async () => {
    const root = await mountWith([makeRow(`changed`, { revised: `<b>粗</b>` })])
    expect(root.querySelector(`[data-ai-compare-row] b`)).toBeNull()
    expect(root.querySelector(`.ai-compare__cell--revised .ai-compare__text`)?.textContent?.trim()).toBe(`<b>粗</b>`)
  })

  it(`low 置信的行有「对应不确定」标签，其余没有`, async () => {
    const root = await mountWith([makeRow(`changed`, { confidence: `low` }), makeRow(`changed`)])
    const [low, high] = rowEls(root)
    const tag = low.querySelector(`[data-ai-compare-low]`)
    expect(clean(tag?.textContent)).toBe(`对应不确定`)
    expect(tag?.getAttribute(`title`)).toContain(`仅供参考`)
    expect(high.querySelector(`[data-ai-compare-low]`)).toBeNull()
  })

  it(`exact 置信的 changed 行（只改了标记）不显示「对应不确定」，也有还原按钮`, async () => {
    const root = await mountWith([makeRow(`changed`, { confidence: `exact` })])
    const el = rowEls(root)[0]
    expect(el.dataset.confidence).toBe(`exact`)
    expect(el.querySelector(`[data-ai-compare-low]`)).toBeNull()
    expect(el.querySelector(`[data-ai-compare-restore]`)).toBeTruthy()
  })

  it(`「保留」按钮的提示说明：去掉高亮，全部撤销时仍会还原`, async () => {
    const root = await mountWith([makeRow(`changed`)])
    const keep = rowEls(root)[0].querySelector(`[data-ai-compare-keep]`)
    expect(keep?.getAttribute(`title`)).toBe(`接受这一段的改动，去掉高亮；全部撤销时仍会还原`)
  })

  it(`保留过的行右栏显示「已保留」，不再有「保留」按钮，仍可还原`, async () => {
    const root = await mountWith([makeRow(`changed`, { accepted: true }), makeRow(`changed`)])
    const [kept, fresh] = rowEls(root)
    expect(kept.classList.contains(`is-kept`)).toBe(true)
    expect(clean(kept.querySelector(`[data-ai-compare-kept]`)?.textContent)).toBe(`已保留`)
    expect(kept.querySelector(`[data-ai-compare-keep]`)).toBeNull()
    expect(kept.querySelector(`[data-ai-compare-restore]`)).toBeTruthy()
    expect(fresh.querySelector(`[data-ai-compare-kept]`)).toBeNull()
    expect(fresh.querySelector(`[data-ai-compare-keep]`)).toBeTruthy()
  })

  it(`removed 行只有「还原这一段」，没有「保留」`, async () => {
    const root = await mountWith([makeRow(`removed`)])
    const el = rowEls(root)[0]
    expect(el.querySelector(`[data-ai-compare-keep]`)).toBeNull()
    expect(clean(el.querySelector(`[data-ai-compare-restore]`)?.textContent)).toBe(`还原这一段`)
  })

  it(`点「还原这一段」「保留」分别调用 restoreRow / keepRow，且不触发定位`, async () => {
    const changed = makeRow(`changed`)
    const added = makeRow(`added`)
    const root = await mountWith([changed, added])
    const [changedEl, addedEl] = rowEls(root)
    await click(changedEl.querySelector(`[data-ai-compare-restore]`))
    await click(addedEl.querySelector(`[data-ai-compare-keep]`))
    expect(harness.calls).toEqual([[`restoreRow`, changed.id], [`keepRow`, added.id]])
  })

  it(`busy 时动作按钮禁用`, async () => {
    const root = await mountWith([makeRow(`changed`)])
    harness.ai.busy.value = true
    await vue.nextTick()
    const buttons = Array.from(rowEls(root)[0].querySelectorAll<HTMLButtonElement>(`.ai-compare__actions button`))
    expect(buttons).toHaveLength(3)
    expect(buttons.every(button => button.disabled)).toBe(true)
    harness.ai.busy.value = false
    await vue.nextTick()
    expect(buttons.every(button => !button.disabled)).toBe(true)
  })

  it(`每一行（含未改动的）都有「编辑」按钮，提示是「回到编辑区修改这一段」`, async () => {
    const root = await mountWith([makeRow(`changed`), makeRow(`same`), makeRow(`added`), makeRow(`removed`)])
    harness.ai.onlyChanged.value = false
    await vue.nextTick()
    const list = rowEls(root)
    expect(list).toHaveLength(4)
    for (const el of list) {
      const edit = el.querySelector(`[data-ai-compare-edit]`)
      expect(clean(edit?.textContent)).toBe(`编辑`)
      expect(edit?.getAttribute(`title`)).toBe(`回到编辑区修改这一段`)
    }
  })

  it(`点「编辑」：先 setCompareOpen(false)，等一帧再 focusRow；不触发预览滚动`, async () => {
    const row = makeRow(`changed`)
    const root = await mountWith([row])
    // 不用 click()：它会多等一帧。这里要看到「先收起、还没定位」的中间状态
    rowEls(root)[0].querySelector(`[data-ai-compare-edit]`)?.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    expect(harness.calls).toEqual([[`setCompareOpen`, false]])
    await vue.nextTick()
    expect(harness.calls).toEqual([[`setCompareOpen`, false], [`focusRow`, row.id]])
    expect(rowEls(root)[0].classList.contains(`is-selected`)).toBe(true)
  })

  it(`busy 时「编辑」也禁用`, async () => {
    const root = await mountWith([makeRow(`changed`)])
    harness.ai.busy.value = true
    await vue.nextTick()
    const edit = rowEls(root)[0].querySelector<HTMLButtonElement>(`[data-ai-compare-edit]`)
    expect(edit?.disabled).toBe(true)
  })

  it(`桌面点行：选中并调用 scrollPreviewToRow，不调用 focusRow；Enter 同样`, async () => {
    const first = makeRow(`changed`)
    const second = makeRow(`same`)
    const root = await mountWith([first, second])
    harness.ai.onlyChanged.value = false
    await vue.nextTick()
    const [firstEl, secondEl] = rowEls(root)
    expect(firstEl.getAttribute(`tabindex`)).toBe(`0`)
    await click(firstEl.querySelector(`.ai-compare__text`))
    expect(harness.calls).toEqual([[`scrollPreviewToRow`, first.id]])
    expect(firstEl.classList.contains(`is-selected`)).toBe(true)

    harness.calls.length = 0
    secondEl.dispatchEvent(new KeyboardEvent(`keydown`, { key: `Enter`, bubbles: true }))
    await vue.nextTick()
    expect(harness.calls).toEqual([[`scrollPreviewToRow`, second.id]])
    expect(secondEl.classList.contains(`is-selected`)).toBe(true)
    expect(firstEl.classList.contains(`is-selected`)).toBe(false)
  })

  it(`手机上点行：只选中（行内按钮随之出现），不再直接回编辑区；要改再点「编辑」`, async () => {
    const row = makeRow(`changed`)
    const root = await mountWith([row])
    harness.ui.isMobile = true
    const el = rowEls(root)[0]
    await click(el)
    expect(harness.calls).toEqual([])
    expect(el.classList.contains(`is-selected`)).toBe(true)
    // 手机上没有预览同屏，也不滚预览、不切视图
    await click(el.querySelector(`.ai-compare__text`))
    expect(harness.calls).toEqual([])

    // 选中之后点「编辑」才回编辑区
    el.querySelector(`[data-ai-compare-edit]`)?.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    expect(harness.calls).toEqual([[`setCompareOpen`, false]])
    await vue.nextTick()
    expect(harness.calls).toEqual([[`setCompareOpen`, false], [`focusRow`, row.id]])
  })

  it(`手机上选中另一行：选中态移到新的一行`, async () => {
    const root = await mountWith([makeRow(`changed`), makeRow(`added`)])
    harness.ui.isMobile = true
    const [first, second] = rowEls(root)
    await click(first)
    await click(second)
    expect(first.classList.contains(`is-selected`)).toBe(false)
    expect(second.classList.contains(`is-selected`)).toBe(true)
  })

  it(`选中的行存在 ai.selectedRowId 里（头部的上一处 / 下一处也改它）；点行会写进去`, async () => {
    const [first, second] = [makeRow(`changed`), makeRow(`added`)]
    const root = await mountWith([first, second])
    harness.ai.selectedRowId.value = second.id
    await vue.nextTick()
    expect(rowEls(root).map(el => el.classList.contains(`is-selected`))).toEqual([false, true])
    await click(rowEls(root)[0].querySelector(`.ai-compare__text`))
    expect(harness.ai.selectedRowId.value).toBe(first.id)
    expect(rowEls(root).map(el => el.classList.contains(`is-selected`))).toEqual([true, false])
  })

  it(`头部请求滚动（scrollRowId）：把那一行滚进视口，请求随即清空，同一行再请求也能再滚`, async () => {
    const rows = [makeRow(`changed`), makeRow(`changed`)]
    const root = await mountWith(rows)
    harness.ai.scrollRowId.value = rows[1].id
    await vue.nextTick()
    await vue.nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(rowEls(root)[1])
    expect(harness.ai.scrollRowId.value).toBeNull()
    harness.ai.scrollRowId.value = rows[1].id
    await vue.nextTick()
    await vue.nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it(`头部请求滚到被「未改动」摘要折起来的行：先展开那一批再滚`, async () => {
    const rows = [makeRow(`same`), makeRow(`changed`)]
    const root = await mountWith(rows)
    expect(rowEls(root)).toHaveLength(1)
    harness.ai.scrollRowId.value = rows[0].id
    await vue.nextTick()
    await vue.nextTick()
    await vue.nextTick()
    expect(rowEls(root)).toHaveLength(2)
    expect(scrollIntoView.mock.contexts[0]).toBe(rowEls(root)[0])
  })

  it(`展开「未改动」摘要后，露出来的行带着所属批次的标记，其余行没有`, async () => {
    const root = await mountWith([makeRow(`same`), makeRow(`changed`), makeRow(`same`)])
    await click(root.querySelectorAll(`[data-ai-compare-fold]`)[0])
    const [opened, changed] = rowEls(root)
    expect(opened.dataset.foldKey).toBeTruthy()
    expect(changed.dataset.foldKey).toBeUndefined()
  })

  it(`行内按钮和行都在，按钮容器是「悬停 / 聚焦 / 选中」才淡入的那一层（样式见 ai-compare.css）`, async () => {
    const root = await mountWith([makeRow(`changed`)])
    const actions = rowEls(root)[0].querySelector(`.ai-compare__actions`)
    expect(actions?.querySelectorAll(`button`)).toHaveLength(3)
  })

  it(`编辑器里点了高亮（activeRowId 变化）：滚到该行并短暂突出`, async () => {
    vi.useFakeTimers({ toFake: [`setTimeout`, `clearTimeout`] })
    const rows = [makeRow(`changed`), makeRow(`changed`)]
    const root = await mountWith(rows)
    harness.ai.activeRowId.value = rows[1].id
    await vue.nextTick()
    await vue.nextTick()
    const target = rowEls(root)[1]
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(target)
    expect(target.classList.contains(`is-flash`)).toBe(true)
    expect(target.classList.contains(`is-selected`)).toBe(true)
    // 消费后清空，同一处再点一次也能再触发
    expect(harness.ai.activeRowId.value).toBeNull()

    vi.advanceTimersByTime(1250)
    await vue.nextTick()
    expect(target.classList.contains(`is-flash`)).toBe(false)
    expect(target.classList.contains(`is-selected`)).toBe(true)

    harness.ai.activeRowId.value = rows[1].id
    await vue.nextTick()
    await vue.nextTick()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })
})

describe(`aI 对照栏的样式约定`, () => {
  const css = readFileSync(resolve(process.cwd(), `apps/web/src/components/ai/ai-compare.css`), `utf8`)

  it(`行没有边框和底色块，只有分隔线；文章正文用无衬线 15px / 1.8`, () => {
    const row = /\.ai-compare__row\s*\{([^}]*)\}/.exec(css)?.[1] ?? ``
    expect(row).toMatch(/border-bottom:\s*1px solid/)
    expect(row).not.toMatch(/border-radius/)
    expect(row).not.toMatch(/(^|[^-])border:/)
    const cell = /\.ai-compare__cell\s*\{([^}]*)\}/.exec(css)?.[1] ?? ``
    expect(cell).toMatch(/font-family:\s*var\(--mobi-font-sans\)/)
    expect(cell).toMatch(/font-size:\s*var\(--mobi-fs-md\)/)
    expect(cell).toMatch(/line-height:\s*1\.8/)
  })

  it(`行内按钮默认透明，悬停 / 聚焦到行内 / 选中时才出现`, () => {
    expect(/\.ai-compare__actions\s*\{[^}]*opacity:\s*0;/.test(css)).toBe(true)
    expect(css).toMatch(/\.ai-compare__row:focus-within \.ai-compare__actions/)
    expect(css).toMatch(/\.ai-compare__row\.is-selected \.ai-compare__actions/)
    expect(css).toMatch(/@media \(hover: hover\)[\s\S]*\.ai-compare__row:hover \.ai-compare__actions/)
  })

  it(`左侧色条：改写暖黄、新增 ok、删除 danger`, () => {
    expect(css).toMatch(/\.ai-compare__row::before\s*\{[^}]*background:\s*var\(--mobi-mark-bar\)/)
    expect(css).toMatch(/\[data-kind='added'\]::before\s*\{[^}]*var\(--mobi-ok\)/)
    expect(css).toMatch(/\[data-kind='removed'\]::before\s*\{[^}]*var\(--mobi-danger\)/)
  })

  it(`「已保留」用 seal 缓动弹入，色条闪烁用强调时长`, () => {
    expect(css).toMatch(/\.ai-compare__kept\s*\{[^}]*animation:[^;]*var\(--mobi-ease-seal\)/)
    expect(css).toMatch(/\.is-flash::before\s*\{[^}]*animation:[^;]*var\(--mobi-dur-emphasis\)/)
  })
})
