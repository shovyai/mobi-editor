import type { IOpts, RendererAPI } from '@mobi/shared/types'
import type { ReadTimeResults } from '@mobi/shared/utils/readingTime'
import type { RendererObject, Token, Tokens } from 'marked'
import readingTime from '@mobi/shared/utils/readingTime'
import frontMatter from 'front-matter'
import hljs from 'highlight.js/lib/core'
import { Marked } from 'marked'
import {
  markedAlert,
  markedFootnotes,
  markedInfographic,
  markedMarkup,
  markedMermaid,
  markedPlantUML,
  markedRuby,
  markedSlider,
  markedToc,
  MDKatex,
} from '../extensions'
import { escapeHtml } from '../utils/basicHelpers'
import { CODE_FRAME_CODE_STYLE, codeFrameBar, codeFrameBody, codeFramePreStyle, isFramed } from '../utils/codeBlockFrame'
import { hasOwnOrdinal } from '../utils/heading-ordinal'
import { resolveImageCaption } from '../utils/image-caption'
import { COMMON_LANGUAGES, highlightAndFormatCode } from '../utils/languages'
import { sanitizeMarkdownHtml } from '../utils/sanitizeMarkdownHtml'

Object.entries(COMMON_LANGUAGES).forEach(([name, lang]) => {
  hljs.registerLanguage(name, lang)
})

export { hljs }

const UNDERSCORE_REGEX = /_/g
const HEADING_TAG_REGEX = /^h\d$/
const PARAGRAPH_WRAPPER_REGEX = /^<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/
const MP_WEIXIN_LINK_REGEX = /^https?:\/\/mp\.weixin\.qq\.com/

function buildAddition(): string {
  return `
    <style>
      .preview-wrapper pre::before {
        position: absolute;
        top: 0;
        right: 0;
        color: #ccc;
        text-align: center;
        font-size: 0.8em;
        padding: 5px 10px 0;
        line-height: 15px;
        height: 15px;
        font-weight: 600;
      }
    </style>
  `
}

function buildFootnoteArray(footnotes: [number, string, string][]): string {
  return footnotes
    .map(([index, title, link]) =>
      link === title
        ? `<code style="font-size: 90%; opacity: 0.6;">[${index}]</code>: <i style="word-break: break-all">${escapeHtml(title)}</i><br/>`
        : `<code style="font-size: 90%; opacity: 0.6;">[${index}]</code> ${escapeHtml(title)}: <i style="word-break: break-all">${escapeHtml(link)}</i><br/>`,
    )
    .join(`\n`)
}

/**
 * 代码块顶栏。以前放的是三个 macOS 窗口圆点，纯装饰，读者看不出任何信息。
 * 换成语言名：占同样的位置，但能告诉读者这段是什么语言。
 *
 * 颜色用 inherit：25 套主题的代码块底色差得很远（有纯黑也有浅米），
 * 而 hljs 主题一定会给 pre 设一个在自己底色上可读的前景色，跟着它走就不会踩到看不清的组合。
 */
const UNLABELED_LANGUAGES = new Set([`plaintext`, `text`, `txt`, `plain`])

/** 代码块上要显示的语言名；没写语言或是纯文本时为空 */
function codeBlockLabel(langText: string, language: { name?: string } | undefined): string {
  // 判空要看围栏上写的原文，不能看解析后的显示名：
  // hljs 把 plaintext 的 name 定义成 "Plain text"，拿它去比对会漏掉
  if (!langText || UNLABELED_LANGUAGES.has(langText.toLowerCase())) {
    return ``
  }
  return language?.name || langText
}

function codeBlockHeader(langText: string, language: { name?: string } | undefined): string {
  const label = codeBlockLabel(langText, language)
  if (!label) {
    return ``
  }

  const style = `padding: 10px 14px 0; font-size: 12px; letter-spacing: 0.08em; color: inherit; opacity: 0.5;`
  return `<span class="mac-sign" style="${style}">${escapeHtml(label)}</span>`
}

interface ParseResult {
  yamlData: Record<string, any>
  markdownContent: string
  readingTime: ReadTimeResults
}

function parseFrontMatterAndContent(markdownText: string): ParseResult {
  try {
    const parsed = frontMatter(markdownText)
    const yamlData = parsed.attributes
    const markdownContent = parsed.body

    const readingTimeResult = readingTime(markdownContent)

    return {
      yamlData: yamlData as Record<string, any>,
      markdownContent,
      readingTime: readingTimeResult,
    }
  }
  catch (error) {
    console.error(`Error parsing front-matter:`, error)
    return {
      yamlData: {},
      markdownContent: markdownText,
      readingTime: readingTime(markdownText),
    }
  }
}

export function initRenderer(initialOpts: IOpts = {}): RendererAPI {
  const markedInstance = new Marked({ breaks: true })
  const opts = { ...initialOpts }
  let diagrams: Map<string, string> | undefined

  function protectDiagram(html: string): string {
    if (!diagrams) {
      return html
    }

    const nonce = crypto.getRandomValues(new Uint32Array(4)).join(`-`)
    diagrams.set(nonce, html)
    return `<span data-md-diagram="${nonce}"></span>`
  }

  function parse(markdown: string): string {
    const currentDiagrams = new Map<string, string>()
    diagrams = currentDiagrams
    try {
      return sanitizeMarkdownHtml(markedInstance.parse(markdown) as string, currentDiagrams)
    }
    finally {
      diagrams = undefined
    }
  }

  const footnotes: [number, string, string][] = []
  let footnoteIndex: number = 0
  const listOrderedStack: boolean[] = []
  const listCounters: number[] = []
  const sourceOrdinals = new Map<string, number>()
  let sourceBlockDepth = 0

  function getOpts(): IOpts {
    return opts
  }

  /**
   * 生成带 CSS 类的内容（新主题系统）
   * @param styleLabel CSS 类名标识
   * @param content 内容
   * @param tagName HTML 标签名（可选）
   */
  function styledContent(styleLabel: string, content: string, tagName?: string, attrs = ``): string {
    const tag = tagName ?? styleLabel
    const className = `${styleLabel.replace(UNDERSCORE_REGEX, `-`)}`
    const headingAttr = HEADING_TAG_REGEX.test(tag) ? ` data-heading="true"` : ``
    return `<${tag} class="${className}"${headingAttr}${attrs}>${content}</${tag}>`
  }

  /**
   * 摘掉任务项里的 checkbox token。紧凑列表里它是第一层子 token，松散列表（项间有空行）里
   * 它嵌在段落 token 里，所以要往下找。只下探 tokens，不进 items：嵌套的子列表由它们自己的 listitem 处理。
   */
  function withoutCheckbox(tokens: Token[]): Token[] {
    return tokens
      .filter(child => child.type !== `checkbox`)
      .map(child => (`tokens` in child && Array.isArray(child.tokens)) ? { ...child, tokens: withoutCheckbox(child.tokens) } as Token : child)
  }

  /** 表格列写了 :---: / ---: 才输出对齐，没写的列交给主题 */
  function cellAlignAttr(align: Tokens.TableCell['align']): string {
    return align ? ` style="text-align: ${align}"` : ``
  }

  function buildSourceAttrs(kind: string) {
    if (sourceBlockDepth > 0) {
      return ``
    }
    const ordinal = (sourceOrdinals.get(kind) ?? 0) + 1
    sourceOrdinals.set(kind, ordinal)
    return ` data-src-kind="${kind}" data-src-ordinal="${ordinal}"`
  }

  function addFootnote(title: string, link: string): number {
    // 检查是否已经存在相同的链接
    const existingFootnote = footnotes.find(([, , existingLink]) => existingLink === link)
    if (existingFootnote) {
      return existingFootnote[0] // 返回已存在的脚注索引
    }

    // 如果不存在，创建新的脚注
    footnotes.push([++footnoteIndex, title, link])
    return footnoteIndex
  }

  function reset(newOpts: Partial<IOpts>): void {
    footnotes.length = 0
    footnoteIndex = 0
    sourceOrdinals.clear()
    sourceBlockDepth = 0
    setOptions(newOpts)
  }

  function setOptions(newOpts: Partial<IOpts>): void {
    Object.assign(opts, newOpts)
  }

  function buildReadingTime(readingTime: ReadTimeResults): string {
    if (!opts.countStatus) {
      return ``
    }
    if (!readingTime.words) {
      return ``
    }
    return `
      <blockquote class="md-blockquote">
        <p class="md-blockquote-p">字数 ${readingTime?.words}，阅读大约需 ${Math.ceil(readingTime?.minutes)} 分钟</p>
      </blockquote>
    `
  }

  const buildFootnotes = () => {
    if (!footnotes.length) {
      return ``
    }

    return (
      styledContent(`h4`, `引用链接`)
      + styledContent(`footnotes`, buildFootnoteArray(footnotes), `p`)
    )
  }

  const renderer: RendererObject = {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return text.replace(/<img\b[^>]*\sdata-mobi-caption="([^"]*)"[^>]*>/giu, (image, encoded: string) => {
        let caption: string
        try { caption = decodeURIComponent(encoded) }
        catch { return image }
        return `<figure>${image}${caption ? styledContent(`figcaption`, escapeHtml(caption)) : ``}</figure>`
      })
    },
    heading({ tokens, depth }: Tokens.Heading) {
      const text = this.parser.parseInline(tokens)
      const tag = `h${depth}`
      // 标题自己已经写了「一、」「1.」之类的序号：打个标记，让主题的自动编号让位，免得出现两个序号
      const ordinalAttr = hasOwnOrdinal(text) ? ` data-ordinal="true"` : ``
      return styledContent(tag, text, undefined, `${buildSourceAttrs(`heading-${depth}`)}${ordinalAttr}`)
    },

    paragraph({ tokens }: Tokens.Paragraph): string {
      const text = this.parser.parseInline(tokens)
      const isFigureImage = text.includes(`<figure`) && text.includes(`<img`)
      const isEmpty = text.trim() === ``
      if (isFigureImage) {
        const attrs = buildSourceAttrs(`image`)
        return attrs ? text.replace(`<figure`, `<figure${attrs}`) : text
      }
      if (isEmpty) {
        return text
      }
      return styledContent(`p`, text, undefined, buildSourceAttrs(`paragraph`))
    },

    blockquote({ tokens }: Tokens.Blockquote): string {
      const attrs = buildSourceAttrs(`quote`)
      sourceBlockDepth += 1
      try {
        const text = this.parser.parse(tokens)
        return styledContent(`blockquote`, text, undefined, attrs)
      }
      finally {
        sourceBlockDepth -= 1
      }
    },

    code({ text, lang = `` }: Tokens.Code): string {
      const langText = lang.split(` `)[0]
      const isLanguageRegistered = hljs.getLanguage(langText)
      const language = isLanguageRegistered ? langText : `plaintext`

      const highlighted = highlightAndFormatCode(text, language, hljs, !!opts.isShowLineNumber)

      // 如果语言未注册，添加 data-language-pending 属性和原始代码文本用于后续动态加载
      let pendingAttr = ``
      if (!isLanguageRegistered && langText !== `plaintext`) {
        const escapedText = escapeHtml(text)
        pendingAttr = ` data-language-pending="${escapeHtml(langText)}" data-raw-code="${escapedText}" data-show-line-number="${opts.isShowLineNumber}"`
      }

      const frame = opts.codeBlockFrame
      if (isFramed(frame)) {
        const label = opts.isShowCodeLanguage ? codeBlockLabel(langText, isLanguageRegistered || undefined) : ``
        const bar = codeFrameBar(frame, label ? escapeHtml(label) : ``)
        const framedCode = `<code class="language-${escapeHtml(lang)}"${pendingAttr} style="${CODE_FRAME_CODE_STYLE}">${codeFrameBody(highlighted, !!opts.isShowLineNumber)}</code>`
        return `<pre class="hljs code__pre code__frame code__frame--${frame}" style="${codeFramePreStyle(frame)}"${buildSourceAttrs(`code`)}>${bar}${framedCode}</pre>`
      }

      const span = codeBlockHeader(langText, isLanguageRegistered || undefined)
      const code = `<code class="language-${escapeHtml(lang)}"${pendingAttr}>${highlighted}</code>`

      return `<pre class="hljs code__pre"${buildSourceAttrs(`code`)}>${span}${code}</pre>`
    },

    codespan({ text }: Tokens.Codespan): string {
      const escapedText = escapeHtml(text)
      return styledContent(`codespan`, escapedText, `code`)
    },

    list({ ordered, items, start = 1 }: Tokens.List) {
      const attrs = buildSourceAttrs(ordered ? `list-ol` : `list-ul`)
      sourceBlockDepth += 1
      listOrderedStack.push(ordered)
      listCounters.push(Number(start))

      try {
        const html = items
          .map(item => this.listitem(item))
          .join(``)

        return styledContent(
          ordered ? `ol` : `ul`,
          html,
          undefined,
          attrs,
        )
      }
      finally {
        listOrderedStack.pop()
        listCounters.pop()
        sourceBlockDepth -= 1
      }
    },

    // 2. listitem：从栈顶取 ordered + counter，计算 prefix 并自增
    listitem(token: Tokens.ListItem) {
      const ordered = listOrderedStack[listOrderedStack.length - 1]
      const idx = listCounters[listCounters.length - 1]!

      // 准备下一个
      listCounters[listCounters.length - 1] = idx + 1

      // 任务项用 ☑ / ☐ 代替圆点或序号。marked 会把 [x] 解析成 <input>，公众号会过滤表单控件，
      // 粘贴后已完成和未完成长得一样，所以勾选状态写成文字符号，并把 checkbox token 摘掉。
      let prefix = ordered ? `${idx}. ` : `• `
      if (token.task)
        prefix = token.checked ? `☑ ` : `☐ `
      const tokens = token.task ? withoutCheckbox(token.tokens) : token.tokens

      // 渲染内容：优先 inline，fallback 去掉 <p> 包裹
      let content: string
      try {
        content = this.parser.parseInline(tokens)
      }
      catch {
        content = this.parser
          .parse(tokens)
          .replace(PARAGRAPH_WRAPPER_REGEX, `$1`)
      }

      // 序号 / 圆点包一层 span：实测 li::marker 的样式进不了剪贴板（juice 的
      // inlinePseudoElements 只处理 ::before/::after），而 <ul> 的原生 marker 又会
      // 和这里的字面前缀在公众号里叠成两个点。写成真实节点后主题才能给它上色。
      return styledContent(
        `listitem`,
        `<span class="listitem-marker">${prefix}</span>${content}`,
        `li`,
      )
    },

    image({ href, title, text, raw }: Tokens.Image): string {
      const newText = resolveImageCaption(opts.legend ?? ``, text, title, href, raw)
      const subText = newText ? styledContent(`figcaption`, escapeHtml(newText)) : ``
      const titleAttr = title != null ? ` title="${escapeHtml(title)}"` : ``
      return `<figure><img src="${escapeHtml(href)}"${titleAttr} alt="${escapeHtml(text)}"/>${subText}</figure>`
    },

    link({ href, title, text, tokens }: Tokens.Link): string {
      const parsedText = this.parser.parseInline(tokens)
      if (MP_WEIXIN_LINK_REGEX.test(href)) {
        return `<a href="${escapeHtml(href)}" title="${escapeHtml(title || text)}">${parsedText}</a>`
      }
      if (href === text) {
        return parsedText
      }
      if (opts.citeStatus) {
        const ref = addFootnote(title || text, href)
        return `<a href="${escapeHtml(href)}" title="${escapeHtml(title || text)}">${parsedText}<sup>[${ref}]</sup></a>`
      }
      return `<a href="${escapeHtml(href)}" title="${escapeHtml(title || text)}">${parsedText}</a>`
    },

    strong({ tokens }: Tokens.Strong): string {
      return styledContent(`strong`, this.parser.parseInline(tokens))
    },

    em({ tokens }: Tokens.Em): string {
      return styledContent(`em`, this.parser.parseInline(tokens))
    },

    table({ header, rows }: Tokens.Table): string {
      const headerRow = header
        .map((cell) => {
          const text = this.parser.parseInline(cell.tokens)
          return styledContent(`th`, text, undefined, cellAlignAttr(cell.align))
        })
        .join(``)
      const body = rows
        .map((row) => {
          const rowContent = row
            .map(cell => this.tablecell(cell))
            .join(``)
          return styledContent(`tr`, rowContent)
        })
        .join(``)
      return `
        <section style="max-width: 100%; overflow: auto"${buildSourceAttrs(`table`)}>
          <table class="preview-table">
            <thead>${headerRow}</thead>
            <tbody>${body}</tbody>
          </table>
        </section>
      `
    },

    tablecell(token: Tokens.TableCell): string {
      const text = this.parser.parseInline(token.tokens)
      return styledContent(`td`, text, undefined, cellAlignAttr(token.align))
    },

    hr(token: Tokens.Hr): string {
      const raw = token.raw.trim()
      let variant = `dash`
      if (raw.includes(`*`)) {
        variant = `star`
      }
      else if (raw.includes(`_`)) {
        variant = `underscore`
      }
      return `<hr class="hr hr-${variant}"${buildSourceAttrs(`divider`)}>`
    },
  }

  markedInstance.use({ renderer })
  // 新主题系统：扩展不再需要 styles 参数
  markedInstance.use(markedMarkup())
  markedInstance.use(markedToc())
  markedInstance.use(markedSlider())
  markedInstance.use(markedAlert({}))
  markedInstance.use(MDKatex({ nonStandard: true }, true))
  markedInstance.use(markedFootnotes())
  markedInstance.use(markedMermaid(protectDiagram))
  markedInstance.use(markedPlantUML({
    inlineSvg: true, // 启用SVG内嵌，适用于微信公众号
  }))
  markedInstance.use(markedInfographic({ getThemeMode: () => opts.themeMode }, protectDiagram))
  markedInstance.use(markedRuby())

  return {
    parse,
    buildAddition,
    buildFootnotes,
    setOptions,
    reset,
    parseFrontMatterAndContent,
    buildReadingTime,
    createContainer(content: string) {
      return styledContent(`container`, content, `section`)
    },
    getOpts,
  }
}
