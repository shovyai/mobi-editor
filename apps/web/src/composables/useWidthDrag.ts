import { computed, onScopeDispose, ref } from 'vue'
import { resizeByDelta } from '@/utils/panel-widths'

const KEY_STEP_PX = 16

interface WidthDragOptions {
  /** 当前（没在拖时）的宽度 */
  width: () => number
  /** 允许的范围；每次开始拖动时读一次，窗口变了就用新的 */
  limits: () => { min: number, max: number }
  /** 松手（或按方向键）时提交最终宽度，由调用方记下来 */
  commit: (px: number) => void
  /** 双击手柄：恢复默认宽度 */
  reset?: () => void
  /** 1：手柄在被调整那一块的右边，向右拖变宽；-1：手柄在左边，向右拖变窄 */
  direction?: 1 | -1
}

/**
 * 自己画的拖拽手柄（不在 reka 分栏里的那几处：稿子页导航、写页目录、排版页双屏中缝）。
 * 拖动中的宽度只存在 dragWidth 里，松手才提交，不会每移动一像素就写一次本地存储。
 */
export function useWidthDrag(options: WidthDragOptions) {
  const dragWidth = ref<number | null>(null)
  const dragging = computed(() => dragWidth.value !== null)
  const current = computed(() => dragWidth.value ?? options.width())
  const direction = options.direction ?? 1
  let cleanup: (() => void) | null = null

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0)
      return
    event.preventDefault()
    cleanup?.()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture?.(event.pointerId)
    const startX = event.clientX
    const startWidth = options.width()
    const { min, max } = options.limits()
    let moved = false
    dragWidth.value = startWidth
    const move = (e: PointerEvent) => {
      moved = true
      dragWidth.value = resizeByDelta(startWidth, (e.clientX - startX) * direction, min, max)
    }
    const end = () => {
      cleanup?.()
      cleanup = null
      const final = dragWidth.value
      dragWidth.value = null
      // 只点了一下没拖动：不提交，免得把默认宽度当成用户调过的宽度存下来
      if (moved && final !== null)
        options.commit(final)
    }
    handle.addEventListener(`pointermove`, move)
    handle.addEventListener(`pointerup`, end)
    handle.addEventListener(`pointercancel`, end)
    cleanup = () => {
      handle.removeEventListener(`pointermove`, move)
      handle.removeEventListener(`pointerup`, end)
      handle.removeEventListener(`pointercancel`, end)
    }
  }

  function onKeydown(event: KeyboardEvent) {
    const step = event.key === `ArrowLeft` ? -KEY_STEP_PX : event.key === `ArrowRight` ? KEY_STEP_PX : 0
    if (!step)
      return
    event.preventDefault()
    const { min, max } = options.limits()
    options.commit(resizeByDelta(options.width(), step * direction, min, max))
  }

  function onDblclick() {
    options.reset?.()
  }

  onScopeDispose(() => cleanup?.())

  return { dragWidth, dragging, current, onPointerDown, onKeydown, onDblclick }
}
