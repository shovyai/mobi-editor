// 与公众号 0.2.16 行高兜底检测挑选的节点一致：这些标签且含直接文字。
const MEASURED_HOST_SELECTOR = `p, div, section, h1, h2, h3, h4, h5, h6, li, td, a`

function hasText(element: HTMLElement) {
  return /[^\t\n\r ]/.test(element.textContent || ``)
}

function computedLineHeight(element: HTMLElement) {
  const style = window.getComputedStyle(element)
  const fontSize = Number.parseFloat(style.fontSize)
  const raw = style.lineHeight
  if (raw === `normal`)
    return (Number.isFinite(fontSize) ? fontSize : 0) * 1.2
  const parsed = Number.parseFloat(raw)
  if (Number.isFinite(parsed))
    return parsed
  const inline = element.style.lineHeight.trim()
  if (inline === `0` || inline === `0px`)
    return 0
  return Number.NaN
}

function raiseZeroLineHeight(element: HTMLElement) {
  const fontSize = Number.parseFloat(window.getComputedStyle(element).fontSize)
  if (!Number.isFinite(fontSize) || fontSize < 12)
    element.style.fontSize = `12px`
  element.style.lineHeight = `1.2`
}

function fixZeroLineHeights(root: HTMLElement) {
  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>(`*`))]
  elements.forEach((element) => {
    if (!Number.isFinite(computedLineHeight(element)) || computedLineHeight(element) !== 0)
      return
    if (!hasText(element))
      return
    raiseZeroLineHeight(element)
  })
}

function isVisibleText(node: Node) {
  return node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``)
}

// 公众号行高兜底检测只量「含直接文字」的块，并把 Range 矩形数当行数：
// 裸文字和 <strong>/<a>/<code>/列表圆点等行内元素混排时，一行会被数成好几行而误报。
// 公众号自己的编辑器把每段文字包成 <span leaf="">，检测会跳过没有直接文字的块。
// 这里产出同样的结构：只包混排块里的裸文字，不加任何样式，排版不变。
// 「行内候选」规则还会量块里最后一个含文字的元素，它常常是 span（比如板块里「圆点 + 说明文字」的说明行），
// 所以混排的 span 也要包，否则圆点的矩形会把平均行高拉到字号 0.95 倍以下。
function wrapBareTextRuns(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`${MEASURED_HOST_SELECTOR}, span`).forEach((host) => {
    if (host.closest(`svg`) || (host.closest(`code`) && !host.classList.contains(`code__line`)))
      return
    const children = Array.from(host.childNodes)
    if (!children.some(node => node.nodeType === Node.ELEMENT_NODE))
      return
    children.forEach((node) => {
      if (!isVisibleText(node))
        return
      const leaf = document.createElement(`span`)
      leaf.setAttribute(`leaf`, ``)
      node.replaceWith(leaf)
      leaf.appendChild(node)
    })
  })
}

// 公众号的列表项内容是块（li > p / section）。墨笔的 li 是「圆点 span + 行内文字 + br」，
// 粘贴后公众号把它拆成几块，圆点单独占一行（2.5.1 实测）。这里包一层无样式 section，
// 让圆点、正文和软换行留在同一个块里；只作用于剪贴板，预览不变。
const LIST_ITEM_BLOCK_CHILD = /^(?:P|SECTION|DIV|UL|OL|TABLE|BLOCKQUOTE|FIGURE|PRE)$/

function newListItemBlock() {
  const block = document.createElement(`section`)
  block.style.margin = `0`
  block.style.padding = `0`
  return block
}

function wrapListItemContent(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`li.listitem`).forEach((item) => {
    if (Array.from(item.children).some(child => LIST_ITEM_BLOCK_CHILD.test(child.tagName)))
      return
    const block = newListItemBlock()
    while (item.firstChild)
      block.appendChild(item.firstChild)
    item.appendChild(block)
  })
}

function isPseudoLabel(element: Element | null): element is HTMLSpanElement {
  if (!element || element.tagName !== `SPAN` || element.children.length > 0)
    return false
  if (!(element instanceof HTMLElement) || element.dataset.mobiClipboardDecoration === `true`)
    return false
  const text = (element.textContent || ``).replace(/\u00A0/g, ``).trim()
  return text.length > 0
}

function placeOnOwnLine(element: HTMLElement) {
  element.style.display = `block`
  element.style.whiteSpace = `nowrap`
  element.style.removeProperty(`width`)
  const raw = element.style.lineHeight.trim()
  const parsed = Number.parseFloat(raw)
  const unitless = raw !== `` && !/px|em|rem|%/.test(raw)
  if (!unitless || !Number.isFinite(parsed) || parsed < 1.2)
    element.style.lineHeight = `1.2`
}

function fontSizePx(element: HTMLElement) {
  const inline = element.style.fontSize.trim()
  if (inline.endsWith(`px`) && Number.isFinite(Number.parseFloat(inline)))
    return Number.parseFloat(inline)
  const computed = Number.parseFloat(window.getComputedStyle(element).fontSize)
  return Number.isFinite(computed) && computed > 0 ? computed : 16
}

function lengthPx(value: string, fontPx: number) {
  const match = value.trim().match(/^(-?[\d.]+)(px|em)?$/)
  if (!match)
    return value.trim() ? Number.NaN : 0
  const amount = Number.parseFloat(match[1])
  return match[2] === `em` ? amount * fontPx : amount
}

// 标题左侧的悬挂标签（如蓝图 FIG.n）只要落在标题自己的左外边距、边框、内边距里，就不会探出容器，原样保留。
function hangsInsideHeading(label: HTMLElement) {
  const host = label.parentElement
  if (!host || !/^H[1-6]$/.test(host.tagName))
    return false
  const hang = -lengthPx(label.style.marginLeft, fontSizePx(label))
  const hostFont = fontSizePx(host)
  const room = lengthPx(host.style.marginLeft, hostFont)
    + lengthPx(host.style.borderLeftWidth, hostFont)
    + lengthPx(host.style.paddingLeft, hostFont)
  return Number.isFinite(hang) && Number.isFinite(room) && room >= hang
}

function containHangingDecorations(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`*`).forEach((element) => {
    if (element.style.marginRight.trim().startsWith(`-`))
      element.style.marginRight = `0`
    const marginLeft = element.style.marginLeft.trim()
    if (!marginLeft.startsWith(`-`) || hangsInsideHeading(element))
      return
    element.style.marginLeft = `0`
    // 只有行内小标签需要单独占一行且不换行；标题等块（霓虹粗野的 h2 两侧各探出 -0.45em）
    // 收回边距就够，加 nowrap 会让长标题在公众号里挤成一行、右侧被截掉。
    if (element.tagName !== `SPAN`)
      return
    placeOnOwnLine(element)
    const next = element.nextElementSibling
    if (next instanceof HTMLElement && /^H[1-6]$/.test(next.tagName))
      next.style.marginLeft = `0`
  })
}

// 公众号宽度检测把内联 width 的元素都当候选，小装饰在某一档屏宽恰好居中就会报「居中布局不一致」。
// 无可见文字的装饰改用等值 min/max-width，外观不变；过窄的不动，避免 &nbsp; 撑宽。
function unpinDecorationWidths(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`span, i, em, section, div`).forEach((element) => {
    const width = element.style.width.trim()
    const match = width.match(/^([\d.]+)(em|px)$/)
    if (!match || element.querySelector(`img, svg`))
      return
    if ((element.textContent || ``).replace(/\u00A0/g, ``).trim())
      return
    const size = Number.parseFloat(match[1])
    const hasNbsp = (element.textContent || ``).includes(`\u00A0`)
    if (hasNbsp && (match[2] === `em` ? size < 0.5 : size < 8))
      return
    element.style.removeProperty(`width`)
    element.style.minWidth = width
    element.style.maxWidth = width
  })
}

function collapsePreCodeBox(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`pre code`).forEach((code) => {
    code.style.display = `contents`
  })
}

function newCodeLine(content: DocumentFragment) {
  const line = document.createElement(`section`)
  line.className = `code__line`
  line.style.margin = `0`
  line.style.padding = `0`
  line.appendChild(content)
  if (!line.textContent)
    line.replaceChildren(` `)
  return line
}

// 代码块用 <br> 断行时，<br> 自己也算一枚 Range 矩形：N 行代码被数成约 2N-1 行，
// 公众号行高检测算出的平均行高只剩一半，整块判成重叠（2026-10-07 实报）。
// 剪贴板里改成每行一个无样式 section；跨行的高亮 span 用 Range 克隆，每行各留一份。预览不变。
function splitCodeLines(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`pre > code`).forEach((code) => {
    const container = code.querySelector<HTMLElement>(`.code__body`)
      || code.querySelector<HTMLElement>(`.code-scroll > div`)
      || code
    const breaks = Array.from(container.querySelectorAll(`br`))
    if (!breaks.length)
      return
    const range = document.createRange()
    range.setStart(container, 0)
    const lines = breaks.map((br) => {
      range.setEndBefore(br)
      const content = range.cloneContents()
      range.setStartAfter(br)
      return content
    })
    range.setEnd(container, container.childNodes.length)
    const tail = range.cloneContents()
    // 末尾的 <br> 在块里不产生空行，拆开后也不补
    if (tail.textContent)
      lines.push(tail)
    container.replaceChildren(...lines.map(newCodeLine))
  })
}

function replacePreWithSection(root: HTMLElement) {
  Array.from(root.querySelectorAll(`pre`)).forEach((pre) => {
    const section = document.createElement(`section`)
    Array.from(pre.attributes).forEach((attribute) => {
      section.setAttribute(attribute.name, attribute.value)
    })
    // 公众号粘贴时把 white-space: pre 改写成 pre-wrap，并把连续的 &nbsp; 改成「&nbsp; 空格」交替
    // （2026-10-07 预览链接实测）。手机代码区比后台窄，长行就在这些空格处折断，ASCII 图和对齐的代码散开。
    // nowrap 公众号原样保留；交替出现的空格彼此不相邻，nowrap 下不会被合并，对齐不变。
    // 代码块里所有层都要改：<code> 和行号模式的代码 div 自己也带 white-space: pre。
    section.style.whiteSpace = `nowrap`
    section.style.wordBreak = `normal`
    section.style.overflowWrap = `normal`
    while (pre.firstChild)
      section.appendChild(pre.firstChild)
    section.querySelectorAll<HTMLElement>(`[style*="white-space"]`).forEach((element) => {
      if (element.style.whiteSpace.startsWith(`pre`))
        element.style.whiteSpace = `nowrap`
    })
    // 横向滚动放在代码区自己身上：外框顶栏（Mac 圆点）留在滚动区外不跟着走，
    // 代码区底色铺满可视区，滚到右边颜色不变；外框保留原来的 overflow 裁切圆角。
    // 行号模式自带 .code-scroll 滚动区；都没有时才让整块滚动。
    const body = section.querySelector<HTMLElement>(`.code__body`)
    if (body)
      body.style.overflowX = `auto`
    if (!body && !section.querySelector(`.code-scroll`)) {
      section.style.removeProperty(`overflow`)
      section.style.overflowX = `auto`
    }
    pre.replaceWith(section)
  })
}

function isTransparentColor(value: string) {
  const text = value.trim()
  if (!text || /^transparent$/i.test(text))
    return true
  return /rgba?\([^)]*,\s*0(?:\.0+)?\s*\)/i.test(text) || /hsla?\([^)]*,\s*0(?:\.0+)?\s*\)/i.test(text)
}

function firstOpaqueGradientStop(value: string) {
  const tokens = value.match(/rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}/gi) || []
  return tokens.find(token => !isTransparentColor(token)) || ``
}

function stripGradientBackgrounds(root: HTMLElement) {
  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>(`*`))]
  elements.forEach((element) => {
    const styleText = element.getAttribute(`style`) || ``
    const image = `${element.style.backgroundImage} ${element.style.background}`
    if (!/gradient\(/i.test(`${styleText} ${image}`))
      return
    const keepColor = !isTransparentColor(element.style.backgroundColor)
      ? element.style.backgroundColor
      : firstOpaqueGradientStop(styleText)
    element.style.removeProperty(`background`)
    element.style.removeProperty(`background-image`)
    element.style.removeProperty(`background-size`)
    element.style.removeProperty(`background-position`)
    element.style.removeProperty(`background-repeat`)
    if (keepColor)
      element.style.backgroundColor = keepColor
  })
}

function colorChannels(value: string) {
  const match = value.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (match)
    return [Number(match[1]), Number(match[2]), Number(match[3])] as const
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!hex)
    return null
  const raw = hex[1].length === 3 ? hex[1].split(``).map(char => char + char).join(``) : hex[1]
  return [Number.parseInt(raw.slice(0, 2), 16), Number.parseInt(raw.slice(2, 4), 16), Number.parseInt(raw.slice(4, 6), 16)] as const
}

function contrastRatio(ink: readonly number[], paper: readonly number[]) {
  const channel = (value: number) => {
    const unit = value / 255
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
  }
  const luminance = (rgb: readonly number[]) => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
  const lighter = Math.max(luminance(ink), luminance(paper))
  const darker = Math.min(luminance(ink), luminance(paper))
  return (lighter + 0.05) / (darker + 0.05)
}

function opaqueBackground(element: HTMLElement) {
  let current: HTMLElement | null = element
  while (current) {
    const background = current.style.backgroundColor
    if (background && !isTransparentColor(background))
      return { background, ink: current.style.color }
    current = current.parentElement
  }
  return null
}

function repairHiddenInk(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`*`).forEach((element) => {
    const color = element.style.color.trim()
    if (!color || color === `inherit` || color === `transparent`)
      return
    const paper = opaqueBackground(element)
    const ink = colorChannels(color)
    const background = paper ? colorChannels(paper.background) : null
    if (!paper || !ink || !background || contrastRatio(ink, background) >= 3)
      return
    const fallback = colorChannels(paper.ink)
    if (!fallback || contrastRatio(fallback, background) < 3)
      return
    element.style.color = paper.ink
  })
}

function pseudoSide(element: HTMLElement, side: `before` | `after`) {
  const raw = element.getAttribute(`data-mobi-${side}`)
  element.removeAttribute(`data-mobi-${side}`)
  return raw
}

function adjacentLabel(element: Element | null) {
  return element instanceof HTMLElement && element.tagName === `SPAN` && element.children.length === 0
    ? element
    : null
}

function dropAbsentPseudoSpans(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`[data-mobi-before], [data-mobi-after]`).forEach((host) => {
    if (host.getAttribute(`data-mobi-before`) === `none`) {
      const first = host.firstElementChild
      if (isPseudoLabel(first))
        first.remove()
    }
    if (host.getAttribute(`data-mobi-after`) === `none`) {
      const last = host.lastElementChild
      if (isPseudoLabel(last) && last !== host.firstElementChild)
        last.remove()
    }
  })
}

function syncLiftedPseudoColors(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`[data-mobi-before], [data-mobi-after]`).forEach((host) => {
    const before = pseudoSide(host, `before`)
    const after = pseudoSide(host, `after`)
    const first = host.firstElementChild
    const last = host.lastElementChild
    const pairs: Array<[string | null, HTMLElement | null, boolean]> = [
      [before, adjacentLabel(host.previousElementSibling), true],
      [after, adjacentLabel(host.nextElementSibling), true],
      [before, isPseudoLabel(first) ? first : null, false],
      [after, isPseudoLabel(last) && last !== first ? last : null, false],
    ]
    pairs.forEach(([record, label, lifted]) => {
      if (!record || record === `none` || !label)
        return
      const [color, background] = record.split(`|`)
      if (color)
        label.style.color = color
      if (background && !isTransparentColor(background))
        label.style.backgroundColor = background
      if (!lifted)
        return
      label.style.whiteSpace = `nowrap`
      label.style.removeProperty(`width`)
    })
  })
}

export function recordPreviewPseudoDecorations(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`h1, h2, h3, h4, h5, h6, blockquote, pre`).forEach((element) => {
    ;([`before`, `after`] as const).forEach((side) => {
      const style = window.getComputedStyle(element, side === `before` ? `::before` : `::after`)
      const content = style.content.trim()
      const present = content && content !== `none` && content !== `normal` && content !== `""` && content !== `''`
      element.setAttribute(`data-mobi-${side}`, present ? `${style.color}|${style.backgroundColor}` : `none`)
    })
  })
}

export function fixWeChatLineHeightForClipboard(root: HTMLElement) {
  fixZeroLineHeights(root)
  dropAbsentPseudoSpans(root)
  containHangingDecorations(root)
  syncLiftedPseudoColors(root)
  unpinDecorationWidths(root)
  collapsePreCodeBox(root)
  splitCodeLines(root)
  replacePreWithSection(root)
  stripGradientBackgrounds(root)
  repairHiddenInk(root)
  wrapListItemContent(root)
  wrapBareTextRuns(root)
}
