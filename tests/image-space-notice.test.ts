import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

// 仓库没装 @vue/test-utils：和 image-transfer-summary.test.ts 一样，用 vite 的 SSR 模块加载真实挂载组件，
// 只把 image-space 服务换成只带说明条开关的替身
interface Harness {
  visible: { value: boolean }
  dismissed: number
}

const harness = {} as unknown as Harness
type VueRuntime = typeof import('vue')

describe(`图片空间说明条`, () => {
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  let server: { close: () => Promise<void> } | undefined
  let vue: VueRuntime
  let component: object
  let app: { unmount: () => void } | undefined
  let container: HTMLDivElement | undefined

  beforeAll(async () => {
    Object.assign(globalThis, { __SPACE_NOTICE_HARNESS__: harness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: resolve(tmpdir(), `mobi-space-notice-vitest`),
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
          name: `mock-image-space`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            if (id === `@/services/api/image-space` || id.endsWith(`/services/api/image-space`) || id.endsWith(`/services/api/image-space.ts`))
              return `\0virtual:mock-image-space`
            return null
          },
          load(id) {
            if (id === `\0virtual:mock-image-space`) {
              return `
                import { ref } from 'vue'
                const h = globalThis.__SPACE_NOTICE_HARNESS__
                h.visible = ref(false)
                h.dismissed = 0
                export const spaceNoticeVisible = h.visible
                export function dismissSpaceNotice() { h.dismissed += 1; h.visible.value = false }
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

    const loaded = await server.ssrLoadModule(`/src/components/assets/ImageSpaceNotice.vue`) as { default: object }
    vue = await server.ssrLoadModule(`vue`) as VueRuntime
    component = loaded.default
  }, 60_000)

  afterEach(() => {
    harness.visible.value = false
    harness.dismissed = 0
    app?.unmount()
    container?.remove()
    app = undefined
    container = undefined
  })

  afterAll(async () => {
    await server?.close()
    delete (globalThis as { __SPACE_NOTICE_HARNESS__?: Harness }).__SPACE_NOTICE_HARNESS__
  })

  function mountNotice() {
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = vue.createApp({ render: () => vue.h(component) })
    app.mount(container)
    return container
  }

  const clean = (text: string | null | undefined) => (text ?? ``).replace(/\s+/g, ` `).trim()

  it(`没触发时不显示任何内容`, () => {
    const root = mountNotice()
    expect(clean(root.textContent)).toBe(``)
    expect(root.querySelector(`button`)).toBeNull()
  })

  it(`触发后用可见文字说明图片存到哪里、地址公开，并给一个原生按钮`, async () => {
    const root = mountNotice()
    harness.visible.value = true
    await vue.nextTick()
    const note = root.querySelector(`[role="note"]`)
    expect(note).not.toBeNull()
    expect(clean(note!.textContent)).toContain(`图片会存到墨笔图片空间`)
    expect(clean(note!.textContent)).toContain(`地址公开但随机`)
    const button = root.querySelector(`button`)
    expect(button?.getAttribute(`type`)).toBe(`button`)
    expect(clean(button?.textContent)).toBe(`知道了`)
  })

  it(`点「知道了」后收起，且不阻塞：没有遮罩层或对话框`, async () => {
    harness.visible.value = true
    const root = mountNotice()
    expect(root.querySelector(`[role="dialog"], [role="alertdialog"], [aria-modal="true"]`)).toBeNull()
    root.querySelector(`button`)!.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await vue.nextTick()
    // 点「知道了」走 dismissSpaceNotice（它负责写同意记录），而不是只改开关
    expect(harness.dismissed).toBe(1)
    expect(harness.visible.value).toBe(false)
    expect(clean(root.textContent)).toBe(``)
  })
})
