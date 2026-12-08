import { createLucideIcon } from 'lucide-vue-next'
import * as nodes from './nodes'

/**
 * 8 个自绘图标，和 lucide 图标同一种组件（接收 size / strokeWidth / class），
 * 用法也一样：`<MobiIcon :icon="DraftIcon" :size="14" />`，线宽由 MobiIcon 统一传入。
 * 工厂调用标 PURE，没被引用的图标（SealIcon）不会进打包产物。
 */
export const DraftIcon = /* @__PURE__ */ createLucideIcon(`mobi-draft`, nodes.DraftIcon)
export const AssetsIcon = /* @__PURE__ */ createLucideIcon(`mobi-assets`, nodes.AssetsIcon)
export const ThemeIcon = /* @__PURE__ */ createLucideIcon(`mobi-theme`, nodes.ThemeIcon)
export const ComponentIcon = /* @__PURE__ */ createLucideIcon(`mobi-component`, nodes.ComponentIcon)
export const ImageLayoutIcon = /* @__PURE__ */ createLucideIcon(`mobi-image-layout`, nodes.ImageLayoutIcon)
export const RewriteIcon = /* @__PURE__ */ createLucideIcon(`mobi-rewrite`, nodes.RewriteIcon)
export const WechatCopyIcon = /* @__PURE__ */ createLucideIcon(`mobi-wechat-copy`, nodes.WechatCopyIcon)
export const SealIcon = /* @__PURE__ */ createLucideIcon(`mobi-seal`, nodes.SealIcon)

/** 注册名，给测试用 */
export const CUSTOM_ICON_NAMES = [
  `mobi-draft`,
  `mobi-assets`,
  `mobi-theme`,
  `mobi-component`,
  `mobi-image-layout`,
  `mobi-rewrite`,
  `mobi-wechat-copy`,
  `mobi-seal`,
] as const
