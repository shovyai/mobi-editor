/**
 * 公众号「line-height-overlapping」检测的复现。
 *
 * 依据：公众号编辑器粘贴时调用的 verifyArticleStructure（@tencent/verify-article-structure@0.2.16）。
 * 这里按读到的行为重写，没有拷贝它的代码。它在 handlePaste 里拿剪贴板 text/html 跑两条规则：
 *
 * - 兜底规则（文案以「（实测）」结尾）：沙箱里所有 p/div/section/h1-6/li/td/a 中，
 *   带非空直属文本节点的元素，只在第一档宽度 585px 量一次。
 * - 行内候选规则：先把内容切成段落，段落 outerHTML 命中关键字才检查；
 *   对段落做广度优先遍历，最后一个带文字的元素（任何标签）当候选，
 *   585 / 677 / 375 三档都量，任一档重叠就报。
 *
 * 两条规则共用一个判定：line-height 为 0，或 Range 矩形数 >= 2 且
 * Range 包围盒高度 / 矩形数 < 字号 * 0.95。
 *
 * 切段落按 dr() 在默认选项下的行为实现（getSpan / getNestedStructure /
 * ignoreFlexChildren / ignoreNotWriteableChildren 都视为关闭）。
 * handlePaste 实际传的选项不在这个包里，未核实。
 *
 * 下面的函数会被 toString() 注入到测量页面里执行，所以每个函数只能引用
 * 自己内部的常量和本文件里同样被注入的函数。
 */

export const SCREEN_WIDTHS = [585, 677, 375]

export function isMarkNode(node) {
  const tag = (node.tagName || ``).toLowerCase()
  if (tag === `mpchecktext` || tag === `mptmpchecktext` || tag === `mp-pay-preview-filter`)
    return true
  return /^_baidu_bookmark_/i.test(node.id || ``)
}

export function splitParagraphs(root) {
  const blockTags = [`P`, `DIV`, `SECTION`, `LI`, `H1`, `H2`, `H3`, `H4`, `H5`, `H6`, `TABLE`, `WX-VIEW`]
  const wholeClasses = [`js_product_container`, `js_blockquote_wrap`]
  const hasBlockChild = node => Array.from(node.children).some(child => blockTags.includes(child.tagName))
  const keepWhole = (node) => {
    const className = node.getAttribute(`class`) || ``
    return wholeClasses.some(name => className.includes(name)) || node.tagName === `BLOCKQUOTE`
  }
  const paragraphs = []
  for (const child of Array.from(root.children)) {
    if (isMarkNode(child))
      continue
    if (hasBlockChild(child) && !keepWhole(child))
      paragraphs.push(...splitParagraphs(child))
    else
      paragraphs.push(child)
  }
  return paragraphs
}

export function isEmptyParagraph(node) {
  const html = node.innerHTML.trim()
  return html === ``
    || /^(?:<br[^>]*>\s*)*$/i.test(html)
    || /^<span[^>]+\bleaf\b[^>]*>\s*(?:<br[^>]*>\s*)?<\/span>$/i.test(html)
}

export function shouldScanParagraph(node) {
  const html = (node.outerHTML || ``).replace(/<!--[\s\S]*?-->/g, ``)
  if (html && !/\b(?:font-family|caret-color|opacity|line-height|text-align|width|height|animate)\b|<pre[\s>]/i.test(html))
    return false
  return !isEmptyParagraph(node)
}

export function pickInlineCandidate(paragraph) {
  let candidate = null
  const queue = [paragraph]
  while (queue.length) {
    const node = queue.shift()
    const tag = (node.tagName || ``).toLowerCase()
    const text = (node.textContent || ``).replace(/\u200B/g, ``).replace(/\s+/g, ``)
    if (tag !== `svg` && text)
      candidate = node
    queue.push(...Array.from(node.children || []))
  }
  return candidate
}

export function collectDirectTextCandidates(container) {
  const tags = new Set([`p`, `div`, `section`, `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, `li`, `td`, `a`])
  return Array.from(container.querySelectorAll(`*`)).filter((node) => {
    if (!tags.has(node.tagName.toLowerCase()))
      return false
    const ownsText = Array.from(node.childNodes).some(child => child.nodeType === 3 && child.textContent.trim().length > 0)
    return ownsText && (node.textContent || ``).trim().replace(/\s+/g, ` `).length > 0
  })
}

export function judgeOverlap({ fontSize, lineHeight, rectCount, height }) {
  if (Number.isFinite(lineHeight) && lineHeight === 0)
    return true
  if (rectCount >= 2)
    return height / rectCount < fontSize * 0.95
  return false
}

export function measureOverlap(node) {
  const style = window.getComputedStyle(node)
  const fontSize = Number.parseFloat(style.fontSize)
  const lineHeight = style.lineHeight === `normal` ? fontSize * 1.2 : Number.parseFloat(style.lineHeight)
  const range = document.createRange()
  range.selectNodeContents(node)
  const rects = Array.from(range.getClientRects()).filter(rect => rect.height > 0)
  const height = range.getBoundingClientRect().height
  const visualLineCount = new Set(rects.map(rect => Math.round(rect.top))).size
  return {
    fontSize,
    lineHeight,
    rectCount: rects.length,
    height,
    avg: rects.length ? height / rects.length : null,
    visualLineCount,
    overlapping: judgeOverlap({ fontSize, lineHeight, rectCount: rects.length, height }),
  }
}

/**
 * 在当前文档里搭公众号同款沙箱并测量。必须在一个干净的标准模式文档里调用，
 * 宿主文档的 body 样式就是沙箱继承到的样式（公众号页 font-size 约 14px）。
 */
export async function detectLineHeightOverlap(html, widths) {
  const sleep = ms => new Promise(done => setTimeout(done, ms))
  const preview = node => (node.textContent || ``).trim().replace(/\s+/g, ` `).slice(0, 40)

  const root = document.createElement(`div`)
  root.innerHTML = html
  const paragraphs = splitParagraphs(root)
  const inline = []
  paragraphs.forEach((paragraph, index) => {
    if (!shouldScanParagraph(paragraph))
      return
    const node = pickInlineCandidate(paragraph)
    if (!node)
      return
    node.setAttribute(`data-lh-inline`, String(index))
    inline.push({ paragraphIndex: index, tag: node.tagName.toLowerCase(), text: preview(node), widths: [] })
  })
  root.querySelectorAll(`*`).forEach((node, index) => node.setAttribute(`data-lh-probe`, String(index)))

  if (!document.getElementById(`rich-media-styles`)) {
    const style = document.createElement(`style`)
    style.id = `rich-media-styles`
    style.textContent = `.rich_media_content * { max-width: 100% !important; box-sizing: border-box !important; -webkit-box-sizing: border-box !important; word-wrap: break-word !important; }`
    document.head.appendChild(style)
  }
  const sandbox = document.createElement(`div`)
  sandbox.id = `test`
  sandbox.className = `rich_media_content`
  Object.assign(sandbox.style, {
    position: `fixed`,
    left: `-9999px`,
    top: `-9999px`,
    visibility: `hidden`,
    pointerEvents: `none`,
    zIndex: `-1`,
    boxSizing: `border-box`,
    color: `rgba(0, 0, 0, 0.9)`,
    fontSize: `var(--articleFontsize)`,
    overflow: `hidden`,
    textAlign: `justify`,
  })
  document.body.appendChild(sandbox)
  sandbox.innerHTML = root.outerHTML

  try {
    const images = Array.from(sandbox.querySelectorAll(`img`))
      .filter(image => !Number.isFinite(Number.parseFloat(image.getAttribute(`data-w`))))
    await Promise.race([
      Promise.all(images.map(image => (image.complete && image.naturalWidth !== 0)
        ? null
        : new Promise((done) => {
            image.addEventListener(`load`, done, { once: true })
            image.addEventListener(`error`, done, { once: true })
          }))),
      sleep(5000),
    ])
    sandbox.querySelectorAll(`img`).forEach((image) => {
      if (image.complete && image.naturalWidth > 0)
        return
      const candidates = [Number.parseFloat(image.style.width), Number.parseFloat(image.getAttribute(`data-w`)), Number.parseFloat(image.getAttribute(`width`))]
      const width = candidates.find(value => Number.isFinite(value) && value > 0)
      const ratio = Number.parseFloat(image.getAttribute(`data-ratio`))
      if (width) {
        image.style.width = `${width}px`
        if (Number.isFinite(ratio) && ratio > 0)
          image.style.height = `${width * ratio}px`
      }
      else {
        image.src = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'%3E%3C/svg%3E`
      }
    })

    sandbox.style.width = `${widths[0]}px`
    await sleep(100)
    const direct = collectDirectTextCandidates(sandbox).map((node) => {
      const measured = measureOverlap(node)
      return { probe: node.getAttribute(`data-lh-probe`), tag: node.tagName.toLowerCase(), text: preview(node), width: widths[0], ...measured }
    })

    for (const width of widths) {
      sandbox.style.width = `${width}px`
      await sleep(100)
      for (const item of inline) {
        const node = sandbox.querySelector(`[data-lh-inline="${item.paragraphIndex}"]`)
        item.probe = node.getAttribute(`data-lh-probe`)
        item.widths.push({ width, ...measureOverlap(node) })
      }
    }
    for (const item of inline)
      item.overlapping = item.widths.some(entry => entry.overlapping)

    return { paragraphCount: paragraphs.length, inline, direct }
  }
  finally {
    sandbox.remove()
  }
}

/** 注入测量页面用的源码：定义上面的函数，挂到 window.__wechatLineHeight。 */
export function detectorSource() {
  const functions = [
    isMarkNode,
    splitParagraphs,
    isEmptyParagraph,
    shouldScanParagraph,
    pickInlineCandidate,
    collectDirectTextCandidates,
    judgeOverlap,
    measureOverlap,
    detectLineHeightOverlap,
  ]
  return `(() => {
${functions.map(fn => fn.toString()).join(`\n`)}
window.__wechatLineHeight = (html) => detectLineHeightOverlap(html, ${JSON.stringify(SCREEN_WIDTHS)})
})()`
}
