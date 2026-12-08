import type { ViewportTier } from './workspace-layout'

/**
 * 排版页预览模式：
 * plain   普通：没有设备外壳，按正常手机宽度显示，新用户默认
 * mobile  手机：iPhone 外壳
 * desktop 电脑：Mac 窗口
 */
export type PreviewDevice = 'plain' | 'mobile' | 'desktop'

export const DEFAULT_PREVIEW_DEVICE: PreviewDevice = `plain`

export const PREVIEW_DEVICE_ORDER: readonly PreviewDevice[] = [`plain`, `mobile`, `desktop`]

export const PREVIEW_DEVICE_LABELS: Record<PreviewDevice, string> = {
  plain: `普通`,
  mobile: `手机`,
  desktop: `电脑`,
}

/** 存下来的值可能是空的或旧版本留下的未知值，统一回落到默认 */
export function normalizePreviewDevice(value: unknown): PreviewDevice {
  return PREVIEW_DEVICE_ORDER.includes(value as PreviewDevice) ? value as PreviewDevice : DEFAULT_PREVIEW_DEVICE
}

export function nextPreviewDevice(current: PreviewDevice): PreviewDevice {
  const index = PREVIEW_DEVICE_ORDER.indexOf(current)
  return PREVIEW_DEVICE_ORDER[(index + 1) % PREVIEW_DEVICE_ORDER.length]
}

/**
 * 排版页的「双屏」预览（左手机、右电脑，换主题两边同时变），只在宽屏档（1920 起）出现。
 * auto  用户没选过：宽屏档默认双屏
 * on    用户点了「双屏」
 * off   用户点过普通 / 手机 / 电脑：不再自动双屏
 */
export type PreviewDual = 'auto' | 'on' | 'off'

export function normalizePreviewDual(value: unknown): PreviewDual {
  return value === `on` || value === `off` ? value : `auto`
}

export function resolveDualPreview(mode: PreviewDual, tier: ViewportTier): boolean {
  if (tier !== `wide` && tier !== `ultra`)
    return false
  return mode !== `off`
}
