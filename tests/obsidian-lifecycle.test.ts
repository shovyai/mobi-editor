// @vitest-environment node
import type { ViewStateResult, WorkspaceLeaf } from 'obsidian'
import type MobiPluginType from '../apps/obsidian/src/main'
import type { createStaticServer as staticServerType } from '../apps/obsidian/src/static-server'
import type { MobiView as MobiViewType } from '../apps/obsidian/src/view'
import { createRequire } from 'node:module'
import { runInThisContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const requireFromPlugin = createRequire(`${process.cwd()}/apps/obsidian/package.json`)
// Obsidian provides its runtime module inside the desktop app. Bundle the plugin
// with that import left external so this test can supply the host classes.
const { build } = requireFromPlugin(`esbuild`) as typeof import('../apps/obsidian/node_modules/esbuild')
const createStaticServer = vi.fn<typeof staticServerType>()
const bundle = await build({
  stdin: {
    contents: `export { default as MobiPlugin } from './apps/obsidian/src/main'; export { MobiView } from './apps/obsidian/src/view';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: `node`,
  external: [`obsidian`],
  write: false,
  plugins: [{
    name: `stub-static-listener`,
    setup(build) {
      build.onResolve({ filter: /^\.\/static-server$/ }, () => ({ path: `test-static-server`, external: true }))
    },
  }],
})
const runtime = { exports: {} }
runInThisContext(`(function(module, exports, require) { ${bundle.outputFiles[0].text}\n})`)(
  runtime,
  runtime.exports,
  (id: string) => {
    if (id === `test-static-server`)
      return { createStaticServer }
    if (id === `obsidian`) {
      return {
        ItemView: class {
          constructor(readonly leaf: WorkspaceLeaf) {}
          async setState() {}
        },
        Plugin: class {},
        PluginSettingTab: class {},
        Platform: { isDesktop: true },
        TFile: class {},
        Notice: class {},
      }
    }
    return requireFromPlugin(id)
  },
)
const { MobiPlugin, MobiView } = runtime.exports as {
  MobiPlugin: typeof MobiPluginType
  MobiView: typeof MobiViewType
}

function plugin() {
  return Object.assign(Object.create(MobiPlugin.prototype) as MobiPluginType, {
    manifest: { version: `test` },
    settings: { source: `offline`, offlinePort: 49152, allowTelemetry: false },
  })
}

it.each([`bad URL`, `https://example.test/`])(`离线模式忽略开发地址 %s`, async (devUrl) => {
  const instance = plugin()
  instance.settings.devUrl = devUrl
  vi.spyOn(instance, `ensureOfflineServer`).mockResolvedValue({ port: 49152, close: async () => {} })
  await expect(instance.resolveSourceAsync()).resolves.toMatchObject({ kind: `offline`, origin: `http://127.0.0.1:49152` })
})

it(`卸载后关闭仍在启动的回环服务`, async () => {
  const instance = plugin()
  vi.spyOn(instance, `loadOfflinePack`).mockResolvedValue({ files: new Map(), info: { appVersion: `test` }, downloaded: false })
  const close = vi.fn(async () => {})
  let finish!: () => void
  vi.mocked(createStaticServer).mockImplementationOnce(() => new Promise((resolve) => {
    finish = () => resolve({ port: 49152, close })
  }))
  const starting = instance.ensureOfflineServer()
  await vi.waitFor(() => expect(finish).toBeTypeOf(`function`))
  instance.onunload()
  finish()
  await starting.catch(() => {})
  expect(close).toHaveBeenCalledOnce()
})

it(`卸载期间保存端口失败时也关闭回环服务`, async () => {
  const instance = plugin()
  instance.settings.offlinePort = 0
  vi.spyOn(instance, `loadOfflinePack`).mockResolvedValue({ files: new Map(), info: {}, downloaded: false })
  const close = vi.fn(async () => {})
  vi.mocked(createStaticServer).mockResolvedValueOnce({ port: 49152, close })
  let rejectSave: (error: Error) => void = () => {}
  const saveData = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectSave = reject }))
  Object.assign(instance, { saveData })
  const starting = instance.ensureOfflineServer()
  const rejected = expect(starting).rejects.toThrow(`save failed`)
  await vi.waitFor(() => expect(saveData).toHaveBeenCalledOnce())
  instance.onunload()
  rejectSave(new Error(`save failed`))
  await rejected
  expect(close).toHaveBeenCalledOnce()
})

it(`切换笔记时先清除旧的双向同步会话`, async () => {
  const view = new MobiView({} as WorkspaceLeaf, () => Promise.reject(new Error(`unused`)), () => true)
  const internal = view as unknown as { path: string, session: unknown, oneWayReason: string, frameHost: object, rendered: boolean, appReady: boolean, sendNote: () => Promise<void> }
  const sendNote = vi.fn(async () => [internal.path, internal.session, internal.oneWayReason])
  Object.assign(internal, { path: `first.md`, session: {}, oneWayReason: `old`, frameHost: {}, rendered: true, appReady: true, sendNote })
  await view.setState({ path: `second.md` }, {} as ViewStateResult)
  expect(sendNote).toHaveBeenCalledOnce()
  await expect(sendNote.mock.results[0]?.value).resolves.toEqual([`second.md`, null, ``])
})
