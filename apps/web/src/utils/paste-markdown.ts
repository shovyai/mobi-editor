import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'

// 带这些标签才算「有结构」，值得转成 Markdown；
// 只有 div/span/p 加样式的 HTML（IDE、终端复制）交回默认的纯文本粘贴
const SEMANTIC_SELECTOR = `h1,h2,h3,h4,h5,h6,strong,b,em,i,del,s,a,ul,ol,table,blockquote,pre,img`

const SAFE_LINK = /^(?:https?:|mailto:|tel:|[/#?.]|[^:]*$)/iu
const SAFE_IMAGE = /^https?:/iu
const BLOCK_SELECTOR = `div,p,section,article,header,footer,figure,figcaption,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,table,tr,td,th`
const MISSING_IMAGE_ATTR = `data-mobi-missing-src`

let service: TurndownService | null = null

function getService() {
  if (service)
    return service

  const td = new TurndownService({
    headingStyle: `atx`,
    bulletListMarker: `-`,
    codeBlockStyle: `fenced`,
    emDelimiter: `*`,
    strongDelimiter: `**`,
    hr: `---`,
  })
  td.use(gfm)

  // 默认输出 "-   item"（三个空格），改成 "- item" / "1. item"，嵌套按前缀宽度缩进
  td.addRule(`listItem`, {
    filter: `li`,
    replacement(content, node, options) {
      const parent = node.parentNode as HTMLElement
      let prefix = `${options.bulletListMarker} `
      if (parent.nodeName === `OL`) {
        const start = Number(parent.getAttribute(`start`)) || 1
        prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `
      }
      const body = content
        .replace(/^\n+/u, ``)
        .replace(/\n+$/u, `\n`)
        .replace(/^(\[[ x]\])\s+/u, `$1 `)
        .replace(/\n/gu, `\n${` `.repeat(prefix.length)}`)
      return prefix + body + (node.nextSibling && !body.endsWith(`\n`) ? `\n` : ``)
    },
  })

  // 没有可用地址的图片（Notion 的 attachment: 引用、本地文件、base64）：默认规则会直接吞掉，
  // 这里留一个空图片占位，用户才知道原文哪里有图、要自己补
  td.addRule(`missingImage`, {
    filter: node => node.nodeName === `IMG` && node.hasAttribute(MISSING_IMAGE_ATTR),
    replacement: (_content, node) => `![${(node as HTMLElement).getAttribute(`alt`) ?? ``}]()`,
  })

  // GFM 插件输出单波浪线 "~x~"，统一成编辑器里常见的 "~~x~~"
  td.addRule(`strikethrough`, {
    filter: [`del`, `s`, `strike`] as TurndownService.Filter,
    replacement: content => `~~${content}~~`,
  })

  // 单元格里的竖线要转义，否则会被当作列分隔
  td.addRule(`tableCell`, {
    filter: [`th`, `td`] as TurndownService.Filter,
    replacement: (content, node) => {
      const first = Array.prototype.indexOf.call(node.parentNode?.childNodes, node) === 0
      return `${first ? `| ` : ` `}${content.replace(/\|/gu, `\\|`)} |`
    },
  })

  service = td
  return td
}

function wrap(el: Element, tag: string) {
  const outer = el.ownerDocument.createElement(tag)
  while (el.firstChild)
    outer.appendChild(el.firstChild)
  el.appendChild(outer)
}

// Google Docs / Word 用 style 表示加粗斜体删除线，还把整篇包在 font-weight:normal 的 <b> 里
function normalizeInlineStyles(root: Element) {
  for (const el of root.querySelectorAll<HTMLElement>(`b,strong`)) {
    if (/font-weight\s*:\s*(?:normal|[1-4]00)\b/iu.test(el.getAttribute(`style`) ?? ``))
      el.replaceWith(...el.childNodes)
  }
  for (const el of root.querySelectorAll<HTMLElement>(`span,font,p,div,td,th,li`)) {
    const style = el.getAttribute(`style`) ?? ``
    if (!style)
      continue
    const weight = /font-weight\s*:\s*(?:bold|bolder|[6-9]00)\b/iu.test(style)
    const italic = /font-style\s*:\s*italic/iu.test(style)
    const strike = /text-decoration[^;]*line-through/iu.test(style)
    if (el.nodeName !== `SPAN` && el.nodeName !== `FONT`)
      continue // 块级元素上的样式多是整块继承，不当作行内强调
    if (strike)
      wrap(el, `del`)
    if (italic)
      wrap(el, `em`)
    if (weight)
      wrap(el, `strong`)
  }
}

// 标题本身就是强调，里面再套 ** 只会得到 "## **标题**"
function unwrapHeadingEmphasis(root: Element) {
  for (const bold of root.querySelectorAll(`h1,h2,h3,h4,h5,h6`)) {
    for (const el of bold.querySelectorAll(`strong,b`))
      el.replaceWith(...el.childNodes)
  }
}

// 懒加载的图片把真实地址放在这些属性里，src 只是一张占位图（base64 或 1x1 gif）
const LAZY_SRC_ATTRS = [`data-src`, `data-original`, `data-lazy-src`, `data-lazyload`, `data-actualsrc`, `data-echo`, `data-url`]

function toHttpUrl(value: string | null | undefined) {
  const url = (value ?? ``).trim()
  if (url.startsWith(`//`))
    return `https:${url}`
  return SAFE_IMAGE.test(url) ? url : null
}

function firstSrcsetUrl(srcset: string | null | undefined) {
  return toHttpUrl((srcset ?? ``).split(`,`)[0]?.trim().split(/\s+/u)[0])
}

/** 图片的真实地址：懒加载属性优先，其次 src、srcset，最后是 picture 里的 source；都没有就返回 null */
function resolveImageSrc(img: Element) {
  for (const name of LAZY_SRC_ATTRS) {
    const url = toHttpUrl(img.getAttribute(name))
    if (url)
      return url
  }
  const picture = img.parentElement?.nodeName === `PICTURE` ? img.parentElement : null
  return toHttpUrl(img.getAttribute(`src`))
    ?? firstSrcsetUrl(img.getAttribute(`srcset`))
    ?? firstSrcsetUrl(picture?.querySelector(`source[srcset]`)?.getAttribute(`srcset`))
}

const MISSING_IMAGE_ALT = `需要重新插入图片`
const FILENAME_LIKE_ALT = /\.(?:png|jpe?g|gif|webp|svg|bmp|heic|avif)$|^(?:image|img|图片|截图)[\s_-]*\d*$/iu

/** 占位图片的 alt：写明「需要重新插入图片」，原说明文字（不是文件名时）接在后面 */
function missingImageAlt(alt: string | null) {
  const text = (alt ?? ``).replace(/\s+/gu, ` `).trim()
  return !text || FILENAME_LIKE_ALT.test(text) ? MISSING_IMAGE_ALT : `${MISSING_IMAGE_ALT}：${text}`
}

function markMissingImage(img: Element) {
  img.removeAttribute(`src`)
  img.removeAttribute(`srcset`)
  img.setAttribute(`alt`, missingImageAlt(img.getAttribute(`alt`)))
  img.setAttribute(MISSING_IMAGE_ATTR, ``)
}

function declaredSize(el: Element) {
  const read = (name: string) => Number.parseFloat(el.getAttribute(name) ?? ``)
  const sizes = [read(`width`), read(`height`)].filter(n => Number.isFinite(n))
  return sizes.length ? Math.max(...sizes) : null
}

function sanitize(root: Element) {
  // 较大的内嵌 svg / canvas 是「用代码画出来的图」，没法带走，按缺图处理；小的是图标，直接去掉
  for (const el of root.querySelectorAll(`svg,canvas`)) {
    if (!el.isConnected)
      continue
    const size = declaredSize(el)
    if (size !== null && size >= 64) {
      const img = el.ownerDocument.createElement(`img`)
      markMissingImage(img)
      el.replaceWith(img)
    }
    else {
      el.remove()
    }
  }
  for (const el of root.querySelectorAll(`script,style,meta,link,title,head,noscript,iframe,object,embed,video,audio`))
    el.remove()

  for (const a of root.querySelectorAll(`a`)) {
    const href = (a.getAttribute(`href`) ?? ``).trim()
    if (!href || !SAFE_LINK.test(href)) {
      a.replaceWith(...a.childNodes)
      continue
    }
    // 链接里套块级元素（作者名片、卡片）会让 Markdown 的 [ 和 ](地址) 被换行拆开，先压成行内
    for (const block of a.querySelectorAll(BLOCK_SELECTOR)) {
      block.before(` `)
      block.after(` `)
      block.replaceWith(...block.childNodes)
    }
    // 只包着空白或已被去掉的内容（头像等）的链接没有意义，留下来只会是 [](地址)
    if (!(a.textContent ?? ``).trim() && !a.querySelector(`img`))
      a.remove()
  }
  // 有说明、没有图片的 figure：图片没有被序列化进剪贴板（百家号等），说明文字留作空图片的 alt
  for (const figure of root.querySelectorAll(`figure`)) {
    const caption = figure.querySelector(`figcaption`)
    if (!caption || figure.querySelector(`img,picture,svg,video,canvas,iframe`))
      continue
    const img = figure.ownerDocument.createElement(`img`)
    img.setAttribute(`alt`, (caption.textContent ?? ``).replace(/\s+/gu, ` `).trim())
    figure.replaceWith(img)
  }
  for (const img of root.querySelectorAll(`img`)) {
    // 行内表情图（Notion、飞书、Slack 等）用它的 alt 文字（就是那个 emoji）代替
    const alt = (img.getAttribute(`alt`) ?? ``).trim()
    if (alt && /emoji/iu.test(img.getAttribute(`class`) ?? ``)) {
      img.replaceWith(img.ownerDocument.createTextNode(alt))
      continue
    }
    // 1x1 追踪像素、占位间隔图，不是内容
    const size = declaredSize(img)
    if (size !== null && size <= 2)
      img.remove()
  }
  for (const img of root.querySelectorAll(`img`)) {
    const src = resolveImageSrc(img)
    if (src) {
      img.setAttribute(`src`, src)
      continue
    }
    if (!img.hasAttribute(MISSING_IMAGE_ATTR))
      markMissingImage(img)
  }
}

// GFM 表格要求「首行是表头、结构是 table > thead + tbody」。飞书的表格在 tbody 前带 colgroup、
// 首行是 th 却不在 thead 里，网页表格常常没有 th，这些在转换器眼里都不是表格，会整段留成 HTML。
// 这里把每张表重建成标准结构；单元格里不能有换行，嵌套的表只能压平成文字
function normalizeTables(root: Element) {
  const doc = root.ownerDocument
  for (const table of root.querySelectorAll(`table`)) {
    if (table.parentElement?.closest(`td,th`)) {
      const text = [...table.querySelectorAll(`td,th`)].map(cell => (cell.textContent ?? ``).replace(/\s+/gu, ` `).trim())
      table.replaceWith(doc.createTextNode(text.filter(Boolean).join(` `)))
      continue
    }
    const rows = [...table.querySelectorAll(`tr`)].filter(row => row.closest(`table`) === table)
    if (rows.length === 0) {
      table.remove()
      continue
    }
    for (const cell of table.querySelectorAll(`td,th`)) {
      for (const br of cell.querySelectorAll(`br`))
        br.replaceWith(` `)
      for (const block of cell.querySelectorAll(`p,div,li`)) {
        block.before(` `)
        block.after(` `)
        block.replaceWith(...block.childNodes)
      }
    }
    const thead = doc.createElement(`thead`)
    const tbody = doc.createElement(`tbody`)
    rows.forEach((row, index) => {
      if (index === 0) {
        for (const cell of row.querySelectorAll(`td`)) {
          const th = doc.createElement(`th`)
          th.append(...cell.childNodes)
          cell.replaceWith(th)
        }
        // 表头本来就是粗体，再套一层 ** 没有意义
        for (const bold of row.querySelectorAll(`strong,b`))
          bold.replaceWith(...bold.childNodes)
      }
      (index === 0 ? thead : tbody).append(row)
    })
    table.replaceChildren(thead, ...(tbody.childElementCount ? [tbody] : []))
  }
}

function tidy(markdown: string) {
  return markdown
    .replace(/\xA0/gu, ` `)
    .replace(/\n{3,}/gu, `\n\n`)
    .trim()
}

export interface PastedMarkdown {
  markdown: string
  /** 来源没有给出可用地址、没能带过来的图片张数 */
  skippedImages: number
}

/**
 * 把剪贴板里的 text/html 转成 Markdown。
 * 没有语义结构（只是带样式的纯文本）、转换失败或结果为空时返回 null，调用方应回退到默认粘贴。
 */
export function pastedHtmlToMarkdownDetailed(html: string): PastedMarkdown | null {
  if (!html.trim())
    return null
  try {
    const body = new DOMParser().parseFromString(html, `text/html`).body
    normalizeInlineStyles(body)
    sanitize(body)
    unwrapHeadingEmphasis(body)
    if (!body.querySelector(SEMANTIC_SELECTOR))
      return null
    const skippedImages = body.querySelectorAll(`img[${MISSING_IMAGE_ATTR}]`).length
    normalizeTables(body)
    const markdown = tidy(getService().turndown(body))
    return markdown ? { markdown, skippedImages } : null
  }
  catch (error) {
    console.error(`富文本转 Markdown 失败`, error)
    return null
  }
}

export function pastedHtmlToMarkdown(html: string): string | null {
  return pastedHtmlToMarkdownDetailed(html)?.markdown ?? null
}

/** 光标前的文本是否停在未闭合的围栏代码块里（代码块内粘贴富文本应保持原文） */
export function isInsideCodeFence(textBeforeCursor: string): boolean {
  let fence: string | null = null
  for (const line of textBeforeCursor.split(`\n`)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1]
    if (!marker)
      continue
    if (!fence)
      fence = marker
    else if (marker[0] === fence[0] && marker.length >= fence.length)
      fence = null
  }
  return fence !== null
}
