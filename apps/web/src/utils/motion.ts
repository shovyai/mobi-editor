import type { DeviceMotion } from '@/utils/panel-motion'
import type { StepMotion } from '@/utils/step-motion'
import { resolveListEnter } from '@/utils/panel-motion'
import { EASE_STANDARD, MOTION_MS } from '@/utils/step-motion'

/*
 * 少量的 WAAPI 动效。只动 opacity / transform / box-shadow，不触发布局；
 * 全部先看用户有没有开「减少动态效果」，开了就只留步骤切换那一次很短的淡入。
 */

export function prefersReducedMotion() {
  return typeof window !== `undefined`
    && typeof window.matchMedia === `function`
    && window.matchMedia(`(prefers-reduced-motion: reduce)`).matches
}

function canAnimate(el: Element | null | undefined): el is Element {
  return Boolean(el) && typeof (el as Element).animate === `function`
}

/** 步骤切换：对新出现的页面播放一次方向入场 */
export function playStepEntry(el: Element | null | undefined, motion: StepMotion | null) {
  if (!motion || !canAnimate(el))
    return
  el.animate(
    [
      { opacity: motion.opacity, transform: `translateX(${motion.x}px)` },
      { opacity: 1, transform: `translateX(0)` },
    ],
    { duration: motion.duration, easing: motion.easing },
  )
}

/*
 * 异步页面（v-if 挂上的 defineAsyncComponent）入场：$el 在组件解析前只是注释节点，不能播。
 * 在 rAF 里取元素：rAF 回调在本帧绘制之前执行，微任务（组件解析、重渲染）都已跑完，
 * 元素一出现就在第一次绘制前 animate，不会先以 opacity 1 画一帧。用 setTimeout 等会让浏览器在插入和 animate 之间绘制。
 * 拿不到真元素就下一帧再试，最多 maxFrames 帧，用完静默放弃（加载失败时由页面自己的失败提示接管）。
 * 轮询期间 $el 可能先是加载占位或失败页的元素，它们也是真元素，直接对它们播放，可以接受。
 * 调用方要在 watch 回调里同步调用，让 rAF 在微任务阶段就注册好，不要先 await 别的东西。
 */
/** 等真元素最多等多少帧：约 1 秒（60fps），覆盖冷加载 chunk 的耗时；用完静默放弃 */
const STEP_ENTRY_MAX_FRAMES = 60

export function playStepEntryWhenReady(
  getEl: () => Element | null | undefined,
  motion: StepMotion | null,
  isStale: () => boolean,
  maxFrames = STEP_ENTRY_MAX_FRAMES,
) {
  if (!motion || typeof requestAnimationFrame !== `function`)
    return
  let frames = 0
  const tick = () => {
    if (isStale())
      return
    const el = getEl()
    if (el?.nodeType === Node.ELEMENT_NODE) {
      playStepEntry(el, motion)
      return
    }
    if (++frames < maxFrames)
      requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** 确认换主题后：预览像「定稿」一样轻轻落一下，让用户看清是哪一块变了 */
export function playPreviewSettle(el: Element | null | undefined) {
  if (prefersReducedMotion() || !canAnimate(el))
    return
  el.animate(
    [{ opacity: 0.55 }, { opacity: 1 }],
    { duration: MOTION_MS.base, easing: EASE_STANDARD },
  )
}

/** 保存时存档圆点漾出一圈朱砂涟漪 */
export function playSavePulse(el: Element | null | undefined) {
  if (prefersReducedMotion() || !canAnimate(el))
    return
  el.animate(
    [
      { boxShadow: `0 0 0 0 rgba(189, 63, 40, 0.45)` },
      { boxShadow: `0 0 0 6px rgba(189, 63, 40, 0)` },
    ],
    { duration: MOTION_MS.emphasis * 2, easing: EASE_STANDARD },
  )
}

/** 面板切换：和步骤入场同一种动法，只是位移更小（参数由 resolvePanelMotion 给） */
export function playPanelSwap(el: Element | null | undefined, motion: StepMotion | null) {
  playStepEntry(el, motion)
}

/**
 * 列表入场：前几项自下而上轻轻浮起，逐项错开。
 * 容器可能直接是列表，也可能外面还包了一层（卡片网格），所以「只有一个子元素时再往里一层」。
 */
export function playListEnter(container: Element | null | undefined) {
  if (!container)
    return
  let items = Array.from(container.children)
  if (items.length === 1 && items[0].children.length > 1)
    items = Array.from(items[0].children)
  playItemsEnter(items)
}

/** 给一组已经挑好的元素播放列表入场（展开折叠区时，只让新露出来的几行浮起） */
export function playItemsEnter(items: readonly Element[]) {
  for (const { index, delay } of resolveListEnter(items.length, prefersReducedMotion())) {
    const item = items[index]
    if (!canAnimate(item))
      continue
    item.animate(
      [
        { opacity: 0, transform: `translateY(8px)` },
        { opacity: 1, transform: `translateY(0)` },
      ],
      { duration: MOTION_MS.base, delay, easing: EASE_STANDARD, fill: `backwards` },
    )
  }
}

/** 预览设备外框切换：新外框从略小、略低的位置落到位 */
export function playDeviceEnter(el: Element | null | undefined, motion: DeviceMotion | null) {
  if (!motion || !canAnimate(el))
    return
  el.animate(
    [
      { opacity: motion.opacity, transform: `translateY(${motion.y}px) scale(${motion.scale})` },
      { opacity: 1, transform: `translateY(0) scale(1)` },
    ],
    { duration: motion.duration, easing: motion.easing },
  )
}
