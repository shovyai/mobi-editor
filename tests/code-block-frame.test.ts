import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initRenderer, renderMarkdown } from '@mobi/core'
import {
  CODE_BLOCK_FRAME_OPTIONS,
  CODE_BLOCK_TONE_OPTIONS,
  defaultStyleConfig,
  resolveCodeBlockThemeUrl,
  resolveEffectiveCodeBlockThemeUrl,
} from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { toPlainPreviewHtml } from '@/utils/plain-preview'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

type Frame = 'theme' | 'mac' | 'github'

function render(markdown: string, opts: { frame?: Frame, lang?: boolean, lines?: boolean } = {}) {
  const renderer = initRenderer({
    isShowCodeLanguage: opts.lang ?? true,
    isShowLineNumber: opts.lines ?? false,
    codeBlockFrame: opts.frame,
  })
  return renderMarkdown(markdown, renderer).html
}

const TS = '```ts\nconst a = 1\n```'
const PLAIN = '```\nplain\n```'

function parse(html: string) {
  const root = document.createElement(`div`)
  root.innerHTML = html
  return root
}

const dots = (html: string) => parse(html).querySelectorAll(`.code__dot`).length

describe(`代码块外框设置`, () => {
  it(`默认「跟随主题」，外框颜色默认「跟随主题」，线上现有效果不变`, () => {
    expect(defaultStyleConfig.codeBlockFrame).toBe(`theme`)
    expect(defaultStyleConfig.codeBlockTone).toBe(`theme`)
  })

  it(`面板选项的中文名`, () => {
    expect(CODE_BLOCK_FRAME_OPTIONS.map(o => o.label)).toEqual([`跟随主题`, `Mac`, `GitHub`])
    expect(CODE_BLOCK_TONE_OPTIONS.map(o => o.label)).toEqual([`跟随主题`, `白色`, `黑色`])
  })
})

describe(`外框颜色对应的高亮主题`, () => {
  const userChoice = `/hljs/styles/monokai.min.css`

  it(`外框或颜色任一为「跟随主题」时，沿用用户选的高亮主题`, () => {
    const kept = resolveCodeBlockThemeUrl(userChoice)
    expect(kept).toMatch(/monokai\.min\.css$/)
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `theme`, `dark`)).toBe(kept)
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `mac`, `theme`)).toBe(kept)
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `github`, `theme`)).toBe(kept)
  })

  it(`gitHub 外框：白色 github，黑色 github-dark`, () => {
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `github`, `light`)).toMatch(/github\.min\.css$/)
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `github`, `dark`)).toMatch(/github-dark\.min\.css$/)
  })

  it(`mac 外框：白色 atom-one-light，黑色 atom-one-dark`, () => {
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `mac`, `light`)).toMatch(/atom-one-light\.min\.css$/)
    expect(resolveEffectiveCodeBlockThemeUrl(userChoice, `mac`, `dark`)).toMatch(/atom-one-dark\.min\.css$/)
  })
})

describe(`渲染：跟随主题时输出不变`, () => {
  it(`没有顶栏、圆点，pre 上没有外框样式`, () => {
    for (const frame of [undefined, `theme` as const]) {
      const html = render(TS, { frame })
      expect(html).not.toContain(`code__bar`)
      expect(html).not.toContain(`code__frame`)
      expect(dots(html)).toBe(0)
      expect(parse(html).querySelector(`pre`)!.getAttribute(`style`)).toBeNull()
    }
  })
})

describe(`渲染：Mac 外框`, () => {
  it(`顶栏在 code 前面，三个圆点，右侧语言名`, () => {
    const pre = parse(render(TS, { frame: `mac` })).querySelector(`pre`)!
    expect(pre.classList.contains(`code__frame--mac`)).toBe(true)
    const [bar, code] = Array.from(pre.children)
    expect(bar.classList.contains(`code__bar`)).toBe(true)
    expect(code.tagName).toBe(`CODE`)
    expect(bar.querySelectorAll(`.code__dot`)).toHaveLength(3)
    expect(bar.querySelector(`.code__lang`)!.textContent).toBe(`TypeScript`)
  })

  it(`圆点是普通 span，不用 SVG 和伪元素，公众号粘贴后不会丢`, () => {
    const html = render(TS, { frame: `mac` })
    expect(html).not.toContain(`<svg`)
    expect(html).not.toContain(`<ellipse`)
    expect(html).not.toContain(`::before`)
    expect(html).not.toContain(`display:flex`)
  })

  it(`外框样式压过主题自带的边框、圆角、阴影，并自己带内边距`, () => {
    const pre = parse(render(TS, { frame: `mac` })).querySelector(`pre`)!
    const style = pre.getAttribute(`style`)!
    expect(style).toMatch(/border-radius:\s*10px/)
    expect(style).toMatch(/overflow:\s*hidden/)
    expect(style).toMatch(/box-shadow:\s*none/)
    // 内边距放在 code 里的块级 section 上：复制到公众号时 code 会被转成 display: contents，没有盒子，加在 code 上的内边距会丢
    const body = pre.querySelector(`:scope > code > .code__body`)!
    expect(body.getAttribute(`style`)).toMatch(/padding:\s*12px 14px/)
    expect(body.getAttribute(`style`)).toMatch(/color:\s*inherit/)
    expect(body.textContent).toContain(`const`)
  })

  it(`关掉「显示代码语言」后圆点仍在，语言名消失`, () => {
    const html = render(TS, { frame: `mac`, lang: false })
    expect(dots(html)).toBe(3)
    expect(html).not.toContain(`code__lang`)
  })

  it(`没写语言的代码块也有圆点，但没有语言名`, () => {
    const html = render(PLAIN, { frame: `mac` })
    expect(dots(html)).toBe(3)
    expect(html).not.toContain(`code__lang`)
  })
})

describe(`渲染：GitHub 外框`, () => {
  it(`没有圆点；有语言名时有顶栏，圆角 6px`, () => {
    const pre = parse(render(TS, { frame: `github` })).querySelector(`pre`)!
    expect(pre.classList.contains(`code__frame--github`)).toBe(true)
    expect(pre.querySelectorAll(`.code__dot`)).toHaveLength(0)
    expect(pre.querySelector(`.code__bar .code__lang`)!.textContent).toBe(`TypeScript`)
    expect(pre.getAttribute(`style`)).toMatch(/border-radius:\s*6px/)
  })

  it(`没有语言名可显示时不画空顶栏`, () => {
    expect(render(PLAIN, { frame: `github` })).not.toContain(`code__bar`)
    expect(render(TS, { frame: `github`, lang: false })).not.toContain(`code__bar`)
  })
})

describe(`外框与行号共存`, () => {
  it(`开行号时不再包内边距层，避免和行号区自带的内边距叠加`, () => {
    const code = parse(render(TS, { frame: `mac`, lines: true })).querySelector(`pre > code`)!
    expect(code.querySelector(`.line-numbers`)).not.toBeNull()
    expect(code.querySelector(`.code__body`)).toBeNull()
  })

  it(`顶栏在 code 外面，行号区仍在 code 里面`, () => {
    const pre = parse(render(TS, { frame: `github`, lines: true })).querySelector(`pre`)!
    expect(pre.querySelector(`:scope > .code__bar`)).not.toBeNull()
    expect(pre.querySelector(`:scope > code .line-numbers`)).not.toBeNull()
  })
})

describe(`写页原文预览`, () => {
  it(`去掉外框顶栏，只留代码`, () => {
    const plain = parse(toPlainPreviewHtml(render(TS, { frame: `mac` })))
    expect(plain.querySelector(`.code__bar`)).toBeNull()
    expect(plain.querySelector(`pre code`)!.textContent).toContain(`const`)
  })
})

describe(`接入样式面板和复制`, () => {
  it(`theme store 持久化两个设置，高亮主题用推算后的结果，恢复默认时一并重置`, () => {
    const store = read(`apps/web/src/stores/theme.ts`)
    expect(store).toMatch(/store\.reactive<CodeBlockFrame>\(`codeBlockFrame`/)
    expect(store).toMatch(/store\.reactive<CodeBlockTone>\(`codeBlockTone`/)
    expect(store).toContain(`resolveEffectiveCodeBlockThemeUrl(`)
    expect(store).toContain(`codeBlockFrame.value = defaultStyleConfig.codeBlockFrame`)
    expect(store).toContain(`codeBlockTone.value = defaultStyleConfig.codeBlockTone`)
  })

  it(`渲染 store 把外框传给渲染器`, () => {
    expect(read(`apps/web/src/stores/render.ts`)).toContain(`codeBlockFrame: themeStore.codeBlockFrame`)
  })

  it(`复制到公众号时顶栏元素的样式也被固化`, () => {
    const utils = read(`apps/web/src/utils/index.ts`)
    expect(utils).toContain(`.code__bar`)
  })
})

describe(`后建的渲染器不能盖掉主渲染器的选项`, () => {
  // marked 是全局单例，主题缩略图会再建一个渲染器；之后样式面板里的开关必须仍然生效
  it(`主渲染器 reset 之后，即使又建了别的渲染器，外框、行号、语言标注仍按主渲染器的选项渲染`, () => {
    const main = initRenderer({})
    initRenderer({})

    main.reset({ codeBlockFrame: `mac`, isShowCodeLanguage: true, isShowLineNumber: true })
    const html = renderMarkdown(TS, main).html

    expect(html).toContain(`code__bar`)
    expect(html).toContain(`line-numbers`)
    expect(dots(html)).toBe(3)
  })
})

describe(`冷门语言后加载高亮时保持外框内边距`, () => {
  it(`带外框的代码块重新高亮后仍有内边距层，不带外框的保持原样`, async () => {
    // 渲染器模块已经注册好常用语言，直接用它导出的 hljs
    const { hljs, highlightCodeBlock } = await import(`@mobi/core`)

    const framed = parse(`<pre class="code__frame"><code data-raw-code="a = 1" data-show-line-number="false"></code></pre>`)
    highlightCodeBlock(framed.querySelector(`code`)!, `plaintext`, hljs)
    // 渲染时空格会换成不换行空格，这里只比文字
    expect(framed.querySelector(`code > .code__body`)!.textContent!.replace(/\u00A0/g, ` `)).toBe(`a = 1`)

    const bare = parse(`<pre><code data-raw-code="a = 1" data-show-line-number="false"></code></pre>`)
    highlightCodeBlock(bare.querySelector(`code`)!, `plaintext`, hljs)
    expect(bare.querySelector(`.code__body`)).toBeNull()
  })
})
