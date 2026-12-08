import { MOTION_EASE } from '@/utils/motion-tokens'
import { EASE_STANDARD, MOTION_MS } from '@/utils/step-motion'

/*
 * AI 改写界面的动效参数（纯函数，不碰 DOM）。
 * 面板切换、列表浮起、预览落定、保存涟漪都在 utils/motion.ts 里；这里只补它们没有的：
 * 退出用的时长和曲线，以及修订栏、进度条、原句卡片各自的位移。
 * 时长和曲线来自 assets/motion.css（经 utils/motion-tokens.ts），这里不另写字面值。
 */

/** --mobi-dur-exit / --mobi-ease-exit */
export const MOTION_EXIT_MS = MOTION_MS.exit
export const EASE_EXIT = MOTION_EASE.exit

/** 修订栏从上方落下的位移，和面板切换的位移同一量级 */
export const AI_BAR_SHIFT_PX = 8

/** 原句卡片出现时从下方上移的距离（CSS 里用 translate 属性，不和卡片自己的 transform 冲突） */
export const AI_CARD_SHIFT_PX = 4

interface BarState {
  y: number
  opacity: number
}

export interface BarMotion {
  from: BarState
  to: BarState
  duration: number
  easing: string
}

/**
 * 修订栏出现 / 收起。出现和面板切换同参数（起始透明度 0.4、基准时长、标准曲线）；
 * 收起走退出时长和退出曲线。减少动态效果时不位移，只留很短的淡入淡出。
 */
export function resolveBarMotion(phase: `enter` | `exit`, options: { reducedMotion: boolean }): BarMotion {
  const up = options.reducedMotion ? 0 : -AI_BAR_SHIFT_PX
  if (phase === `enter`) {
    return {
      from: { y: up, opacity: options.reducedMotion ? 0.6 : 0.4 },
      to: { y: 0, opacity: 1 },
      duration: options.reducedMotion ? MOTION_MS.fast : MOTION_MS.base,
      easing: EASE_STANDARD,
    }
  }
  return {
    from: { y: 0, opacity: 1 },
    to: { y: up, opacity: 0 },
    duration: options.reducedMotion ? MOTION_MS.fast : MOTION_EXIT_MS,
    easing: options.reducedMotion ? EASE_STANDARD : EASE_EXIT,
  }
}

/** 纯淡出（折叠区收起等）：退出时长和退出曲线；减少动态效果时缩到最短 */
export function resolveFadeOut(options: { reducedMotion: boolean }): { duration: number, easing: string } {
  return options.reducedMotion
    ? { duration: MOTION_MS.fast, easing: EASE_STANDARD }
    : { duration: MOTION_EXIT_MS, easing: EASE_EXIT }
}

/** 点「全部保留」后，修订栏先留一个强调时长让计数处的涟漪播出来；减少动态效果时没有涟漪，不等 */
export function resolveKeepHold(options: { reducedMotion: boolean }): number {
  return options.reducedMotion ? 0 : MOTION_MS.emphasis
}

/** 进度条起点：刚发出请求、还不知道批数时也露出一小截，让人看出在进行 */
const PROGRESS_FLOOR = 0.08

/** 生成中细进度条的 scaleX：按已完成批数占比，不低于起点、不超过 1 */
export function resolveProgressScale(done: number, total: number): number {
  if (!total || total < 0)
    return PROGRESS_FLOOR
  return Math.min(1, Math.max(PROGRESS_FLOOR, done / total))
}
