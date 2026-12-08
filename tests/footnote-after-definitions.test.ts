import { initRenderer, renderMarkdown } from '@mobi/core'
import { describe, expect, it } from 'vitest'

const BODY = `正文里有一个脚注引用[^1]，还有第二个[^2]。\n\n`
const DEFS = `[^1]: 第一条脚注。\n[^2]: 第二条脚注。\n`

function render(markdown: string) {
  const root = document.createElement(`div`)
  root.innerHTML = renderMarkdown(markdown, initRenderer()).html
  return root
}

describe(`脚注引用`, () => {
  it(`定义在文末时，正文引用变成上标`, () => {
    const root = render(BODY + DEFS)
    expect(root.querySelectorAll(`sup`)).toHaveLength(2)
    expect(root.textContent).not.toMatch(/\[\^\d\]/)
  })

  it(`定义后面还有正文段落时，引用仍然变成上标，不以 [^1] 原文留在文章里`, () => {
    const root = render(`${BODY + DEFS}\n结尾还有一段正文。\n`)
    expect(root.querySelectorAll(`sup`)).toHaveLength(2)
    expect(root.textContent).not.toMatch(/\[\^\d\]/)
  })

  it(`定义后面还有正文段落时，脚注区仍然完整`, () => {
    const text = render(`${BODY + DEFS}\n结尾还有一段正文。\n`).textContent || ``
    expect(text).toContain(`第一条脚注。`)
    expect(text).toContain(`第二条脚注。`)
    expect(text).toContain(`结尾还有一段正文。`)
  })

  it(`上一篇的脚注不会漏到下一篇：没有定义的 [^1] 保持原样`, () => {
    render(BODY + DEFS)
    const root = render(`这一篇没有定义[^1]。\n`)
    expect(root.querySelectorAll(`sup`)).toHaveLength(0)
    expect(root.textContent).toContain(`[^1]`)
  })

  it(`连在一起的脚注定义放进同一个段落（常见写法的结构不变）`, () => {
    const root = render(BODY + DEFS)
    const holders = Array.from(root.querySelectorAll(`p`)).filter(p => p.querySelector(`code`))
    expect(holders).toHaveLength(1)
    expect(holders[0].querySelectorAll(`code`)).toHaveLength(2)
  })

  it(`被正文隔开的脚注定义，每一组各自在一个段落里，不裸露、不留空段落`, () => {
    const root = render(`引用[^1]和[^2]。\n\n[^1]: 第一条。\n\n中间插一段正文。\n\n[^2]: 第二条。\n`)
    const defs = Array.from(root.querySelectorAll(`code`)).filter(code => /^\d+\.$/.test(code.textContent || ``))
    expect(defs).toHaveLength(2)
    for (const def of defs)
      expect(def.parentElement?.tagName, `脚注 ${def.textContent} 的外层`).toBe(`P`)
    const emptyParagraphs = Array.from(root.querySelectorAll(`p`)).filter(p => !(p.textContent || ``).trim())
    expect(emptyParagraphs).toHaveLength(0)
    expect(root.textContent).toContain(`中间插一段正文。`)
  })
})
