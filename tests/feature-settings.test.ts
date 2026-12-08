import { afterEach, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import * as features from '@/config/retired-features'
import { apiRequest } from '@/services/api/client'
import { isUnsafeClipboardImage, resolveLostImageHint } from '@/utils/clipboard-image-status'

afterEach(() => {
  delete (window as Window & { __MOBI_CONFIG__?: unknown }).__MOBI_CONFIG__
  localStorage.clear()
  vi.unstubAllGlobals()
})

it(`reacts to overrides, persists them and resets to each edition's defaults`, async () => {
  const hostEnabled = computed(() => features.getFeatureEnabled(`uploadImgDialog`))
  const themeHidden = computed(() => features.isThemeRetired(`blueprint`))
  expect(hostEnabled.value).toBe(true)
  expect(themeHidden.value).toBe(true)
  features.setFeatureEnabled(`uploadImgDialog`, false)
  features.setFeatureEnabled(`extraThemesAndBlocks`, true)
  expect(hostEnabled.value).toBe(false)
  expect(themeHidden.value).toBe(false)
  expect(features.isBlockPresetRetired(`data-percent-poster`)).toBe(false)
  expect(JSON.parse(localStorage.getItem(`MOBI__feature_flags`)!)).toEqual({
    uploadImgDialog: false,
    extraThemesAndBlocks: true,
  })
  vi.resetModules()
  const reloaded = await import(`@/config/retired-features`)
  expect(reloaded.getFeatureEnabled(`extraThemesAndBlocks`)).toBe(true)
  reloaded.resetFeatureFlags()
  expect(reloaded.getFeatureEnabled(`uploadImgDialog`)).toBe(true)
  Object.assign(window, { __MOBI_CONFIG__: { assetLibraryEnabled: true } })
  expect(reloaded.getFeatureEnabled(`uploadImgDialog`)).toBe(false)
  reloaded.setFeatureEnabled(`uploadImgDialog`, true)
  expect(reloaded.getFeatureEnabled(`uploadImgDialog`)).toBe(true)
  reloaded.resetFeatureFlags()
  expect(localStorage.getItem(`MOBI__feature_flags`)).toBeNull()
})

it(`lets runtime configuration select same-origin API requests`, async () => {
  Object.assign(window, { __MOBI_CONFIG__: { apiOrigin: ``, mpProxyOrigin: `/mp-proxy`, wechatDraftEnabled: true } })
  const fetch = vi.fn().mockResolvedValue(new Response(`{}`))
  vi.stubGlobal(`fetch`, fetch)
  await apiRequest(`/v1/session`)
  expect(fetch).toHaveBeenCalledWith(`/v1/session`, expect.anything())
  const { DEFAULT_MP_PROXY_ORIGIN, assertReachableMpProxyOrigin } = await import(`@/services/wechat/proxyOrigin`)
  expect(DEFAULT_MP_PROXY_ORIGIN).toBe(`/mp-proxy`)
  expect(() => assertReachableMpProxyOrigin(`/mp-proxy`)).not.toThrow()
})

it.each([`localhost`, `127.2.3.4`, `[::1]`, `10.1.2.3`, `172.16.0.1`, `172.31.2.3`, `192.168.1.2`, `169.254.0.1`, `editor.local`])(
  `warns about clipboard images hosted on %s even when they belong to the library`,
  (host) => {
    const imgOrigin = `http://${host}:8787`
    const src = `${imgOrigin}/u/owner/2026/12/abcdefghijklmnopqrstuv.png`
    Object.assign(window, { __MOBI_CONFIG__: { assetLibraryEnabled: true, imgOrigin } })
    expect(isUnsafeClipboardImage(src)).toBe(true)
    expect(resolveLostImageHint({ outputMatchesCurrentPost: true, count: 1, html: `<img src="${src}">` })).toContain(`推送到草稿箱`)
  },
)

it.each([false, true])(`mounts the switches and applies toggle, reset and close (mobile: %s)`, async (mobile) => {
  const { readFileSync } = await import(`node:fs`)
  const { createRequire } = await import(`node:module`)
  const { resolve } = await import(`node:path`)
  const { compileFunction } = await import(`node:vm`)
  const vue = await import(`vue`)
  const { MobiIcon } = await import(`@/components/ui/icon/MobiIcon`)
  const requireFromWeb = createRequire(resolve(`apps/web/package.json`))
  const compiler = requireFromWeb(`vue/compiler-sfc`) as typeof import('vue/compiler-sfc')
  const typescript = await import(`typescript`)
  const filename = resolve(`apps/web/src/components/settings/FeatureSettingsDialog.vue`)
  const { descriptor } = compiler.parse(readFileSync(filename, `utf8`), { filename })
  const script = compiler.compileScript(descriptor, { id: `feature-settings`, inlineTemplate: true })
  const { outputText } = typescript.transpileModule(script.content, {
    compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022 },
  })
  const shell = (className: string) => vue.defineComponent({
    props: { open: Boolean },
    setup: (props, { slots }) => () => props.open ? vue.h(`div`, { class: className }, slots.default?.()) : null,
  })
  const dependencies: Record<string, unknown> = {
    'vue': vue,
    'lucide-vue-next': requireFromWeb(`lucide-vue-next`),
    '@/config/retired-features': features,
    '@/components/drawers/BottomSheet.vue': { default: shell(`mobile-shell`) },
    '@/components/ui/dialog': { Dialog: shell(`desktop-shell`), DialogContent: `div`, DialogTitle: `h1` },
    '@/components/ui/icon': { MobiIcon },
  }
  const exports: { default?: import('vue').Component } = {}
  const load = compileFunction(outputText, [`require`, `exports`], { filename })
  load((id: string) => dependencies[id], exports)

  features.resetFeatureFlags()
  const open = vue.ref(true)
  const host = document.createElement(`div`)
  const app = vue.createApp(() => vue.h(exports.default!, {
    mobile,
    'open': open.value,
    'onUpdate:open': (value: boolean) => { open.value = value },
  }))
  app.mount(host)
  try {
    expect(host.querySelector(mobile ? `.mobile-shell` : `.desktop-shell`)).not.toBeNull()
    const buttons = [...host.querySelectorAll<HTMLButtonElement>(`[role="switch"]`)]
    expect(buttons).toHaveLength(10)
    expect(buttons[0].textContent).toContain(`AI 改写`)
    expect(buttons[0].getAttribute(`aria-checked`)).toBe(`false`)
    buttons[0].click()
    await vue.nextTick()
    expect(buttons[0].getAttribute(`aria-checked`)).toBe(`true`)
    const [reset, done] = host.querySelectorAll<HTMLButtonElement>(`footer button`)
    reset.click()
    await vue.nextTick()
    expect(buttons[0].getAttribute(`aria-checked`)).toBe(`false`)
    done.click()
    await vue.nextTick()
    expect(open.value).toBe(false)
    expect(host.querySelector(`[role="switch"]`)).toBeNull()
  }
  finally {
    app.unmount()
  }
})
