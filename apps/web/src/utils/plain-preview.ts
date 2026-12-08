/**
 * 写页「原文预览」：把渲染结果里的主题痕迹去掉（编辑器专用提示、锚点、内联样式），只留原文结构。
 *
 * 带行号的代码块靠内联样式布局（flex 并排、行号列单独一块），样式一删就会变成
 * 「一列行号 + 一段代码」上下堆叠。原文预览不需要行号，直接还原成普通代码块。
 */
export function toPlainPreviewHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, `text/html`)
  doc.querySelectorAll(`[data-mobi-editor-only]`).forEach(node => node.remove())
  // 代码块外框的顶栏（圆点、语言名）属于主题外观，原文预览不要
  doc.querySelectorAll(`pre .code__bar`).forEach(node => node.remove())
  doc.querySelectorAll(`pre .line-numbers`).forEach((lineNumbers) => {
    const code = lineNumbers.closest(`code`)
    const lines = code?.querySelector(`.code-scroll > div`)
    if (code && lines) {
      code.innerHTML = lines.innerHTML
    }
  })
  doc.querySelectorAll(`[id]`).forEach(node => node.removeAttribute(`id`))
  doc.querySelectorAll(`[style]`).forEach(node => node.removeAttribute(`style`))
  return doc.body.innerHTML
}
