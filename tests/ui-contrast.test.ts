import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const tokensCss = readFileSync(resolve(process.cwd(), `apps/web/src/assets/tokens.css`), `utf8`)

/** 取某个选择器块里的自定义属性（只认顶层 `:root {` / `.dark {`） */
function block(selector: string) {
  const start = tokensCss.indexOf(`\n${selector} {`)
  if (start < 0)
    return {} as Record<string, string>
  const end = tokensCss.indexOf(`\n}`, start)
  const body = tokensCss.slice(start, end)
  const vars: Record<string, string> = {}
  for (const match of body.matchAll(/(--mobi-[\w-]+):\s*([^;\s][^;]*);/g))
    vars[match[1]] = match[2].trim()
  return vars
}

const light = block(`:root`)
const dark = { ...light, ...block(`.dark`) }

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

const modes = { light, dark }
const grounds = [`--mobi-surface`, `--mobi-surface-sunken`, `--mobi-desk`, `--mobi-field`] as const
const texts = [`--mobi-text`, `--mobi-text-secondary`, `--mobi-text-tertiary`] as const
const tints = [`mint`, `butter`, `peri`, `blush`, `sand`] as const

describe(`文字对比度（WCAG AA 4.5:1）`, () => {
  for (const [mode, vars] of Object.entries(modes)) {
    for (const text of texts) {
      for (const ground of grounds) {
        it(`${mode}：${text} 在 ${ground} 上 ≥ 4.5`, () => {
          expect(vars[text], text).toMatch(/^#[0-9a-f]{6}$/i)
          expect(vars[ground], ground).toMatch(/^#[0-9a-f]{6}$/i)
          expect(contrast(vars[text], vars[ground])).toBeGreaterThanOrEqual(4.5)
        })
      }
    }

    it(`${mode}：二级文字比三级文字清楚至少 1.0 的对比度，不再近似`, () => {
      const t2 = contrast(vars[`--mobi-text-secondary`], vars[`--mobi-surface`])
      const t3 = contrast(vars[`--mobi-text-tertiary`], vars[`--mobi-surface`])
      expect(t2 - t3).toBeGreaterThanOrEqual(1)
    })

    for (const tint of tints) {
      it(`${mode}：色块 ${tint} 上的深色字 ≥ 4.5`, () => {
        expect(contrast(vars[`--mobi-tint-${tint}-ink`], vars[`--mobi-tint-${tint}`])).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe(`设计说明里的取值`, () => {
  it(`层底色与输入框底`, () => {
    expect(light[`--mobi-surface`].toUpperCase()).toBe(`#FFFEFC`)
    expect(light[`--mobi-surface-sunken`].toUpperCase()).toBe(`#FAF7F3`)
    expect(light[`--mobi-desk`].toUpperCase()).toBe(`#F1ECE6`)
    expect(light[`--mobi-field`].toUpperCase()).toBe(`#F4F0EB`)
    expect(dark[`--mobi-surface`].toUpperCase()).toBe(`#1E1C1A`)
    expect(dark[`--mobi-surface-sunken`].toUpperCase()).toBe(`#242120`)
    expect(dark[`--mobi-desk`].toUpperCase()).toBe(`#121110`)
    expect(dark[`--mobi-field`].toUpperCase()).toBe(`#2A2724`)
  })

  it(`文字三级色`, () => {
    expect(light[`--mobi-text-secondary`].toUpperCase()).toBe(`#5A534D`)
    expect(light[`--mobi-text-tertiary`].toUpperCase()).toBe(`#706861`)
    expect(dark[`--mobi-text-secondary`].toUpperCase()).toBe(`#B4ACA0`)
    expect(dark[`--mobi-text-tertiary`].toUpperCase()).toBe(`#988F85`)
  })

  it(`色块底色`, () => {
    expect(light[`--mobi-tint-mint`].toUpperCase()).toBe(`#DDEBDF`)
    expect(light[`--mobi-tint-butter`].toUpperCase()).toBe(`#F5E8BF`)
    expect(light[`--mobi-tint-peri`].toUpperCase()).toBe(`#DDE3F4`)
    expect(light[`--mobi-tint-blush`].toUpperCase()).toBe(`#F5DFD8`)
    expect(light[`--mobi-tint-sand`].toUpperCase()).toBe(`#ECE3D6`)
    expect(dark[`--mobi-tint-mint`].toUpperCase()).toBe(`#22322A`)
    expect(dark[`--mobi-tint-butter`].toUpperCase()).toBe(`#3A3220`)
    expect(dark[`--mobi-tint-peri`].toUpperCase()).toBe(`#242B3D`)
    expect(dark[`--mobi-tint-blush`].toUpperCase()).toBe(`#3A2622`)
    expect(dark[`--mobi-tint-sand`].toUpperCase()).toBe(`#2E2923`)
  })

  it(`字号七档用 rem，让 2560 档能靠根字号整体放大`, () => {
    expect([`xs`, `sm`, `md`, `lg`, `xl`, `2xl`, `3xl`].map(k => light[`--mobi-fs-${k}`]))
      .toEqual([`0.75rem`, `0.84375rem`, `0.9375rem`, `1.0625rem`, `1.25rem`, `1.625rem`, `2.125rem`])
  })

  it(`圆角三档、阴影两档、间距七档`, () => {
    expect(light[`--mobi-radius-panel`]).toBe(`24px`)
    expect(light[`--mobi-radius-card`]).toBe(`16px`)
    expect(light[`--mobi-radius-ctl`]).toBe(`12px`)
    expect(light[`--mobi-radius-full`]).toBe(`999px`)
    expect(light[`--mobi-elev-ambient`]).toBe(`0 50px 40px rgba(0, 0, 0, 0.01), 0 50px 40px rgba(0, 0, 0, 0.02), 0 20px 40px rgba(0, 0, 0, 0.05), 0 3px 10px rgba(0, 0, 0, 0.08)`)
    expect(light[`--mobi-elev-soft`]).toBe(`0 8px 24px rgba(36, 33, 30, 0.06), 0 1px 3px rgba(36, 33, 30, 0.08)`)
    expect(block(`.dark`)[`--mobi-elev-ambient`]).toBe(`0 30px 60px rgba(0, 0, 0, 0.45), 0 3px 10px rgba(0, 0, 0, 0.4)`)
    expect(block(`.dark`)[`--mobi-elev-soft`]).toBe(`0 0 0 1px rgba(255, 255, 255, 0.05), 0 8px 24px rgba(0, 0, 0, 0.35)`)
    expect([1, 2, 3, 4, 5, 6, 7].map(n => light[`--mobi-space-${n}`]))
      .toEqual([`4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`])
  })
})
