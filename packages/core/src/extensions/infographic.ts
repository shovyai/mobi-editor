import type { MarkedExtension } from 'marked'
import { escapeHtml, simpleHash } from '../utils/basicHelpers'
import { sanitizeDiagramSvg } from '../utils/sanitizeDiagramSvg'

interface InfographicOptions {
  themeMode?: `dark` | `light`
  getThemeMode?: () => InfographicOptions['themeMode']
}

// key -> svg
const svgCache = new Map<string, string>()
// 上一次渲染的结果（用于在新渲染完成前显示旧图片）
let lastRenderedSvg: string | null = null

const RE_INFOGRAPHIC_START = /^```infographic/m
const RE_INFOGRAPHIC_BLOCK = /^```infographic\r?\n([\s\S]*?)\r?\n```/

async function renderInfographic(containerId: string, code: string, cacheKey: string, themeMode: InfographicOptions['themeMode']) {
  if (typeof window === `undefined`)
    return

  const handleError = (error: unknown) => {
    console.error(`Failed to render Infographic:`, error)
    const container = document.getElementById(containerId)
    if (container) {
      container.innerHTML = `<div style="color: red; padding: 10px; border: 1px solid red;">Infographic 渲染失败: ${escapeHtml(error instanceof Error ? error.message : String(error))}</div>`
    }
  }

  try {
    const { Infographic, setDefaultFont, setFontExtendFactor, exportToSVG } = await import(`@antv/infographic`)

    setFontExtendFactor(1.1)
    setDefaultFont(`-apple-system-font, "system-ui", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Microsoft YaHei", Arial, sans-serif`)

    const findContainer = (retries = 5, delay = 100) => {
      const container = document.getElementById(containerId)
      if (container) {
        const isDark = themeMode === `dark`

        // 从 CSS 变量中读取主题颜色
        const root = document.documentElement
        const computedStyle = getComputedStyle(root)
        const primaryColor = computedStyle.getPropertyValue(`--md-primary-color`).trim()
        const backgroundColor = computedStyle.getPropertyValue(`--background`).trim()

        // 转换 HSL 格式
        const toHSLString = (variant: string) => {
          const vars = variant.split(` `)
          if (vars.length === 3)
            return `hsl(${vars.join(`, `)})`
          if (vars.length === 4)
            return `hsla(${vars.join(`, `)})`
          return ``
        }

        const instance = new Infographic({
          // The library inserts its raw SVG into its render container.
          container: document.createElement(`div`),
          svg: {
            style: {
              width: `100%`,
              height: `100%`,
              background: isDark ? `#000` : `transparent`,
            },
            background: false,
          },
          theme: isDark ? `dark` : `default`,
          themeConfig: {
            colorPrimary: primaryColor || undefined,
            colorBg: toHSLString(backgroundColor) || undefined,
          },
        })

        instance.on(`loaded`, ({ node }) => {
          exportToSVG(node, { removeIds: true }).then((svg) => {
            const safeSvg = sanitizeDiagramSvg(svg.outerHTML)
            svgCache.set(cacheKey, safeSvg)
            lastRenderedSvg = safeSvg
            container.innerHTML = safeSvg
          }).catch(handleError)
        })

        instance.render(code)

        return
      }

      if (retries > 0) {
        setTimeout(() => {
          try {
            findContainer(retries - 1, delay)
          }
          catch (error) {
            handleError(error)
          }
        }, delay)
      }
    }

    findContainer()
  }
  catch (error) {
    handleError(error)
  }
}

export function markedInfographic(options?: InfographicOptions, protectDiagram: (html: string) => string = html => html): MarkedExtension {
  const className = `infographic-diagram`

  return {
    extensions: [
      {
        name: `infographic`,
        level: `block`,
        start(src: string) {
          return src.match(RE_INFOGRAPHIC_START)?.index
        },
        tokenizer(src: string) {
          const match = RE_INFOGRAPHIC_BLOCK.exec(src)
          if (match) {
            return {
              type: `infographic`,
              raw: match[0],
              text: match[1].trim(),
            }
          }
        },
        renderer(token: any) {
          const code = token.text
          const themeMode = options?.getThemeMode?.() ?? options?.themeMode
          const cacheKey = simpleHash(`${code}-${themeMode ?? `light`}`)

          // 有缓存直接返回
          const cached = svgCache.get(cacheKey)
          if (cached) {
            return protectDiagram(`<div class="${className}" style="width: 100%;">${cached}</div>`)
          }

          // 没有缓存，触发渲染
          const id = `infographic-${cacheKey}`
          renderInfographic(id, code, cacheKey, themeMode)

          // 如果有上一次渲染的结果，显示旧图片；否则显示占位符
          if (lastRenderedSvg) {
            return protectDiagram(`<div id="${id}" class="${className}" style="width: 100%;">${lastRenderedSvg}</div>`)
          }

          return protectDiagram(`<div id="${id}" class="${className}" style="width: 100%;">正在加载 Infographic...</div>`)
        },
      },
    ],
    walkTokens(token: any) {
      if (token.type === `code` && token.lang === `infographic`) {
        token.type = `infographic`
      }
    },
  }
}
