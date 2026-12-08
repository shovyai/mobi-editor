import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const tokens = read(`apps/web/src/assets/tokens.css`)
const dock = read(`apps/web/src/components/shell/MobileDock.vue`)
const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
const floatingToc = read(`apps/web/src/components/editor/FloatingToc.vue`)

function block(selector: string) {
  const start = tokens.indexOf(`\n${selector} {`)
  const body = tokens.slice(start, tokens.indexOf(`\n}`, start))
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

function rule(source: string, selector: string, from = 0) {
  const start = source.indexOf(`${selector} {`, from)
  expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf(`}`, start))
}

describe(`胶囊工具栏的颜色令牌`, () => {
  for (const [mode, vars] of Object.entries({ light, dark })) {
    it(`${mode}：胶囊底色和字色是 6 位色值，字在底上 ≥ 4.5，胶囊和写页卡片（surface）能分开（≥ 1.3）`, () => {
      expect(vars[`--mobi-capsule`]).toMatch(/^#[0-9a-f]{6}$/i)
      expect(vars[`--mobi-capsule-text`]).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrast(vars[`--mobi-capsule-text`], vars[`--mobi-capsule`])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(vars[`--mobi-capsule`], vars[`--mobi-surface`])).toBeGreaterThanOrEqual(1.3)
    })
  }

  it(`胶囊里 AI 按钮是朱砂主按钮：主按钮字色在主按钮填充色上 ≥ 4.5（浅深色）`, () => {
    for (const vars of [light, dark])
      expect(contrast(vars[`--mobi-text-on-primary`], vars[`--mobi-primary-fill`])).toBeGreaterThanOrEqual(4.5)
  })

  it(`底部主按钮区高度是令牌（48 按钮 + 26 离底 + 22 到卡片），工具栏、卡片留白、目录按钮共用`, () => {
    expect(tokens).toMatch(/--mobi-mobile-cta-zone: 96px/u)
  })
})

describe(`写页手机：MobileDock`, () => {
  const writeTemplate = dock.slice(dock.indexOf(`<template>`), dock.indexOf(`<style`))

  it(`胶囊里依次是：加粗、标题、引用、列表、图片、更多格式、AI 改写、撤销；链接收进「＋」`, () => {
    const capsule = writeTemplate.slice(writeTemplate.indexOf(`mobile-dock__capsule`))
    const labels = Array.from(capsule.matchAll(/aria-label="([^"]+)"/gu), match => match[1]).filter(label => label !== `格式`)
    expect(labels.slice(0, 8)).toEqual([`加粗`, `标题`, `引用`, `列表`, `图片`, `更多格式`, `AI 改写`, `撤销`])
    expect(dock).toMatch(/command: `link`, label: `链接`/u)
  })

  it(`朱砂「下一步」是悬浮的胶囊按钮；键盘弹出时收起，只留胶囊贴着键盘`, () => {
    expect(writeTemplate).toContain(`mobile-dock__cta`)
    expect(writeTemplate).toMatch(/v-if="[^"]*!isMobileKeyboardOpen[^"]*"[^>]*[\s\S]{0,40}mobile-dock__cta|mobile-dock__cta[\s\S]{0,200}v-if="!isMobileKeyboardOpen"/u)
    const cta = rule(dock, `.mobile-dock__cta`)
    expect(cta).toContain(`border-radius: var(--mobi-radius-full)`)
    expect(cta).toContain(`box-shadow: var(--mobi-elev-fab)`)
    expect(cta).toMatch(/bottom: calc\(26px/u)
  })

  it(`胶囊：深色底（令牌）、全圆角，离卡片底 14px，不用毛玻璃`, () => {
    const capsule = rule(dock, `.mobile-dock__capsule`)
    expect(capsule).toContain(`background: var(--mobi-capsule)`)
    expect(capsule).toContain(`color: var(--mobi-capsule-text)`)
    expect(capsule).toContain(`border-radius: var(--mobi-radius-full)`)
    expect(capsule).toContain(`var(--mobi-mobile-cta-zone)`)
    expect(capsule).not.toContain(`backdrop-filter`)
  })

  it(`排版页的底栏已经换成主题条（tests/mobile-layout-strip.test.ts），dock 里不再有主题 / 样式按钮`, () => {
    expect(dock).not.toContain(`emit('openTheme')`)
    expect(dock).not.toContain(`emit('openStyle')`)
  })

  it(`「＋」里的 AI 入口仍保留（data-ai-entry-mobile），悬浮目录按钮让开胶囊`, () => {
    expect(dock).toContain(`data-ai-entry-mobile`)
    expect(floatingToc).toContain(`--mobi-mobile-cta-zone`)
  })
})

describe(`写页手机：正文卡片`, () => {
  const marker = editor.indexOf(`写页（手机）：正文卡片`)
  const phone = editor.slice(marker)

  it(`有一段「写页（手机）：正文卡片」的样式，在 max-width: 768px 媒体查询里`, () => {
    expect(marker).toBeGreaterThan(0)
    expect(phone).toMatch(/@media \(max-width: 768px\)/u)
  })

  it(`画布用 desk，卡片用面板底色、面板圆角、两层阴影（手机不用四层、不用毛玻璃）`, () => {
    const card = rule(phone, `.is-write .editor-panel`)
    expect(card).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(card).toContain(`background: var(--mobi-surface)`)
    expect(card).toContain(`box-shadow: var(--mobi-elev-soft)`)
    expect(rule(phone, `.is-write .codeMirror-wrapper`)).toContain(`background: var(--mobi-desk)`)
  })

  it(`卡片底部给胶囊和主按钮留位置：画布下内边距 = 主按钮区，键盘弹出时改成键盘高度`, () => {
    const wrapper = rule(phone, `.is-write .codeMirror-wrapper`)
    expect(wrapper).toContain(`var(--mobi-mobile-cta-zone)`)
    expect(editor).toContain(`'--mobi-keyboard-inset'`)
    expect(phone).toContain(`var(--mobi-keyboard-inset`)
  })

  it(`键盘弹出时卡片底边只留 10px 到键盘，胶囊仍在卡片里（离卡片底 14px）`, () => {
    expect(rule(phone, `.is-write .codeMirror-wrapper.is-keyboard`)).toContain(`calc(var(--mobi-keyboard-inset, 0px) + 10px)`)
    expect(rule(dock, `.mobile-dock__capsule.is-keyboard`)).toContain(`calc(var(--mobi-keyboard-inset) + 24px)`)
  })

  it(`手机写页 / 排版页不显示法务页脚（以前被不透明的底栏盖着，浮动底栏盖不住，会把卡片顶高 29px）`, () => {
    expect(editor).toMatch(/<LegalFooter v-if="!\(isMobile && \(step === 'write' \|\| step === 'layout'\)\)" \/>/u)
  })

  it(`卡片底部有渐隐，不拦截点击；正文底部留白放得下胶囊`, () => {
    const fade = rule(phone, `.is-write .editor-panel::after`)
    expect(fade).toContain(`linear-gradient(to bottom, transparent, var(--mobi-surface)`)
    expect(fade).toContain(`pointer-events: none`)
    expect(rule(phone, `.is-write .editor-panel__body :deep(.cm-scroller)`)).toContain(`var(--mobi-write-toolbar-h)`)
  })
})
