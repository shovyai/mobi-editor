import type { Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, loadEnv } from 'vite'

import { hljsLocalPlugin } from './plugins/vite-plugin-hljs-local'
import { mathjaxLocalPlugin } from './plugins/vite-plugin-mathjax-local'
import { themeCountPlugin } from './plugins/vite-plugin-theme-count'

const PKG_NAME_SPECIAL_CHARS = /[^\w-]/g
const LOCAL_BASE = `/mobi/`
const DEFAULT_REPO_NAME = `mobi-editor`

// codemirror 生态的小依赖，和 codemirror/@lezer 本身一起打进同一个 chunk，
// 不然 crelt / style-mod / w3c-keyname / @marijn/find-cluster-break 各自成一个几 KB 的文件。
const CODEMIRROR_FAMILY_MARKERS = [`codemirror`, `@lezer`, `crelt`, `style-mod`, `w3c-keyname`, `@marijn`]

function isCodemirrorFamily(id: string) {
  return CODEMIRROR_FAMILY_MARKERS.some(marker => id.includes(marker))
}

// 从模块 id 推出包名，pnpm 的 `/.pnpm/` 实际路径和普通 `/node_modules/<pkg>/` 路径都要能解析。
function derivePkgName(id: string) {
  if (id.includes(`/.pnpm/`)) {
    if (
      id.includes(`/@vue/`)
      || id.includes(`/@vue+`)
      || id.includes(`/node_modules/vue/`)
      || id.includes(`/node_modules/pinia/`)
    ) {
      return `vue`
    }
    if (id.includes(`/@vueuse+`) || id.includes(`/@vueuse/`))
      return `vueuse`

    const nmIndex = id.lastIndexOf(`/node_modules/`)
    if (nmIndex !== -1) {
      const afterNm = id.slice(nmIndex + `/node_modules/`.length)
      const parts = afterNm.split(`/`)
      const pkgName = afterNm.startsWith(`@`)
        ? `${parts[0].slice(1)}_${parts[1]}`
        : parts[0]
      return pkgName.replace(PKG_NAME_SPECIAL_CHARS, `_`)
    }
    return `unknown`
  }

  const pkg = id
    .split(`node_modules/`)[1]
    ?.split(`/`)[0]
    .replace(`@`, `npm_`)
  return pkg ?? `unknown`
}

// 启动就需要的小框架库：所有入口早晚都要加载，合成一个 vendor chunk 不会给首屏多加字节，
// 只会少几十个请求。懒加载的重库（mermaid / antv_infographic / aws-sdk / crypto-js /
// qiniu-js / jszip / lodash / prettier / katex / highlight 等）不在这张表里，继续各自成块。
const STARTUP_VENDOR_PKGS = new Set([
  `vue`,
  `vueuse`,
  `axios`,
  `buffer-from`,
  `clsx`,
  `class-variance-authority`,
  `es-toolkit`,
  `fflate`,
  `js-yaml`,
  `front-matter`,
  `dompurify`,
  `isomorphic-dompurify`,
  `lucide-vue-next`,
  `marked`,
  `floating-ui_utils`,
  `floating-ui_core`,
  `floating-ui_dom`,
  `vue-demi`,
  `floating-ui_vue`,
  `internationalized_number`,
  `aria-hidden`,
  `defu`,
  `ohash`,
  `reka-ui`,
  `tailwind-merge`,
  `uuid`,
  `vue-sonner`,
])

function redirectBareBase(basePath: string): Plugin {
  const withSlash = normalizeBase(basePath)
  const withoutSlash = withSlash.replace(/\/+$/, ``)
  const redirect = (req: { url?: string }, res: { statusCode: number, setHeader: (name: string, value: string) => void, end: () => void }, next: () => void) => {
    const pathname = req.url?.split(`?`)[0] ?? ``
    if (withoutSlash && pathname === withoutSlash) {
      const query = req.url?.includes(`?`) ? req.url.slice(req.url.indexOf(`?`)) : ``
      res.statusCode = 302
      res.setHeader(`Location`, `${withSlash}${query}`)
      res.end()
      return
    }
    next()
  }
  return {
    name: `redirect-bare-base`,
    configureServer(server) {
      server.middlewares.use(redirect)
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirect)
    },
  }
}

const rootPackage = JSON.parse(
  readFileSync(path.resolve(__dirname, `../../package.json`), `utf-8`),
) as { version?: string }

function normalizeBase(value: string) {
  let next = value.trim()

  if (next === `./` || next === `.`)
    return `./`

  if (!next)
    return `/`

  if (!next.startsWith(`/`))
    next = `/${next}`

  if (!next.endsWith(`/`))
    next = `${next}/`

  return next
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), ``)
  // 本地开发默认开着图片空间，
  // 不然「我的图片」看不到，设置里还会多出旧的图床配置。
  // 想关的话在 .env.local 里写 =false；API 默认连 http://127.0.0.1:8787（`pnpm --filter @mobi/api dev`，来源白名单要含本页地址）。
  // 公众号草稿推送暂时下架，开发时也默认关闭，要联调就在 .env.local 里打开草稿开关（见 .env.example）。
  if (command === `serve`) {
    for (const key of [`VITE_ASSET_LIBRARY_ENABLED`]) {
      if (env[key] === undefined && process.env[key] === undefined)
        process.env[key] = `true`
    }
    // 不写的话前端会把 /v1 请求发给 Vite 自己，图片空间和推送都会失败
    for (const key of [`VITE_API_ORIGIN`, `VITE_IMG_ORIGIN`]) {
      if (env[key] === undefined && process.env[key] === undefined)
        process.env[key] = `http://127.0.0.1:8787`
    }
  }
  const repoName = process.env.GITHUB_REPOSITORY?.split(`/`)[1] || DEFAULT_REPO_NAME
  const base = command === `serve`
    ? LOCAL_BASE
    : normalizeBase(process.env.VITE_APP_BASE_PATH || env.VITE_APP_BASE_PATH || `/${repoName}`)

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(rootPackage.version ?? `0.0.0`),
      __MOBI_OFFLINE_EMBED__: JSON.stringify(process.env.MOBI_OFFLINE_EMBED === `1`),
    },
    plugins: [
      themeCountPlugin(),
      redirectBareBase(base),
      vue(),
      tailwindcss(),
      AutoImport({
        imports: [`vue`, `pinia`, `@vueuse/core`],
        dirs: [`./src/stores`, `./src/utils/toast`, `./src/composables`],
      }),
      Components({
        resolvers: [],
      }),
      mathjaxLocalPlugin(),
      hljsLocalPlugin(),
    ],
    resolve: {
      alias: [
        { find: `@`, replacement: path.resolve(__dirname, `./src`) },
        // js-yaml 3 只为不安全的 !!js/function 才 require('esprima')，front-matter 走 safeLoad 用不到；换成空桩，首屏少 ~136 KB
        { find: /^esprima$/, replacement: path.resolve(__dirname, `./src/utils/esprima-stub.ts`) },
      ],
      dedupe: [`@codemirror/state`, `@codemirror/view`],
    },
    css: { devSourcemap: true },
    build: {
      modulePreload: {
        resolveDependencies(_filename, dependencies, context) {
          // Keep dynamic-import preloads intact when an infographic is requested.
          return context.hostType === `html`
            ? dependencies.filter(dependency => !dependency.includes(`vendor_antv_infographic`))
            : dependencies
        },
      },
      rollupOptions: {
        preserveEntrySignatures: false,
        output: {
          strictExecutionOrder: true,
          chunkFileNames: `static/js/[name]-[hash].js`,
          entryFileNames: `static/js/[name]-[hash].js`,
          assetFileNames: `static/[ext]/[name]-[hash].[ext]`,
          codeSplitting: {
            // Shared helpers must not pull an unused feature into the entry graph.
            includeDependenciesRecursively: false,
            groups: [
              {
                name: `codemirror`,
                priority: 20,
                entriesAware: true,
                entriesAwareMergeThreshold: 100 * 1024,
                test: id => id.includes(`node_modules`) && isCodemirrorFamily(id),
              },
              {
                name: `vendor`,
                priority: 30,
                entriesAware: false,
                test: id => id.includes(`node_modules`) && STARTUP_VENDOR_PKGS.has(derivePkgName(id)),
              },
              // katex/prettier are never statically imported by the entry (lazy features only),
              // so collapsing each into one chunk only cuts request count when that feature
              // loads — it cannot add bytes to the first screen.
              {
                name: `katex`,
                priority: 15,
                entriesAware: false,
                test: id => id.includes(`node_modules`) && id.includes(`katex`),
              },
              {
                name: `prettier`,
                priority: 15,
                entriesAware: false,
                test: id => id.includes(`node_modules`) && id.includes(`prettier`),
              },
              // Everything else (heavy, lazy-loaded-only libs: mermaid, antv infographic,
              // aws-sdk, crypto-js, qiniu-js, jszip, lodash, …): one chunk per package,
              // still split per reachable-entry combo so a lazy feature never drags
              // another lazy feature's code along with it.
              {
                priority: 0,
                entriesAware: true,
                name(id) {
                  if (id.includes(`node_modules`)) {
                    // highlight.js 原来单独成块，保持命名不变，不并进 vendor_<pkg> 里。
                    if (id.includes(`highlight.js`))
                      return `highlight`
                    return `vendor_${derivePkgName(id)}`
                  }
                },
              },
            ],
          },
        },
      },
      chunkSizeWarningLimit: 1700,
    },
  }
})
