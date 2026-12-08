/** 手机外壳的屏幕宽 430（iPhone 15 Pro Max，见 utils/phone-frame.ts）；普通模式没有外壳，按 iPhone 的逻辑宽度 390 */
const PREVIEW_WIDTH: Record<'plain' | 'mobile', string> = { plain: `390px`, mobile: `430px` }

/**
 * 公众号电脑端正文列的宽度。凭记忆写的 677，没有在公众号后台实测过
 * （设计说明 docs/plans/2026-10-12-ui-craft-redesign-design.md 的风险项也这么写）。
 */
export const WECHAT_DESKTOP_ARTICLE_WIDTH = 677

export function resolveWechatPreviewFrame(options: {
  device: 'plain' | 'mobile' | 'desktop'
  compactViewport: boolean
  /** 排版页：电脑铺满中间，里面的正文列按公众号电脑端的宽度排；普通仍是 390 的窄列，两者要看得出区别；写页的预览不传 */
  layoutStage?: boolean
}) {
  const wideColumn = options.layoutStage && options.device === `desktop`
  if (options.device === `desktop` && !wideColumn) {
    return undefined
  }

  return {
    width: options.compactViewport
      ? `100%`
      : wideColumn ? `${WECHAT_DESKTOP_ARTICLE_WIDTH}px` : PREVIEW_WIDTH[options.device as 'plain' | 'mobile'],
    maxWidth: `100%`,
    paddingLeft: `18px`,
    paddingRight: `18px`,
    boxSizing: `border-box` as const,
    border: `0`,
  }
}

function splitCssLayers(value: string) {
  const layers: string[] = []
  let depth = 0
  let current = ``

  for (const char of value) {
    if (char === `(`) {
      depth += 1
    }
    else if (char === `)`) {
      depth = Math.max(0, depth - 1)
    }

    if (char === `,` && depth === 0) {
      const layer = current.trim()
      if (layer) {
        layers.push(layer)
      }
      current = ``
      continue
    }

    current += char
  }

  const last = current.trim()
  if (last) {
    layers.push(last)
  }

  return layers
}

/**
 * 公众号粘贴保不住 SVG data URI 底图、repeating 纸纹和叠层网格。
 * 单层 linear-gradient 色块 / 荧光笔、外链背景图仍按能留下处理。
 */
export function isWeChatUnpastableTexture(backgroundImage: string) {
  const value = backgroundImage.trim()
  if (!value || /^none$/i.test(value)) {
    return false
  }

  if (/url\s*\(\s*['"]?data:/i.test(value)) {
    return true
  }

  if (/repeating-(?:linear|radial|conic)-gradient\s*\(/i.test(value)) {
    return true
  }

  return splitCssLayers(value).length >= 2
}

export function applyWechatPreviewTextureDowngrade(root: HTMLElement) {
  const targets = [root, ...Array.from(root.querySelectorAll<HTMLElement>(`*`))]

  targets.forEach((element) => {
    if (!isWeChatUnpastableTexture(getComputedStyle(element).backgroundImage)) {
      return
    }

    element.style.setProperty(`background-image`, `none`, `important`)
  })
}

/** 板块库缩略图、检查器预览也走同一套降级，避免选择器里看见贴不进去的纹路。 */
export function applyWechatPreviewTextureDowngradeToHtml(html: string) {
  const root = document.createElement(`div`)
  root.innerHTML = html
  applyWechatPreviewTextureDowngrade(root)
  return root.innerHTML
}
