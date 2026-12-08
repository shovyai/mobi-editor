// 颜色分类：只看色值，不依赖 DOM。
// 配色搭配由代码判断，不让模型凭印象猜。
import type { Lightness, Vividness, Warmth } from './vocabulary'

export interface Rgb { r: number, g: number, b: number }
export interface Hsl { h: number, s: number, l: number }

export const HUE_NAMES = [`红`, `橙`, `黄`, `绿`, `青`, `蓝`, `紫`, `粉`, `中性`] as const
export type HueName = typeof HUE_NAMES[number]
export type ColorRelation = 'neutral' | 'same' | 'complement' | 'clash'

export function parseColor(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)
  if (!match)
    return null
  // #rgb 每位重复一次展开成 #rrggbb
  const digits = match[1].length === 3
    ? [...match[1]].map(ch => ch + ch).join(``)
    : match[1]
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  }
}

export function toHsl(hex: string): Hsl | null {
  const rgb = parseColor(hex)
  if (!rgb)
    return null
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2
  if (delta === 0)
    return { h: 0, s: 0, l }
  const s = delta / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r)
    h = ((g - b) / delta + 6) % 6
  else if (max === g)
    h = (b - r) / delta + 2
  else
    h = (r - g) / delta + 4
  return { h: h * 60, s, l }
}

// 太灰、太暗、太亮的颜色没有可辨认的色相，和谁都不冲突
export function isNeutral(hsl: Hsl): boolean {
  return hsl.s < 0.18 || hsl.l < 0.12 || hsl.l > 0.92
}

export function hueName(hex: string): HueName {
  const hsl = toHsl(hex)
  if (!hsl || isNeutral(hsl))
    return `中性`
  const h = hsl.h
  if (h >= 345 || h < 15)
    return `红`
  if (h < 45)
    return `橙`
  if (h < 70)
    return `黄`
  if (h < 165)
    return `绿`
  if (h < 200)
    return `青`
  if (h < 255)
    return `蓝`
  if (h < 300)
    return `紫`
  return `粉`
}

export function colorRelation(a: string, b: string): ColorRelation {
  const ha = toHsl(a)
  const hb = toHsl(b)
  if (!ha || !hb || isNeutral(ha) || isNeutral(hb))
    return `neutral`
  const raw = Math.abs(ha.h - hb.h)
  // 色相是环：350° 和 10° 只差 20°
  const diff = Math.min(raw, 360 - raw)
  if (diff <= 50)
    return `same`
  if (diff >= 150)
    return `complement`
  return `clash`
}

export function isDarkSurface(hex: string): boolean {
  const hsl = toHsl(hex)
  return hsl ? hsl.l < 0.25 : false
}

// 冷暖：红橙黄粉算暖，青蓝紫算冷；绿在公众号配色里既不抢眼也不偏冷，和中性色一起归「中性色」
const WARM_HUES: readonly HueName[] = [`红`, `橙`, `黄`, `粉`]
const COOL_HUES: readonly HueName[] = [`青`, `蓝`, `紫`]

export function warmthOf(hex: string): Warmth {
  const name = hueName(hex)
  if (WARM_HUES.includes(name))
    return `暖`
  if (COOL_HUES.includes(name))
    return `冷`
  return `中性色`
}

export function lightnessOf(hex: string): Lightness {
  const hsl = toHsl(hex)
  if (!hsl)
    return `中间调`
  if (hsl.l < 0.25)
    return `深色`
  if (hsl.l > 0.75)
    return `浅色`
  return `中间调`
}

// 中性色没有可辨认的色相，饱和度再高也只能算灰调
export function vividnessOf(hex: string): Vividness {
  const hsl = toHsl(hex)
  if (!hsl || isNeutral(hsl))
    return `灰调`
  if (hsl.s >= 0.6)
    return `鲜明`
  if (hsl.s >= 0.3)
    return `柔和`
  return `灰调`
}

export interface ColorTags {
  hue: HueName
  warmth: Warmth
  lightness: Lightness
  vividness: Vividness
}

/** 从色值推出的颜色标签；解析失败时是中性、中性色、中间调、灰调 */
export function colorTags(hex: string): ColorTags {
  return { hue: hueName(hex), warmth: warmthOf(hex), lightness: lightnessOf(hex), vividness: vividnessOf(hex) }
}
