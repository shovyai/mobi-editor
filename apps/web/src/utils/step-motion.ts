import { MOTION_EASE, MOTION_MS } from '@/utils/motion-tokens'

/*
 * 步骤切换的动效参数（纯函数，不碰 DOM）。
 * 时长和曲线不在这里定义：它们来自 assets/motion.css，经 utils/motion-tokens.ts 读进来。
 * 这里重新导出，是为了让 panel-motion、motion、ai-motion 等原有的 import 不用改。
 */

export { MOTION_MS }
export const EASE_STANDARD = MOTION_EASE.standard

export type MotionStep = `drafts` | `write` | `layout` | `publish`

/** 从左到右的「阅读顺序」：稿子库在「写」的左边 */
const ORDER: readonly MotionStep[] = [`drafts`, `write`, `layout`, `publish`]

/** 入场位移：够看出方向，又不会让整页晃动 */
const SHIFT_PX = 12

export interface StepMotion {
  /** 起始水平位移（px）：正数从右边进来，负数从左边进来 */
  x: number
  /** 起始透明度：不取 0，避免闪出一瞬间的空白 */
  opacity: number
  duration: number
  easing: string
}

export function resolveStepMotion(
  from: MotionStep | null | undefined,
  to: MotionStep,
  options: { reducedMotion: boolean },
): StepMotion | null {
  if (!from || from === to)
    return null

  // 用户要求减少动态效果：不位移，只留一次很短的淡入
  if (options.reducedMotion)
    return { x: 0, opacity: 0.6, duration: MOTION_MS.fast, easing: EASE_STANDARD }

  const direction = ORDER.indexOf(to) > ORDER.indexOf(from) ? 1 : -1
  return { x: direction * SHIFT_PX, opacity: 0.4, duration: MOTION_MS.base, easing: EASE_STANDARD }
}

/** 连续打字时每次保存都漾一圈会很吵：离上一次不到这么久就不再漾 */
const SAVE_PULSE_GAP_MS = 2000

export function shouldPulseSave(now: number, lastPulseAt: number) {
  return now - lastPulseAt >= SAVE_PULSE_GAP_MS
}
