import type { StepMotion } from '@/utils/step-motion'
import { EASE_STANDARD, MOTION_MS } from '@/utils/step-motion'

/*
 * 面板、标签、列表这些「局部内容」的动效参数（纯函数）。
 * 比整页的步骤切换更轻：位移更小，列表只错峰前几项。
 */

export type ThumbMode = `segment` | `underline`

export interface ThumbBox {
  x: number
  y: number
  width: number
  height: number
}

/** 下划线滑块的粗细，和排版页标签原来的 inset box-shadow 一致 */
const UNDERLINE_PX = 2

/** 选中项在容器里的位置。用 offset*（相对容器、不受横向滚动影响），所以可横向滚动的标签栏也对得上 */
export function measureThumb(
  mode: ThumbMode,
  item: { offsetLeft: number, offsetTop: number, offsetWidth: number, offsetHeight: number },
): ThumbBox {
  if (mode === `underline`) {
    return { x: item.offsetLeft, y: item.offsetTop + item.offsetHeight - UNDERLINE_PX, width: item.offsetWidth, height: UNDERLINE_PX }
  }
  return { x: item.offsetLeft, y: item.offsetTop, width: item.offsetWidth, height: item.offsetHeight }
}

/** 控件被重建后，这么久之内再出现，就从上次的位置接着滑 */
export const THUMB_CARRY_MS = 800

/**
 * 切「主题 / 组件」这类开关时整页会重建，开关本身也是新实例，滑块会直接出现在新位置，看不到滑动。
 * 所以控件被销毁时记下滑块位置，短时间内同名的新实例从那个位置开始滑。
 */
export function resolveThumbStart(
  previous: { mode: ThumbMode, box: ThumbBox, at: number } | undefined,
  mode: ThumbMode,
  now: number,
): ThumbBox | null {
  if (!previous || previous.mode !== mode || now - previous.at > THUMB_CARRY_MS)
    return null
  return previous.box
}

export const LIST_ENTER_MAX = 10
export const LIST_ENTER_STAGGER_MS = 24

/** 列表入场：只动前几项、逐项错开，后面的直接出现；总时长控制在 450ms 内 */
export function resolveListEnter(count: number, reducedMotion: boolean): Array<{ index: number, delay: number }> {
  if (reducedMotion || count <= 0)
    return []
  return Array.from({ length: Math.min(count, LIST_ENTER_MAX) }, (_, index) => ({ index, delay: index * LIST_ENTER_STAGGER_MS }))
}

const PANEL_SHIFT_PX = 8

/** 面板切换：往右边的面板切从右进，往左切从左进。位移比整页小 */
export function resolvePanelMotion(
  from: number | null | undefined,
  to: number,
  options: { reducedMotion: boolean },
): StepMotion | null {
  if (from == null || from === to)
    return null
  if (options.reducedMotion)
    return { x: 0, opacity: 0.6, duration: MOTION_MS.fast, easing: EASE_STANDARD }
  return { x: (to > from ? 1 : -1) * PANEL_SHIFT_PX, opacity: 0.4, duration: MOTION_MS.base, easing: EASE_STANDARD }
}

export type DeviceKind = `plain` | `mobile` | `desktop`

/** 由小到大：普通 < 手机 < 电脑。换到更大的外框时多放大一点，像「展开」 */
const DEVICE_ORDER: readonly DeviceKind[] = [`plain`, `mobile`, `desktop`]

export interface DeviceMotion {
  scale: number
  y: number
  opacity: number
  duration: number
  easing: string
}

/** 预览设备外框切换：新外框略小、略低、半透明地落到位 */
export function resolveDeviceMotion(
  from: DeviceKind | null | undefined,
  to: DeviceKind,
  options: { reducedMotion: boolean },
): DeviceMotion | null {
  if (!from || from === to)
    return null
  if (options.reducedMotion)
    return { scale: 1, y: 0, opacity: 0.6, duration: MOTION_MS.fast, easing: EASE_STANDARD }
  const grows = DEVICE_ORDER.indexOf(to) > DEVICE_ORDER.indexOf(from)
  return { scale: grows ? 0.955 : 0.975, y: 8, opacity: 0.4, duration: MOTION_MS.base, easing: EASE_STANDARD }
}
