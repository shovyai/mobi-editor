import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, renderMarkdown } from '@mobi/core'
import { applyTheme } from '@mobi/core/theme/themeApplicator'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { themeOptionsMap } from '@mobi/shared/configs'
import { afterEach, describe, expect, it } from 'vitest'

const REDONE_THEMES = [`ink`, `porcelain`, `brief`] as const

function cssOf(id: string) {
  return readFileSync(resolve(process.cwd(), `packages/shared/src/configs/theme-css/${id}.css`), `utf8`)
}

/** 读主题里声明的变量，支持 var(--x) 的一层引用 */
function readVar(css: string, name: string): string | undefined {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1].trim()
  const ref = value && /^var\((--[\w-]+)\)$/.exec(value)?.[1]
  return ref ? readVar(css, ref) : value
}

function luminance(hex: string) {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map(c => c + c).join(``)}` : hex
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(full.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe(`重做的主题守住项目的质量线（与 scripts/verify-theme-contrast.mjs 的判定线一致）`, () => {
  it.each(REDONE_THEMES)(`%s：字号阶梯落在语料区间内，相邻两级至少差 0.08`, (id) => {
    const css = cssOf(id)
    const scale = (name: string, fallback: number) => Number(readVar(css, name) ?? fallback)
    const h1 = scale(`--sk-h1-scale`, 1.62)
    const h2 = scale(`--sk-h2-scale`, 1.38)
    const h3 = scale(`--sk-h3-scale`, 1.25)

    expect(h1).toBeGreaterThanOrEqual(1.5)
    expect(h1).toBeLessThanOrEqual(1.75)
    expect(h2).toBeGreaterThanOrEqual(1.3)
    expect(h2).toBeLessThanOrEqual(1.45)
    expect(h3).toBeGreaterThanOrEqual(1.2)
    expect(h3).toBeLessThanOrEqual(1.3)
    expect(h1 - h2).toBeGreaterThanOrEqual(0.08)
    expect(h2 - h3).toBeGreaterThanOrEqual(0.08)
  })

  it.each(REDONE_THEMES)(`%s：正文、标题、弱化字在纸面上都 ≥ 4.5:1`, (id) => {
    const css = cssOf(id)
    const paper = readVar(css, `--theme-paper`)!
    for (const token of [`--theme-ink`, `--theme-body`, `--theme-dim`]) {
      const color = readVar(css, token)!
      expect(color, `${id} 缺 ${token}`).toMatch(/^#[0-9a-f]{3,6}$/i)
      expect(contrast(color, paper), `${id} ${token} ${color} 在 ${paper} 上`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(REDONE_THEMES)(`%s：不用公众号粘贴会丢的写法`, (id) => {
    const css = cssOf(id)

    expect(css).not.toContain(`background-clip: text`)
    expect(css).not.toContain(`-webkit-background-clip`)
    expect(css).not.toContain(`data:image/svg`)
    expect(css).not.toMatch(/repeating-(?:linear|radial)-gradient/)
    expect(css).not.toMatch(/position:\s*(?:absolute|fixed)/)
  })

  it.each(REDONE_THEMES)(`%s：覆盖了粗体、列表标记、表格、提示块这些基础元素的外观`, (id) => {
    const css = cssOf(id)

    expect(css).toMatch(/--sk-marker-color:/)
    expect(css).toMatch(/--sk-table-head/)
    expect(css).toMatch(/--md-alert-paper:|--theme-panel:/)
    expect(css).toMatch(/blockquote\s*\{/)
    expect(css).toMatch(/\ba\s*\{|--sk-link-color:/)
  })
})

describe(`标题规则前不放注释`, () => {
  // 骨架层文档：作用域包装器会把注释算进选择器文本，注释后面紧跟的 h1/h2/h3 会拿不到 `#output section h1` 那一档特异性，被骨架层盖掉
  it.each(REDONE_THEMES)(`%s`, (id) => {
    const css = cssOf(id)
    const afterFirstRule = css.slice(css.indexOf(`{`))

    expect(afterFirstRule).not.toMatch(/\*\/\s*(?:h[1-6]|hr|blockquote|table)\b/)
  })
})

describe(`重做的主题能渲染并注入`, () => {
  afterEach(() => {
    getThemeInjector().remove()
    document.body.innerHTML = ``
  })

  it.each(REDONE_THEMES)(`%s：渲染含标题、列表、引用、代码、表格的稿子不报错`, async (id) => {
    await applyTheme({ themeName: id, variables: { primaryColor: themeOptionsMap[id].defaultPrimaryColor, fontFamily: `serif`, fontSize: `16px` } })
    const { html } = renderMarkdown(`# 标题\n\n## 小节\n\n- 一\n- 二\n\n> 引用\n\n\`\`\`js\nconst a = 1\n\`\`\`\n\n| a | b |\n| - | - |\n| 1 | 2 |\n`, initRenderer())

    expect(html).toContain(`<h1`)
    expect(html).toContain(`<table`)
    expect(html).toContain(`<blockquote`)
  })
})

describe(`重做的水墨和青花瓷`, () => {
  it(`水墨留白：标题下落一点洇开的墨，分隔线收成一点墨，行尾一枚朱印，而不只是灰字加短线`, () => {
    const css = cssOf(`ink`)

    expect(css).toMatch(/h1::after\s*\{[^}]*border-radius:\s*50%[^}]*box-shadow:/)
    expect(css).toMatch(/hr\s*\{[^}]*border-radius:\s*50%[^}]*box-shadow:/)
    expect(css).toContain(`印`)
    expect(css).toMatch(/h2::after\s*\{/)
    expect(css).not.toMatch(/gradient\s*\(/)
  })

  it(`青花瓷韵：用瓷器口沿的双线（double）做边框，母题不再只是蓝色，也不再用公众号不认的 color-mix`, () => {
    const css = cssOf(`porcelain`)

    expect(css).toMatch(/border[^;]*double/)
    expect(css).toMatch(/hr\s*\{[^}]*double|hr::before/)
    expect(css).not.toContain(`color-mix(`)
  })
})
