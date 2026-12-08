import type { IconNode } from 'lucide-vue-next'

/**
 * 自绘图标的节点数据：24 网格，墨线 + 一块柔和色块。
 * 线条的颜色和线宽由 createLucideIcon / MobiIcon 统一提供，这里只写形状；
 * 色块用 fill 指向 tokens.css 的 --mobi-icon-*（深浅色各一份），小圆点用 currentColor。
 */
const sand = `var(--mobi-icon-sand)`
const peri = `var(--mobi-icon-peri)`
const mint = `var(--mobi-icon-mint)`
const butter = `var(--mobi-icon-butter)`
const blush = `var(--mobi-icon-blush)`

/** 稿子 */
export const DraftIcon: IconNode = [
  [`path`, { d: `M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z`, fill: sand }],
  [`path`, { d: `M14 3v4h4` }],
  [`path`, { d: `M14.5 10.5c0 3.6-2 6.2-5 7.8` }],
]

/** 素材 */
export const AssetsIcon: IconNode = [
  [`path`, { d: `M8 6.5V6a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-.5` }],
  [`rect`, { x: `3.5`, y: `8`, width: `13`, height: `11.5`, rx: `1.5`, fill: peri }],
  [`path`, { d: `M4 17l3.8-4 2.7 2.7 2-2 3 3.3` }],
  [`circle`, { cx: `13.8`, cy: `11.3`, r: `.6`, fill: `currentColor` }],
]

/** 主题 */
export const ThemeIcon: IconNode = [
  [`rect`, { x: `3.5`, y: `3.5`, width: `17`, height: `17`, rx: `3.5`, fill: blush }],
  [`path`, { d: `M7 16c1.8-4 4-5.6 5.6-3.9 1.4 1.5 3 1 4.4-2.6` }],
  [`circle`, { cx: `8`, cy: `8`, r: `1.1`, fill: `currentColor` }],
]

/** 组件（组件库） */
export const ComponentIcon: IconNode = [
  [`rect`, { x: `3.5`, y: `3.5`, width: `17`, height: `6`, rx: `1.5`, fill: mint }],
  [`rect`, { x: `3.5`, y: `12.5`, width: `8`, height: `8`, rx: `1.5`, fill: mint }],
  [`path`, { d: `M16.5 13.5v6M13.5 16.5h6` }],
]

/** 图排版 */
export const ImageLayoutIcon: IconNode = [
  [`rect`, { x: `3.5`, y: `3.5`, width: `9`, height: `17`, rx: `1.5`, fill: peri }],
  [`rect`, { x: `15`, y: `3.5`, width: `5.5`, height: `7.5`, rx: `1.5` }],
  [`rect`, { x: `15`, y: `13.5`, width: `5.5`, height: `7`, rx: `1.5` }],
  [`path`, { d: `M5 17l3-3.5 2.5 2.5` }],
]

/** AI 改写 */
export const RewriteIcon: IconNode = [
  [`path`, { d: `M13.5 7.5l3.5 3.5L8.5 19.5 4 20.5l1-4.5z`, fill: butter }],
  [`path`, { d: `M11.5 9.5l3.5 3.5` }],
  [`path`, { d: `M18.5 2.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z`, fill: butter }],
]

/** 复制到公众号 */
export const WechatCopyIcon: IconNode = [
  [`path`, { d: `M9 7V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2` }],
  [`path`, { d: `M4.5 9.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H10l-3.2 3v-3H5.5a1 1 0 0 1-1-1z`, fill: mint }],
]

/** 印章（备用，暂不接线）；朱砂用主色令牌 */
export const SealIcon: IconNode = [
  [`path`, { d: `M10 3.5h4l.6 5.5H9.4z` }],
  [`rect`, { x: `5.5`, y: `9`, width: `13`, height: `4.5`, rx: `1.2`, fill: `var(--mobi-primary)` }],
  [`path`, { d: `M6 17.5h12` }],
  [`path`, { d: `M8.5 20.5h7` }],
]
