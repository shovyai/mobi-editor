import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface BootDeps {
  origin: string
  now: () => number
  storage: { getItem: (key: string) => string | null, setItem: (key: string, value: string) => void }
  reload: () => void
  showFailure: () => void
}

interface BootApi {
  onError: (event: { target: unknown }, deps: BootDeps) => `reload` | `failure` | `ignored`
}

const html = readFileSync(resolve(process.cwd(), `apps/web/index.html`), `utf8`)

/** 取 <head> 里第一段内联脚本：模块脚本和预加载链接在构建后排在它后面，它必须先于它们注册监听 */
function headScripts() {
  const head = html.slice(html.indexOf(`<head>`), html.indexOf(`</head>`))
  return [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1])
}

function makeDeps(overrides: Partial<BootDeps> = {}): BootDeps & { reload: ReturnType<typeof vi.fn>, showFailure: ReturnType<typeof vi.fn> } {
  const store = new Map<string, string>()
  return {
    origin: `https://editor.example.com`,
    now: () => 1_000_000,
    storage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => void store.set(key, value) },
    reload: vi.fn(),
    showFailure: vi.fn(),
    ...overrides,
  } as BootDeps & { reload: ReturnType<typeof vi.fn>, showFailure: ReturnType<typeof vi.fn> }
}

function resource(tag: `script` | `link`, url: string, attrs: Record<string, string> = {}) {
  const el = document.createElement(tag)
  if (tag === `script`) {
    el.setAttribute(`type`, `module`)
    el.setAttribute(`src`, url)
  }
  else {
    el.setAttribute(`rel`, attrs.rel ?? `modulepreload`)
    el.setAttribute(`href`, url)
  }
  return el
}

let boot: BootApi

describe(`启动失败自动恢复`, () => {
  beforeEach(() => {
    delete (window as unknown as { __mobiBoot?: BootApi }).__mobiBoot
    const script = headScripts().find(code => code.includes(`__mobiBoot`))
    expect(script, `<head> 里要有定义 __mobiBoot 的内联脚本`).toBeTruthy()
    // eslint-disable-next-line no-new-func
    new Function(script!)()
    boot = (window as unknown as { __mobiBoot: BootApi }).__mobiBoot
  })

  it(`脚本放在 <head> 里，并且早于样式块`, () => {
    const head = html.slice(html.indexOf(`<head>`), html.indexOf(`</head>`))

    expect(head.indexOf(`__mobiBoot`)).toBeGreaterThan(-1)
    expect(head.indexOf(`__mobiBoot`)).toBeLessThan(head.indexOf(`<style`))
  })

  it(`第一次有分块加载失败：记下时间，自动刷新一次`, () => {
    const deps = makeDeps()

    const result = boot.onError({ target: resource(`script`, `https://editor.example.com/static/js/vendor_toposort~index-BZ2JPSLx.js`) }, deps)

    expect(result).toBe(`reload`)
    expect(deps.reload).toHaveBeenCalledTimes(1)
    expect(deps.showFailure).not.toHaveBeenCalled()
    expect(deps.storage.getItem(`MOBI__boot_retry_at`)).toBe(`1000000`)
  })

  it(`modulepreload 的链接失败也算`, () => {
    const deps = makeDeps()

    expect(boot.onError({ target: resource(`link`, `https://editor.example.com/static/js/vendor_yup~index-CCrpKDw-.js`) }, deps)).toBe(`reload`)
  })

  it(`样式表加载失败也算`, () => {
    const deps = makeDeps()

    expect(boot.onError({ target: resource(`link`, `https://editor.example.com/static/css/index-Dgrjy0GD.css`, { rel: `stylesheet` }) }, deps)).toBe(`reload`)
  })

  it(`一分钟内又失败：不再刷新，立刻显示失败提示，不让用户干等 30 秒`, () => {
    const deps = makeDeps()
    deps.storage.setItem(`MOBI__boot_retry_at`, String(1_000_000 - 20_000))

    const result = boot.onError({ target: resource(`script`, `https://editor.example.com/static/js/index-BmtQBSin.js`) }, deps)

    expect(result).toBe(`failure`)
    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.showFailure).toHaveBeenCalledTimes(1)
  })

  it(`超过一分钟再失败：算新的一轮，可以再自动刷新一次`, () => {
    const deps = makeDeps()
    deps.storage.setItem(`MOBI__boot_retry_at`, String(1_000_000 - 61_000))

    expect(boot.onError({ target: resource(`script`, `https://editor.example.com/static/js/index-BmtQBSin.js`) }, deps)).toBe(`reload`)
  })

  it(`存储不可用（隐私模式）：不能无限刷新，直接显示失败提示`, () => {
    const deps = makeDeps({
      storage: { getItem: () => { throw new Error(`denied`) }, setItem: () => { throw new Error(`denied`) } },
    })

    expect(boot.onError({ target: resource(`script`, `https://editor.example.com/static/js/index-BmtQBSin.js`) }, deps)).toBe(`failure`)
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it(`别的域名的脚本（统计、广告）失败：不管`, () => {
    const deps = makeDeps()

    expect(boot.onError({ target: resource(`script`, `https://hm.baidu.com/hm.js`) }, deps)).toBe(`ignored`)
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it(`图片加载失败：不管`, () => {
    const deps = makeDeps()
    const img = document.createElement(`img`)
    img.setAttribute(`src`, `https://editor.example.com/static/sample.png`)

    expect(boot.onError({ target: img }, deps)).toBe(`ignored`)
  })

  it(`普通的运行时错误（target 是 window）：不管`, () => {
    const deps = makeDeps()

    expect(boot.onError({ target: window }, deps)).toBe(`ignored`)
  })

  it(`本地开发的 /mobi/ 前缀下的分块也认`, () => {
    const deps = makeDeps({ origin: `http://localhost:5173` })

    expect(boot.onError({ target: resource(`script`, `http://localhost:5173/mobi/static/js/index.js`) }, deps)).toBe(`reload`)
  })
})

describe(`启动画面的失败提示`, () => {
  it(`失败时隐藏「正在准备编辑器」，避免两段文字叠在一起`, () => {
    expect(html).toMatch(/\.app-splash\.is-failed\s+\.app-splash__status\s*\{[^}]*display:\s*none/)
  })

  it(`30 秒兜底和分块失败共用同一个显示失败的函数`, () => {
    expect(html).toContain(`showFailure`)
    expect(html).toContain(`is-failed`)
  })
})
