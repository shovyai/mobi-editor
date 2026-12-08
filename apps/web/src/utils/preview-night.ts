/**
 * 深色模式下排版页预览的「纸」。
 *
 * 文章文字色来自主题，不会随界面深浅变化，所以纸不能简单刷成深色。参考 iPhone / 公众号的深色模式：
 * - 纸统一是 NIGHT_PAGE 一种深灰，普通 / 手机 / 电脑 / 双屏都一样，不跟着主题变色；
 * - 浅色主题：整篇文章反色（白底变比纸略亮的深灰，深字变浅字），图片再反一次还原，只略微压暗；
 * - 深色主题（正文是浅字）：不反色，保留主题自己的深底；
 * - 两种文章外面都由样式描一圈明显的边，和纸分开，不会和深色融成一片。
 * 只改显示，不动 #output 的 DOM，复制出去的 HTML 不受影响。
 */

export type PreviewNight = 'invert' | 'native'

/** 公众号深色模式的页面底色附近的深灰，反色后的纸也落在这一带 */
export const NIGHT_PAGE = `#1a1a1a`
/** 深色纸上的文字色（手机状态栏、内容外的小字） */
export const NIGHT_INK = `#e6e6e6`

interface Rgba { r: number, g: number, b: number, a: number }

/** 解析浏览器算出来的颜色串：rgb() / rgba() / color(srgb …)。认不出来返回 null */
export function parseCssColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase()
  if (text === `transparent`)
    return { r: 0, g: 0, b: 0, a: 0 }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text)
  if (rgb)
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: alphaOf(rgb[4]) }
  const srgb = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(text)
  if (srgb)
    return { r: Number(srgb[1]) * 255, g: Number(srgb[2]) * 255, b: Number(srgb[3]) * 255, a: alphaOf(srgb[4]) }
  return null
}

function alphaOf(raw: string | undefined) {
  if (raw === undefined)
    return 1
  return raw.endsWith(`%`) ? Number.parseFloat(raw) / 100 : Number(raw)
}

/** 相对亮度 0（黑）– 1（白） */
export function luminance({ r, g, b }: Rgba) {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

/**
 * 看这个主题是浅色还是深色：正文是浅字，说明主题自带深底（绿屏极客、蓝图工程、霓虹粗野这类）。
 * 还没渲染出正文时返回 null，调用方保持原状。
 */
export function judgePreviewNight(output: Element | null, view: Pick<Window, 'getComputedStyle'> = window): PreviewNight | null {
  const body = output?.querySelector(`p, li, h2, h3`)
  if (!output || !body)
    return null
  const ink = parseCssColor(view.getComputedStyle(body).color)
  return !ink || ink.a < 0.5 || luminance(ink) < 0.45 ? `invert` : `native`
}
