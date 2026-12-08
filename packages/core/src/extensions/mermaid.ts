import type { MarkedExtension } from 'marked'
import { escapeHtml, simpleHash } from '../utils/basicHelpers'
import { sanitizeDiagramSvg } from '../utils/sanitizeDiagramSvg'

let initPromise: Promise<typeof import('mermaid')[`default`]> | null = null

export async function initializeMermaid() {
  return getMermaid()
}

function getMermaid() {
  if (!initPromise) {
    initPromise = import(`mermaid`).then((m) => {
      m.default.initialize({ startOnLoad: false })
      return m.default
    })
  }
  return initPromise
}

// key -> svg
const svgCache = new Map<string, string>()
// 上一次渲染的结果（用于在新渲染完成前显示旧图片）
let lastRenderedSvg: string | null = null

function renderMermaid(id: string, code: string, cacheKey: string) {
  if (typeof window === `undefined`)
    return

  const handleResult = (rawSvg: string) => {
    const svg = sanitizeDiagramSvg(rawSvg)
    svgCache.set(cacheKey, svg)
    lastRenderedSvg = svg

    const el = document.getElementById(id)
    if (el) {
      el.innerHTML = svg
    }
  }

  const handleError = (error: unknown) => {
    console.error(`Failed to render Mermaid:`, error)
    const el = document.getElementById(id)
    if (el) {
      el.innerHTML = `<div style="color: red; padding: 10px; border: 1px solid red;">Mermaid 渲染失败: ${escapeHtml(error instanceof Error ? error.message : String(error))}</div>`
    }
  }

  getMermaid()
    .then(mermaid => mermaid.render(`mermaid-svg-${cacheKey}`, code))
    .then((result: { svg: string }) => handleResult(result.svg))
    .catch(handleError)
}

export function markedMermaid(protectDiagram: (html: string) => string = html => html): MarkedExtension {
  const className = `mermaid-diagram`

  return {
    extensions: [
      {
        name: `mermaid`,
        level: `block`,
        start(src: string) {
          return src.match(/^```mermaid/m)?.index
        },
        tokenizer(src: string) {
          const match = /^```mermaid\r?\n([\s\S]*?)\r?\n```/.exec(src)
          if (match) {
            return {
              type: `mermaid`,
              raw: match[0],
              text: match[1].trim(),
            }
          }
        },
        renderer(token: any) {
          const code = token.text
          const cacheKey = simpleHash(code)

          // 有缓存直接返回
          const cached = svgCache.get(cacheKey)
          if (cached) {
            return protectDiagram(`<div class="${className}">${cached}</div>`)
          }

          // 没有缓存，触发渲染
          const id = `mermaid-${cacheKey}`
          renderMermaid(id, code, cacheKey)

          // 如果有上一次渲染的结果，显示旧图片；否则显示占位符
          if (lastRenderedSvg) {
            return protectDiagram(`<div id="${id}" class="${className}">${lastRenderedSvg}</div>`)
          }

          return protectDiagram(`<div id="${id}" class="${className}">正在加载 Mermaid...</div>`)
        },
      },
    ],
    walkTokens(token: any) {
      if (token.type === `code` && token.lang === `mermaid`) {
        token.type = `mermaid`
      }
    },
  }
}
