import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, postProcessHtml, renderMarkdown } from '@mobi/core'
import { wrapCSSWithScope } from '@mobi/core/theme/cssScopeWrapper'
import { generateCSSVariables } from '@mobi/core/theme/cssVariables'
import { getThemeInjector } from '@mobi/core/theme/themeInjector'
import { afterEach, describe, expect, it } from 'vitest'
import { processClipboardContent } from '@/utils'

/**
 * juice 只在复制时内联 CSS 用得到一次，首屏不该把它和 cheerio / htmlparser2 一串
 * vendor chunk 都预加载进来。这里钉住两件事：
 * 1. `utils/index.ts` 源码里不再是顶层静态 `import juice from 'juice'`；
 * 2. 改成按需加载后，复制流程里的 CSS 内联结果和改前一样正确。
 */
describe(`juice 按需加载`, () => {
  it(`utils/index.ts 不再静态导入 juice`, () => {
    const source = readFileSync(resolve(`apps/web/src/utils/index.ts`), `utf8`)
    expect(source).not.toMatch(/^import\s+juice\s+from\s+['"]juice['"]/m)
    // 调用处改成了动态 import，确认没有把静态导入换个写法漏掉
    expect(source).toMatch(/import\(`juice`\)/)
  })

  it(`点复制之前就预加载过：preloadJuice 只发起一次加载，多次调用拿到同一个 Promise`, async () => {
    const { preloadJuice } = await import(`@/utils`)
    const first = preloadJuice()
    expect(preloadJuice()).toBe(first)
    const module = await first
    expect(typeof module.default).toBe(`function`)
  })

  afterEach(() => {
    getThemeInjector().remove()
    document.head.innerHTML = ``
    document.body.innerHTML = ``
  })

  it(`按需加载后，复制内容里的 CSS 仍被正确内联成行内 style`, async () => {
    document.body.innerHTML = `<section id="output"></section>`
    const themeCss = (name: string) => readFileSync(resolve(`packages/shared/src/configs/theme-css/${name}.css`), `utf8`)
    getThemeInjector().inject([
      generateCSSVariables({ primaryColor: `#1e6bb8`, fontFamily: `'Songti SC', serif`, fontSize: `16px` }),
      themeCss(`base`),
      wrapCSSWithScope(themeCss(`skeleton`)),
      wrapCSSWithScope(themeCss(`swiss`)),
    ].join(`\n`))

    const renderer = initRenderer()
    const { html, readingTimeResult } = renderMarkdown(`# 标题\n\n正文段落`, renderer)
    const output = document.getElementById(`output`)!
    output.innerHTML = postProcessHtml(html, readingTimeResult, renderer)

    await processClipboardContent(`#1e6bb8`)

    // juice 把类选择器样式内联到元素自己的 style 属性上；没跑起来的话这里只会剩 class，没有 style。
    const heading = output.querySelector(`h1`)
    expect(heading).not.toBeNull()
    expect(heading!.getAttribute(`style`)).toBeTruthy()
  })
})
