import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, renderMarkdown } from '@mobi/core'
import { applyTheme } from '@mobi/core/theme/themeApplicator'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { themeCategoryOptions, themeMap, themeOptionsMap } from '@mobi/shared/configs'
import { afterEach, describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), `packages/shared/src/configs/theme-css/brief.css`), `utf8`)

function ruleBody(selector: string) {
  const escaped = selector.replace(/[+.*?^${}()|[\]\\]/g, `\\$&`)
  return new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ``
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe(`对照简报：登记`, () => {
  it(`出现在主题库的「专业」分类里，主题表里也有`, () => {
    const option = themeOptionsMap.brief
    expect(option.label).toBe(`对照简报`)
    expect(option.defaultPrimaryColor).toMatch(/^#[0-9a-f]{6}$/i)
    expect(themeCategoryOptions.find(item => item.category === `专业`)!.themes.map(item => item.value)).toContain(`brief`)
    expect(themeMap.brief).toBe(css)
  })
})

describe(`对照简报：版式母题`, () => {
  it(`大标题：特粗、字距收紧，紧跟的第一段是灰色副标题`, () => {
    expect(css).toMatch(/--sk-h1-weight:\s*(?:8[5-9]\d|900)/)
    expect(ruleBody(`h1`)).toMatch(/letter-spacing:\s*-0\.\d+em/)
    const lede = ruleBody(`h1 + p`)
    expect(lede).toContain(`color: var(--theme-dim)`)
    expect(lede).toMatch(/font-size:\s*calc\(var\(--md-font-size\)\s*\*\s*1\.\d+\)/)
  })

  it(`页面是白底，没有铺灰`, () => {
    const page = ruleBody(`section,\ncontainer`)
    expect(page).toMatch(/--theme-paper:\s*#ffffff/i)
    expect(page).toMatch(/background:\s*var\(--theme-paper\)/)
  })

  it(`多色：除了强调色（橙），还有蓝、绿、紫三个固定色，各自对白底 ≥ 4.5:1`, () => {
    const page = ruleBody(`section,\ncontainer`)
    for (const name of [`blue`, `green`, `purple`]) {
      const color = new RegExp(`--theme-${name}:\\s*(#[0-9a-f]{6})`, `i`).exec(page)?.[1]
      expect(color, `缺 --theme-${name}`).toBeTruthy()
      expect(contrast(color!, `#ffffff`), `${name} ${color}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it(`二级标题前缀橙色（强调色）圆点，三级标题前缀蓝色圆点`, () => {
    const h2 = ruleBody(`h2::before`)
    expect(h2).toContain(`●`)
    expect(h2).toContain(`var(--theme-accent)`)
    const h3 = ruleBody(`h3::before`)
    expect(h3).toContain(`●`)
    expect(h3).toContain(`var(--theme-blue)`)
  })

  it(`链接和行内代码用蓝色`, () => {
    expect(css).toMatch(/--sk-link-color:\s*var\(--theme-blue\)/)
    expect(css).toMatch(/--sk-code-color:\s*var\(--theme-blue\)/)
  })

  it(`表格按列上色：第 2 列橙、第 3 列蓝、第 4 列绿、第 5 列紫，表头和数值同色，首列是粗体墨色`, () => {
    const expected: Array<[number, string]> = [[2, `--theme-accent`], [3, `--theme-blue`], [4, `--theme-green`], [5, `--theme-purple`]]
    for (const [column, token] of expected) {
      expect(ruleBody(`th:nth-child(${column})`), `th 第 ${column} 列`).toContain(`color: var(${token})`)
      const cell = ruleBody(`td:nth-child(${column})`)
      expect(cell, `td 第 ${column} 列`).toContain(`color: var(${token})`)
      expect(cell).toMatch(/font-weight:\s*[7-9]\d\d/)
    }
    expect(ruleBody(`td:first-child`)).toMatch(/color:\s*var\(--theme-ink\)[^}]*font-weight:\s*[7-9]\d\d|font-weight:\s*[7-9]\d\d[^}]*color:\s*var\(--theme-ink\)/)
  })

  it(`表格是白色圆角卡片：行间细线，表头没有底色，最后一行下面没有重复的线`, () => {
    expect(css).toMatch(/--sk-table-collapse:\s*separate/)
    expect(css).toMatch(/--sk-table-head-surface:\s*transparent/)
    expect(css).toMatch(/--sk-table-zebra:\s*transparent/)
    const table = ruleBody(`table`)
    expect(table).toMatch(/border-radius:\s*(?:1[6-9]|2\d)px/)
    expect(table).toMatch(/box-shadow:\s*0\s+\d+px\s+\d+px\s+rgba\(/)
    expect(ruleBody(`th`)).toMatch(/border-bottom:\s*0/)
    expect(ruleBody(`td`)).toMatch(/border-top:\s*1px solid var\(--theme-line\)/)
    expect(ruleBody(`td`)).toMatch(/border-bottom:\s*0/)
  })

  it(`引用块是大圆角卡片：细边、软阴影，没有左侧竖条`, () => {
    const card = ruleBody(`blockquote`)
    expect(card).toMatch(/border-radius:\s*(?:1[6-9]|2\d)px/)
    expect(card).toMatch(/box-shadow:\s*0\s+\d+px\s+\d+px\s+rgba\(/)
    expect(card).toMatch(/border:\s*1px solid var\(--theme-line\)/)
    expect(card).not.toMatch(/border-left:\s*[2-9]/)
  })

  it(`代码块和图片也是圆角卡片`, () => {
    const pre = ruleBody(`pre.code__pre,\n.hljs.code__pre`)
    expect(pre).toMatch(/border-radius:\s*(?:1[6-9]|2\d)px/)
    expect(pre).toMatch(/box-shadow:\s*0\s/)
    expect(css).toMatch(/--sk-img-radius:\s*(?:1[6-9]|2\d)px/)
  })

  it(`不用渐变、color-mix、定位和 data URI（公众号粘贴后会丢）`, () => {
    expect(css).not.toMatch(/gradient\s*\(/i)
    expect(css).not.toContain(`color-mix(`)
    expect(css).not.toMatch(/position\s*:\s*(?:absolute|fixed|sticky)/i)
    expect(css).not.toMatch(/url\(\s*["']?data:/i)
  })
})

describe(`对照简报：渲染`, () => {
  afterEach(() => {
    getThemeInjector().remove()
    document.body.innerHTML = ``
  })

  it(`标题后接副标题、表格、引用的稿子能渲染并带上主题样式`, async () => {
    await applyTheme({ themeName: `brief`, variables: { primaryColor: themeOptionsMap.brief.defaultPrimaryColor, fontFamily: `sans-serif`, fontSize: `16px` } })
    const { html } = renderMarkdown(`# 大标题\n\n灰色副标题。\n\n## 小节\n\n> **要点** 正文\n\n| 项目 | A | B |\n| - | - | - |\n| 输入 | $0.10 | $0.20 |\n`, initRenderer())

    expect(html).toContain(`<h1`)
    expect(html).toContain(`<blockquote`)
    expect(html).toContain(`<table`)
    expect(document.getElementById(`md-theme`)?.textContent).toContain(`●`)
  })
})
