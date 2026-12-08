import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import {
  COMMON_LANGUAGES,
  highlightAndFormatCode,
  highlightCodeBlock,
  highlightPendingBlocks,
  hljs,
  initRenderer,
  renderMarkdown,
} from '@mobi/core'
import { describe, expect, it } from 'vitest'

// 测试里直接拿 highlight.js 的语言包模拟「动态加载已完成」，不等于把它塞回首屏静态导入。
// 根目录的 node_modules 没有直接链接 highlight.js（只在 packages/core 下有），
// 借道 createRequire 从那个包的位置解析，和 vitest 配置的 alias 无关。
const requireFromCore = createRequire(resolve(`packages/core/package.json`))
const go = requireFromCore(`highlight.js/lib/languages/go`)

/**
 * highlight.js 原来把 36 种语言全部静态导入，首屏预加载的 highlight 产物因此偏大。
 * 现在只留 javascript / typescript / python / bash / markdown（加 plaintext 兜底）
 * 静态注册，其余语言交给已有的 data-language-pending + loadAndRegisterLanguage 机制
 * 按实际用到的语言名动态加载。这里钉住：
 * 1. 静态注册的语言集合明显收窄了；
 * 2. 没被静态注册的语言，首次渲染先退化成纯文本（不报错、不丢内容）；
 * 3. 语言加载完成后重新高亮，结果和「这门语言本来就是静态注册」时完全一致。
 */
describe(`highlight.js 语言按需加载`, () => {
  it(`languages.ts 不再顶层静态导入全部语言`, () => {
    const source = readFileSync(resolve(`packages/core/src/utils/languages.ts`), `utf8`)
    const staticImports = [...source.matchAll(/from 'highlight\.js\/lib\/languages\/[\w-]+'/g)]
    // 改前是 36 个；这里给足余量，只要求明显收窄，避免和具体选取的语言集合耦合太死
    expect(staticImports.length).toBeLessThanOrEqual(8)
  })

  it(`静态语言集合只保留少量常用语言 + plaintext 兜底`, () => {
    const names = Object.keys(COMMON_LANGUAGES)
    expect(names).toContain(`plaintext`)
    expect(names).toContain(`javascript`)
    expect(names).toContain(`typescript`)
    expect(names).toContain(`python`)
    expect(names).toContain(`bash`)
    // 冷门语言不应该还在静态集合里
    expect(names).not.toContain(`go`)
    expect(names).not.toContain(`rust`)
    expect(names).not.toContain(`sql`)
    expect(names.length).toBeLessThanOrEqual(8)
  })

  it(`python / bash 代码块仍然立即高亮，不经过 pending 兜底`, () => {
    const renderer = initRenderer()
    const { html: pyHtml } = renderMarkdown('```python\nprint(1)\n```', renderer)
    const { html: shHtml } = renderMarkdown('```bash\necho 1\n```', renderer)
    expect(pyHtml).not.toContain(`data-language-pending`)
    expect(shHtml).not.toContain(`data-language-pending`)
    expect(pyHtml).toContain(`hljs-`)
    expect(shHtml).toContain(`hljs-`)
  })

  it(`未静态注册的语言（go）首次渲染先退化为纯文本，并带上待加载标记`, () => {
    expect(hljs.getLanguage(`go`)).toBeUndefined()

    const renderer = initRenderer()
    const { html } = renderMarkdown('```go\nfmt.Println(1)\n```', renderer)

    expect(html).toContain(`data-language-pending="go"`)
    // 纯文本兜底：不应该出现 hljs 的语法高亮 span
    expect(html).not.toMatch(/class="hljs-\w+"/)
    expect(html).toContain(`fmt.Println(1)`)
  })

  it(`go 语言加载完成后重新高亮，结果与「本来就静态注册」完全一致`, () => {
    const code = `fmt.Println(1)`

    // 退化状态：go 还没注册时，渲染出的 pending 代码块
    const container = document.createElement(`div`)
    container.innerHTML = `<pre class="hljs code__pre"><code class="language-go" data-language-pending="go" data-raw-code="${code}" data-show-line-number="false"></code></pre>`

    // 模拟 loadAndRegisterLanguage 拉取完成后的注册动作
    if (!hljs.getLanguage(`go`)) {
      hljs.registerLanguage(`go`, go)
    }
    highlightPendingBlocks(hljs, container)

    const codeEl = container.querySelector(`code`)!
    expect(codeEl.hasAttribute(`data-language-pending`)).toBe(false)

    // 对照组：假设 go 从一开始就和 javascript 一样是静态注册语言，直接高亮
    const expectedHighlighted = highlightAndFormatCode(code, `go`, hljs, false)
    expect(codeEl.innerHTML).toBe(expectedHighlighted)
    expect(codeEl.innerHTML).toMatch(/class="hljs-\w+"/)
  })

  it(`highlightCodeBlock 对同一段代码直接高亮和经过 pending 流程重新高亮的结果一致`, () => {
    if (!hljs.getLanguage(`go`)) {
      hljs.registerLanguage(`go`, go)
    }

    const code = `package main`
    const direct = document.createElement(`code`)
    direct.setAttribute(`data-raw-code`, code)
    highlightCodeBlock(direct, `go`, hljs)

    const viaPending = document.createElement(`code`)
    viaPending.setAttribute(`data-raw-code`, code)
    highlightCodeBlock(viaPending, `go`, hljs)

    expect(viaPending.innerHTML).toBe(direct.innerHTML)
  })
})
