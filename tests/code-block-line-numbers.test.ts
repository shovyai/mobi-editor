import { initRenderer, renderMarkdown } from '@mobi/core'
import { describe, expect, it } from 'vitest'
import { toPlainPreviewHtml } from '@/utils/plain-preview'

const MARKDOWN = '```text\nmobi/\n├── src/\n└── ...\n```'

function render(isShowLineNumber: boolean) {
  return renderMarkdown(MARKDOWN, initRenderer({ isShowLineNumber })).html
}

/** <pre> 里空白会被原样渲染，所以 <code> 里不能有只含空白的文本节点 */
function whitespaceOnlyTextNodes(html: string) {
  const root = document.createElement(`div`)
  root.innerHTML = html
  const found: string[] = []
  root.querySelectorAll(`pre code`).forEach((code) => {
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (/^\s+$/.test(node.textContent || ``))
        found.push(JSON.stringify(node.textContent))
    }
  })
  return found
}

describe(`带行号的代码块`, () => {
  it(`<code> 里没有缩进和换行造成的空白节点，否则上下各多两行空白`, () => {
    expect(whitespaceOnlyTextNodes(render(true))).toEqual([])
  })

  it(`行号区和代码区的颜色、字体、字号都继承代码块，不被主题的 section 样式盖成正文的深色无衬线字`, () => {
    const root = document.createElement(`div`)
    root.innerHTML = render(true)
    const hosts = Array.from(root.querySelectorAll<HTMLElement>(`pre code > section, .line-numbers, .code-scroll, .code-scroll > div`))
    expect(hosts.length).toBeGreaterThanOrEqual(4)
    for (const host of hosts) {
      const style = host.getAttribute(`style`) || ``
      expect(style, host.className || host.tagName).toMatch(/color:\s*inherit/)
      expect(style, host.className || host.tagName).toMatch(/font-family:\s*inherit/)
      expect(style, host.className || host.tagName).toMatch(/font-size:\s*inherit/)
    }
  })

  it(`行号和每一行代码一一对应`, () => {
    const html = render(true)
    expect(html.match(/<section style="[^"]*line-height:1.75">\d+<\/section>/g)).toHaveLength(3)
  })
})

describe(`写页原文预览里的代码块`, () => {
  it(`带行号的代码块还原成普通代码块：没有行号列，也没有布局用的 section`, () => {
    const plain = toPlainPreviewHtml(render(true))
    const root = document.createElement(`div`)
    root.innerHTML = plain
    expect(root.querySelector(`.line-numbers`)).toBeNull()
    expect(root.querySelector(`pre code section`)).toBeNull()
    expect(root.querySelector(`pre code`)!.textContent).toBe(`mobi/\n├── src/\n└── ...`.replace(/\n/g, ``).replace(/ /g, ` `))
    expect(plain).not.toContain(`style=`)
  })

  it(`没开行号时结果和以前一致`, () => {
    const plain = toPlainPreviewHtml(render(false))
    expect(plain).toContain(`<br>`)
    expect(plain).not.toContain(`line-numbers`)
    expect(whitespaceOnlyTextNodes(plain)).toEqual([])
  })
})
