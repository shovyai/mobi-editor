import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (path: string) => readFileSync(resolve(root, path), `utf8`)
const tokensCss = read(`apps/web/src/assets/tokens.css`)

/** 取某个选择器块里的自定义属性（只认顶层 `:root {` / `.dark {`） */
function block(selector: string) {
  const start = tokensCss.indexOf(`\n${selector} {`)
  const end = tokensCss.indexOf(`\n}`, start)
  const vars: Record<string, string> = {}
  for (const match of tokensCss.slice(start, end).matchAll(/(--mobi-[\w-]+):\s*([^;\s][^;]*);/g))
    vars[match[1]] = match[2].trim()
  return vars
}

const lightRaw = block(`:root`)
const darkRaw = { ...lightRaw, ...block(`.dark`) }

/** 把 var(--x) 引用解析成最终取值，只处理整条值就是一个 var() 的情况 */
function resolveVar(vars: Record<string, string>, name: string): string {
  const value = vars[name]
  const ref = /^var\((--mobi-[\w-]+)\)$/.exec(value ?? ``)
  return ref ? resolveVar(vars, ref[1]) : value
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const modes = { light: lightRaw, dark: darkRaw }
const statuses = { ok: `mint`, caution: `butter`, danger: `blush`, info: `peri` } as const

describe(`状态色令牌：文字用深色字值，底用色块`, () => {
  it(`ok / caution / danger 的浅色深色字值保持原值`, () => {
    expect(lightRaw[`--mobi-ok`].toUpperCase()).toBe(`#3F6F5E`)
    expect(lightRaw[`--mobi-caution`].toUpperCase()).toBe(`#8A5F1A`)
    expect(lightRaw[`--mobi-danger`].toUpperCase()).toBe(`#BE2D31`)
  })

  for (const [mode, vars] of Object.entries(modes)) {
    for (const [status, tint] of Object.entries(statuses)) {
      it(`${mode}：--mobi-${status}-soft 指向色块 ${tint}`, () => {
        expect(vars[`--mobi-${status}-soft`], `${status}-soft`).toBe(`var(--mobi-tint-${tint})`)
      })

      for (const ground of [`${status}-soft`, `surface`, `surface-sunken`]) {
        it(`${mode}：--mobi-${status} 在 --mobi-${ground} 上 ≥ 4.5`, () => {
          const text = resolveVar(vars, `--mobi-${status}`)
          const bg = resolveVar(vars, `--mobi-${ground}`)
          expect(text, `--mobi-${status}`).toMatch(/^#[0-9a-f]{6}$/i)
          expect(bg, `--mobi-${ground}`).toMatch(/^#[0-9a-f]{6}$/i)
          expect(contrast(text, bg)).toBeGreaterThanOrEqual(4.5)
        })
      }
    }
  }
})

describe(`已复制按钮的填充色`, () => {
  for (const [mode, vars] of Object.entries(modes)) {
    it(`${mode}：--mobi-ok-fill 上的字（--mobi-text-on-primary）≥ 4.5`, () => {
      const fill = resolveVar(vars, `--mobi-ok-fill`)
      expect(fill, `--mobi-ok-fill`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrast(resolveVar(vars, `--mobi-text-on-primary`), fill)).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe(`tailwind 映射`, () => {
  const config = createRequire(import.meta.url)(resolve(root, `apps/web/tailwind.config.cjs`))
  const mobi = config.theme.extend.colors.mobi

  it(`ok / caution / danger / info 和各自的 -soft 都有`, () => {
    for (const status of Object.keys(statuses)) {
      expect(mobi[status], status).toBe(`var(--mobi-${status})`)
      expect(mobi[`${status}-soft`], `${status}-soft`).toBe(`var(--mobi-${status}-soft)`)
    }
  })
})

describe(`提示条（vue-sonner rich-colors）改用色块`, () => {
  const css = read(`apps/web/src/components/ui/sonner/sonner-overrides.css`)
  const pairs = { success: `ok`, error: `danger`, warning: `caution`, info: `info` }

  for (const [type, status] of Object.entries(pairs)) {
    it(`${type}：底用 ${status}-soft，字用 ${status}`, () => {
      expect(css).toMatch(new RegExp(`--${type}-bg:\\s*var\\(--mobi-${status}-soft\\)`))
      expect(css).toMatch(new RegExp(`--${type}-text:\\s*var\\(--mobi-${status}\\)`))
      expect(css).toMatch(new RegExp(`--${type}-border:\\s*var\\(--mobi-${status}-soft\\)`))
    })
  }
})

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

describe(`危险色文字`, () => {
  it(`界面源码里不再用 text-destructive：深色下它只有 2.5:1，文字改用 text-mobi-danger（按钮填充 bg-destructive 不受影响）`, () => {
    const bad = walk(resolve(root, `apps/web/src`))
      .filter(path => /\.(?:vue|ts|css)$/.test(path))
      .flatMap(path => readFileSync(path, `utf8`).split(`\n`).map((text, index) => ({ path, index, text })).filter(({ text }) => /(?<![\w-])text-destructive(?![\w-])/.test(text)).map(({ path, index }) => `${path.replace(root, ``)}:${index + 1}`))
    expect(bad).toEqual([])
  })
})

describe(`深色预览纸暗边`, () => {
  it(`--mobi-paper-rim：浅色是零宽透明，深色有真实的暗边`, () => {
    expect(lightRaw[`--mobi-paper-rim`]).toBe(`0 0 0 0 transparent`)
    expect(block(`.dark`)[`--mobi-paper-rim`]).toMatch(/rgba\(0, 0, 0, /)
  })

  it(`预览纸（正文预览、普通 / 手机 / 电脑三种设备框）都引用它`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    const frame = read(`apps/web/src/components/layout/DeviceFrame.vue`)
    expect(editor).toMatch(/\.dark \.preview-panel:not\(\[data-night\]\) :deep\(#output-wrapper > \.preview\) \{[^}]*--mobi-paper-rim/)
    expect(frame.match(/--mobi-paper-rim/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
  })

  it(`纸本身保持白色：深色下 --mobi-paper 不变`, () => {
    expect(darkRaw[`--mobi-paper`].toUpperCase()).toBe(`#FFFEFC`)
  })
})
