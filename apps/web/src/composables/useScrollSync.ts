import type { EditorView } from '@codemirror/view'
import type { Ref } from 'vue'

interface Scrollable {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

/** 滚到了多少：0 在顶，1 在底。内容没超出一屏时一直是 0 */
export function scrollRatio(el: Scrollable) {
  const range = el.scrollHeight - el.clientHeight
  return range > 0 ? Math.min(1, Math.max(0, el.scrollTop / range)) : 0
}

export function applyScrollRatio(el: Scrollable, ratio: number) {
  const range = el.scrollHeight - el.clientHeight
  if (range <= 0)
    return false
  el.scrollTop = Math.round(range * Math.min(1, Math.max(0, ratio)))
  return true
}

type ScrollPane = Scrollable & Pick<HTMLElement, `addEventListener` | `removeEventListener`>

/**
 * 两块能滚动的区域按滚动比例互相带着走。谁在被用户操作谁带着另一个，
 * 程序设置另一边的位置时会引发对方的 scroll 事件，用一个标记把它吞掉，不然两边互相拉扯。
 * 预览重绘会触发浏览器滚动锚定，所以只有用户真正操作（滚轮、触摸、按键）过的那一边才允许带动另一边。
 * 返回解除绑定的函数。
 */
export function bindScrollSync(first: ScrollPane, second: ScrollPane) {
  let driven: `first` | `second` | null = null
  let active: `first` | `second` = `first`
  let release = 0

  function drive(target: `first` | `second`, el: Scrollable, ratio: number) {
    driven = target
    applyScrollRatio(el, ratio)
    cancelAnimationFrame(release)
    release = requestAnimationFrame(() => {
      release = requestAnimationFrame(() => {
        driven = null
      })
    })
  }

  const activateFirst = () => { active = `first` }
  const activateSecond = () => { active = `second` }
  const intentEvents = [`wheel`, `pointerdown`, `touchstart`, `keydown`] as const

  const fromFirst = () => {
    if (active !== `first` || driven === `first`)
      return
    drive(`second`, second, scrollRatio(first))
  }
  const fromSecond = () => {
    if (active !== `second` || driven === `second`)
      return
    drive(`first`, first, scrollRatio(second))
  }

  first.addEventListener(`scroll`, fromFirst, { passive: true })
  second.addEventListener(`scroll`, fromSecond, { passive: true })
  for (const event of intentEvents) {
    first.addEventListener(event, activateFirst, { passive: true })
    second.addEventListener(event, activateSecond, { passive: true })
  }

  return () => {
    first.removeEventListener(`scroll`, fromFirst)
    second.removeEventListener(`scroll`, fromSecond)
    for (const event of intentEvents) {
      first.removeEventListener(event, activateFirst)
      second.removeEventListener(event, activateSecond)
    }
    cancelAnimationFrame(release)
    driven = null
  }
}

/** 写页编辑区和原文预览一起滚 */
export function useScrollSync(editor: Ref<EditorView | null | undefined>, preview: Ref<HTMLElement | null | undefined>, enabled: Ref<boolean>) {
  watchEffect((onCleanup) => {
    const view = editor.value
    const pane = preview.value
    if (!enabled.value || !view || !pane)
      return
    onCleanup(bindScrollSync(view.scrollDOM, pane))
  })
}

/** 排版页双屏：左边手机屏的副本和右边电脑屏的真实预览一起滚 */
export function usePaneScrollSync(first: Ref<HTMLElement | null | undefined>, second: Ref<HTMLElement | null | undefined>, enabled: Ref<boolean>) {
  watchEffect((onCleanup) => {
    const a = first.value
    const b = second.value
    if (!enabled.value || !a || !b)
      return
    onCleanup(bindScrollSync(a, b))
  })
}
