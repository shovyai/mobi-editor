import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// 仓库没装 @vue/test-utils：和 ai-review-header.test.ts 一样，用 vite 的 SSR 模块加载真实挂载组件，
// 只把转存状态 store 换成可控的假实现
interface Harness {
  summary: { pending: number, failed: number, done: number }
  failedUrls: { value: string[] }
}

const harness = {} as unknown as Harness
type VueRuntime = typeof import('vue')

describe(`图片转存汇总条`, () => {
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  let server: { close: () => Promise<void> } | undefined
  let vue: VueRuntime
  let component: object
  let app: { unmount: () => void } | undefined
  let container: HTMLDivElement | undefined

  beforeAll(async () => {
    Object.assign(globalThis, { __TRANSFER_SUMMARY_HARNESS__: harness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: resolve(tmpdir(), `mobi-transfer-summary-vitest`),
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
          name: `mock-transfer-store`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            if (id === `@/stores/imageTransfer` || id.endsWith(`/stores/imageTransfer`) || id.endsWith(`/stores/imageTransfer.ts`))
              return `\0virtual:mock-image-transfer`
            return null
          },
          load(id) {
            if (id === `\0virtual:mock-image-transfer`) {
              return `
                import { reactive, ref } from 'vue'
                const h = globalThis.__TRANSFER_SUMMARY_HARNESS__
                h.summary = reactive({ pending: 0, failed: 0, done: 0 })
                h.failedUrls = ref([])
                export function useImageTransferStore() {
                  return { summary: h.summary, get failedUrls() { return h.failedUrls.value } }
                }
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

    const loaded = await server.ssrLoadModule(`/src/components/editor/ImageTransferSummary.vue`) as { default: object }
    vue = await server.ssrLoadModule(`vue`) as VueRuntime
    component = loaded.default
  }, 60_000)

  beforeEach(() => {
    Object.assign(harness.summary, { pending: 0, failed: 0, done: 0 })
    harness.failedUrls.value = [`https://a.com/1.png`, `https://a.com/2.png`]
  })

  afterEach(() => {
    app?.unmount()
    container?.remove()
    app = undefined
    container = undefined
  })

  afterAll(async () => {
    await server?.close()
    delete (globalThis as { __TRANSFER_SUMMARY_HARNESS__?: Harness }).__TRANSFER_SUMMARY_HARNESS__
  })

  function mountSummary(onJump?: (url: string) => void) {
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = vue.createApp({ render: () => vue.h(component, { onJump }) })
    app.mount(container)
    return container
  }

  const clean = (text: string | null | undefined) => (text ?? ``).replace(/\s+/g, ` `).trim()

  it(`全部存好时不显示任何内容`, () => {
    const root = mountSummary()
    expect(clean(root.textContent)).toBe(``)
    expect(root.querySelector(`button`)).toBeNull()
  })

  it(`有没存好的图时显示数量，点击发出 jump 事件带第一张的地址`, async () => {
    harness.summary.failed = 2
    const jumps: string[] = []
    const root = mountSummary(url => jumps.push(url))
    expect(clean(root.textContent)).toContain(`2 张图没存好`)
    root.querySelector(`button`)!.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await vue.nextTick()
    expect(jumps).toEqual([`https://a.com/1.png`])
  })

  it(`只有转存中时显示进度文字，不可点`, () => {
    harness.summary.pending = 3
    const root = mountSummary()
    expect(clean(root.textContent)).toContain(`正在存 3 张图`)
    expect(root.querySelector(`button`)).toBeNull()
  })

  it(`既有没存好的、又有转存中的，先说没存好的`, () => {
    harness.summary.failed = 1
    harness.summary.pending = 2
    const root = mountSummary()
    expect(clean(root.textContent)).toContain(`1 张图没存好`)
    expect(clean(root.textContent)).not.toContain(`正在存`)
  })

  it(`数量随队列变化实时更新，全部存好后消失`, async () => {
    harness.summary.pending = 2
    const root = mountSummary()
    expect(clean(root.textContent)).toContain(`正在存 2 张图`)
    harness.summary.pending = 0
    harness.summary.failed = 1
    await vue.nextTick()
    expect(clean(root.textContent)).toContain(`1 张图没存好`)
    harness.summary.failed = 0
    await vue.nextTick()
    expect(clean(root.textContent)).toBe(``)
  })

  it(`没存好的提示放在一直存在的状态区里，读屏软件才能播报它的出现；转存中的进度不播报`, async () => {
    const root = mountSummary()
    const live = root.querySelector(`[role="status"]`)
    expect(live).not.toBeNull()
    harness.summary.failed = 1
    await vue.nextTick()
    // 同一个节点里出现内容，而不是整个节点新插入
    expect(root.querySelector(`[role="status"]`)).toBe(live)
    expect(clean(live!.textContent)).toContain(`1 张图没存好`)

    harness.summary.failed = 0
    harness.summary.pending = 4
    await vue.nextTick()
    expect(clean(live!.textContent)).toBe(``)
    expect(clean(root.textContent)).toContain(`正在存 4 张图`)
  })
})
