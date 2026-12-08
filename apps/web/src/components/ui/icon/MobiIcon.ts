import type { Component, PropType } from 'vue'
import { defineComponent, h } from 'vue'

/** 图标尺寸只有三档；空状态用 EmptyIllustration，不放大图标 */
export type MobiIconSize = 14 | 16 | 20

/** 按 lucide 的 24 网格取线宽，随尺寸等比缩放（不用 absoluteStrokeWidth），全站固定 */
export const MOBI_ICON_STROKE = 1.75

/**
 * 所有 lucide 图标都从这里渲染：`<MobiIcon :icon="Check" :size="14" />`。
 * 线宽写死在这里，调用处不许再写 stroke-width，也不许用 size-* / w-* / h-* 另定尺寸
 * （tests/mobi-icon.test.ts 会扫描）。class、fill 等其它属性照常透传给图标。
 * 写成渲染函数是因为 vitest 没有 SFC 插件，这样组件本身也能被单测挂载。
 */
export const MobiIcon = defineComponent({
  name: `MobiIcon`,
  props: {
    icon: { type: [Object, Function] as PropType<Component>, required: true },
    size: { type: Number as PropType<MobiIconSize>, default: 16 },
  },
  setup(props) {
    return () => h(props.icon, {
      'size': props.size,
      'strokeWidth': MOBI_ICON_STROKE,
      'aria-hidden': `true`,
      'class': `shrink-0`,
    })
  },
})
