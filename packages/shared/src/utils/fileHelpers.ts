/**
 * 通用文件下载函数
 * @param content - 文件内容
 * @param filename - 文件名
 * @param mimeType - MIME 类型，默认为 text/plain
 */
export function downloadFile(content: string, filename: string, mimeType: string = `text/plain`) {
  if (typeof document === `undefined`) {
    throw new TypeError(`downloadFile can only be used in browser environment`)
  }

  const downLink = document.createElement(`a`)
  downLink.download = filename
  downLink.style.display = `none`

  let objectUrl = ``
  if (content.startsWith(`data:`)) {
    downLink.href = content
  }
  else if (mimeType === `text/html`) {
    downLink.href = `data:text/html;charset=utf-8,${encodeURIComponent(content)}`
  }
  else {
    const blob = new Blob([content], { type: mimeType })
    objectUrl = URL.createObjectURL(blob)
    downLink.href = objectUrl
  }

  document.body.appendChild(downLink)
  downLink.click()

  // 点击后先留在 DOM，等浏览器接住下载；立刻摘节点会中断部分环境的 download 启动
  window.setTimeout(() => {
    downLink.remove()
    if (objectUrl)
      URL.revokeObjectURL(objectUrl)
  }, 1000)
}

/**
 * 将文件转换为 Base64 格式
 * @param file - 要转换的文件
 * @returns Base64 字符串的 Promise
 */
export function toBase64(file: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve((reader.result as string).split(`,`).pop()!)
    reader.onerror = error => reject(error)
  })
}

/**
 * 根据数据生成 Markdown 表格
 * @param options - 表格选项
 * @param options.data - 表格数据对象
 * @param options.rows - 表格行数
 * @param options.cols - 表格列数
 * @returns 生成的 Markdown 表格字符串
 */
export function createTable({ data, rows, cols }: {
  data: { [k: string]: string }
  rows: number
  cols: number
}): string {
  let table = ``
  for (let i = 0; i < rows + 2; ++i) {
    table += `| `
    const currRow = []
    for (let j = 0; j < cols; ++j) {
      const rowIdx = i > 1 ? i - 1 : i
      currRow.push(i === 1 ? `---` : data[`k_${rowIdx}_${j}`] || `     `)
    }
    table += currRow.join(` | `)
    table += ` |\n`
  }

  return table
}

/**
 * 格式化文档内容
 * @param content - 要格式化的内容
 * @param type - 内容类型，决定使用的解析器，默认为 'markdown'
 * @returns 格式化后的内容
 */
function findBalancedSectionEnd(content: string, start: number) {
  const lower = content.toLowerCase()
  if (!lower.startsWith(`<section`, start) && lower.indexOf(`<section`, start) !== start) {
    return -1
  }
  let depth = 1
  let pos = start + 8
  while (depth > 0 && pos < content.length) {
    const nextOpen = lower.indexOf(`<section`, pos)
    const nextClose = lower.indexOf(`</section>`, pos)
    if (nextClose === -1)
      return -1
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1
      pos = nextOpen + 8
    }
    else {
      depth -= 1
      pos = nextClose + 10
    }
  }
  return depth === 0 ? pos : -1
}

export function maskHtmlSections(content: string) {
  const blocks: string[] = []
  let result = ``
  let index = 0
  while (index < content.length) {
    const start = content.toLowerCase().indexOf(`<section`, index)
    if (start === -1) {
      result += content.slice(index)
      break
    }
    const end = findBalancedSectionEnd(content, start)
    if (end === -1) {
      result += content.slice(index)
      break
    }
    result += `${content.slice(index, start)}<!-- mobi-html-block:${blocks.length} -->`
    blocks.push(content.slice(start, end))
    index = end
  }
  return { masked: result, blocks }
}

export function restoreHtmlSections(content: string, blocks: string[]) {
  return blocks.reduce((next, html, index) => next.replace(`<!-- mobi-html-block:${index} -->`, html), content)
}

export async function formatDoc(content: string, type: `markdown` | `css` | `javascript` = `markdown`): Promise<string> {
  const parser = type === `css` ? `css` : type === `javascript` ? `babel` : `markdown`
  // Load only the parsers needed by this formatting request.
  const [prettier, plugins] = await Promise.all([
    // @ts-expect-error - prettier v2.8.8 doesn't have proper TypeScript declarations
    import(`prettier/standalone`).then(m => m.default),
    type === `css`
      // @ts-expect-error - prettier v2.8.8 doesn't have proper TypeScript declarations
      ? import(`prettier/parser-postcss`).then(m => [m.default])
      : type === `javascript`
        // @ts-expect-error - prettier v2.8.8 doesn't have proper TypeScript declarations
        ? import(`prettier/parser-babel`).then(m => [m.default])
        : Promise.all([
            // @ts-expect-error - prettier v2.8.8 doesn't have proper TypeScript declarations
            import(`prettier/parser-markdown`).then(m => m.default),
            // @ts-expect-error - prettier v2.8.8 doesn't have proper TypeScript declarations
            import(`prettier/parser-babel`).then(m => m.default),
          ]),
  ])
  const protectedDoc = type === `markdown` ? maskHtmlSections(content) : { masked: content, blocks: [] as string[] }

  const formatted = await prettier.format(protectedDoc.masked, {
    parser,
    plugins,
    // prettier v2.8.8 配置选项
    printWidth: 80,
    tabWidth: 2,
    useTabs: false,
    semi: false,
    singleQuote: true,
    quoteProps: `as-needed`,
    trailingComma: `es5`,
    bracketSpacing: true,
    bracketSameLine: false,
    arrowParens: `avoid`,
    proseWrap: `preserve`,
    htmlWhitespaceSensitivity: `css`,
    endOfLine: `lf`,
  })
  return restoreHtmlSections(formatted, protectedDoc.blocks)
}
