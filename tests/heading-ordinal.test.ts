import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, renderMarkdown } from '@mobi/core'
import { hasOwnOrdinal } from '@mobi/core/utils/heading-ordinal'
import { describe, expect, it } from 'vitest'

describe(`标题自己写了序号`, () => {
  it.each([
    `一、先说背景`,
    `二、再说方案`,
    `十一、总结`,
    `三.总结`,
    `（一）背景`,
    `(二) 方案`,
    `1. 阿拉伯数字`,
    `1、背景`,
    `2) 方案`,
    `（3）方案`,
    `01 背景`,
    `01. 背景`,
    `第一点：成本`,
    `第二章 方案`,
    `第3步 安装`,
    `①背景`,
    `A. 方案一`,
    `B、方案二`,
    `Step 1 安装`,
    `Part 2: Result`,
    `I. Intro`,
    `<strong>一、加粗序号</strong>`,
    `  1. 前面有空格`,
  ])(`%s 算有序号`, (text) => {
    expect(hasOwnOrdinal(text)).toBe(true)
  })

  it.each([
    `没有序号的标题`,
    `2024 年度回顾`,
    `3 种方法`,
    `10 个理由`,
    `1.5 倍速的秘密`,
    `一个小故事`,
    `一次失败的尝试`,
    `第一次尝试`,
    `A股的春天`,
    `e.g. 举例`,
    `I'm back`,
    `Point of view`,
    `Step by step`,
    ``,
    `   `,
  ])(`%s 不算有序号`, (text) => {
    expect(hasOwnOrdinal(text)).toBe(false)
  })
})

describe(`渲染器给自带序号的标题打标记`, () => {
  const render = (markdown: string) => renderMarkdown(markdown, initRenderer()).html

  it(`自带序号：带 data-ordinal；没有序号：不带`, () => {
    const html = render(`## 一、先说背景\n\n## 没有序号的标题\n\n## 1. 阿拉伯数字`)
    const headings = [...html.matchAll(/<h2[^>]*>[\s\S]*?<\/h2>/g)].map(match => match[0])

    expect(headings).toHaveLength(3)
    expect(headings[0]).toContain(`data-ordinal="true"`)
    expect(headings[1]).not.toContain(`data-ordinal`)
    expect(headings[2]).toContain(`data-ordinal="true"`)
  })

  it(`三级标题同样处理（launch 主题给 h3 编号）`, () => {
    const html = render(`### （一）小节\n\n### 小节`)
    const headings = [...html.matchAll(/<h3[^>]*>[\s\S]*?<\/h3>/g)].map(match => match[0])

    expect(headings[0]).toContain(`data-ordinal="true"`)
    expect(headings[1]).not.toContain(`data-ordinal`)
  })

  it(`标题里有加粗、链接等行内格式：按显示出来的文字判断`, () => {
    const html = render(`## **一、** 加粗的序号\n\n## [1. 链接标题](https://example.com)`)

    expect(html.match(/data-ordinal="true"/g)).toHaveLength(2)
  })

  it(`原有的 data-heading 等属性不受影响`, () => {
    const html = render(`## 一、先说背景`)

    expect(html).toContain(`data-heading="true"`)
  })
})

describe(`主题的自动编号让位给标题自带的序号`, () => {
  const css = (name: string) => readFileSync(resolve(process.cwd(), `packages/shared/src/configs/theme-css/${name}.css`), `utf8`)

  const numbered: Array<[string, string]> = [
    [`blueprint`, `h2`],
    [`insight`, `h2`],
    [`launch`, `h3`],
    [`swiss`, `h2`],
    [`sequence`, `h2`],
    [`scoreboard`, `h2`],
    [`xuan`, `h2`],
  ]

  it.each(numbered)(`%s 的 %s 编号只加在没有自带序号的标题上`, (theme, tag) => {
    const source = css(theme)
    const rules = [...source.matchAll(/([^{}]+)\{([^{}]*counter-increment[^{}]*)\}/g)]

    expect(rules.length).toBeGreaterThan(0)
    for (const [, selector] of rules)
      expect(selector.trim()).toBe(`${tag}:not([data-ordinal])::before`)
  })

  it.each([`blueprint`, `insight`])(`%s 的徽标挂在左侧留白里，没有徽标时标题不再缩进`, (theme) => {
    expect(css(theme)).toMatch(/h2\[data-ordinal\]\s*\{[^}]*margin-left:\s*0/)
  })
})
