import type { Directive } from 'vue'
import type { ThumbBox, ThumbMode } from '@/utils/panel-motion'
import { measureThumb, resolveThumbStart } from '@/utils/panel-motion'
import './sliding-thumb.css'

/*
 * v-sliding-thumb：给分段控件 / 标签栏加一块会滑到选中项下面的滑块。
 * 用法：<div v-sliding-thumb> 或 <div v-sliding-thumb="'underline'">。
 * 切换时整个控件会被重建的（主题 / 组件开关），加个名字：v-sliding-thumb:left-switch，滑块会从上一个实例的位置滑过来。
 * 选中项按项目里已有的几种写法识别：.is-on、aria-pressed、data-active、aria-selected。
 */

const ACTIVE_SELECTOR = `:scope > .is-on, :scope > [aria-pressed="true"], :scope > [data-active="true"], :scope > [aria-selected="true"]`

interface ThumbState {
  thumb: HTMLElement
  mode: ThumbMode
  key?: string
  box?: ThumbBox
  mutation: MutationObserver
  resize: ResizeObserver
  frame: number
}

const states = new WeakMap<HTMLElement, ThumbState>()

// 被销毁的控件留下的最后位置，按名字存；短时间内同名的新实例从这里开始滑
const lastBoxes = new Map<string, { mode: ThumbMode, box: ThumbBox, at: number }>()

function activeItem(el: HTMLElement) {
  return el.querySelector<HTMLElement>(ACTIVE_SELECTOR)
}

// 只在真的变了才改 class：class 的改动会触发自己监听的 MutationObserver，重复写会陷入循环
function setVisible(thumb: HTMLElement, visible: boolean) {
  if (thumb.classList.contains(`is-visible`) !== visible)
    thumb.classList.toggle(`is-visible`, visible)
}

function place(el: HTMLElement, state: ThumbState) {
  const active = activeItem(el)
  // 没有选中项（或容器被隐藏、量不出宽度）：滑块淡出
  if (!active || el.offsetWidth === 0 || active.offsetWidth === 0) {
    setVisible(state.thumb, false)
    return
  }
  const box = measureThumb(state.mode, active)
  state.box = box
  state.thumb.style.transform = `translate(${box.x}px, ${box.y}px)`
  state.thumb.style.width = `${box.width}px`
  state.thumb.style.height = `${box.height}px`
  setVisible(state.thumb, true)

  // 可横向滚动的标签栏：选中项跑到可视区外时带回来
  if (state.mode === `underline` && el.scrollWidth > el.clientWidth) {
    const left = active.offsetLeft
    const right = left + active.offsetWidth
    if (left < el.scrollLeft)
      el.scrollTo({ left: Math.max(0, left - 12), behavior: `smooth` })
    else if (right > el.scrollLeft + el.clientWidth)
      el.scrollTo({ left: right - el.clientWidth + 12, behavior: `smooth` })
  }
}

function schedule(el: HTMLElement, state: ThumbState) {
  cancelAnimationFrame(state.frame)
  state.frame = requestAnimationFrame(() => place(el, state))
}

export const vSlidingThumb: Directive<HTMLElement, ThumbMode | undefined> = {
  mounted(el, binding) {
    const mode: ThumbMode = binding.value === `underline` ? `underline` : `segment`
    const thumb = document.createElement(`span`)
    thumb.className = `sliding-thumb sliding-thumb--${mode}`
    thumb.setAttribute(`aria-hidden`, `true`)
    el.classList.add(`has-thumb`, `has-thumb--${mode}`)
    el.prepend(thumb)

    const state: ThumbState = {
      thumb,
      mode,
      key: binding.arg,
      frame: 0,
      mutation: new MutationObserver((records) => {
        if (records.every(record => record.target === thumb))
          return
        schedule(el, state)
      }),
      resize: new ResizeObserver(() => schedule(el, state)),
    }
    states.set(el, state)

    // 滑块自己的 class / style 变化不算（会自触发）：回调里先排除只由滑块引起的记录
    state.mutation.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: [`class`, `aria-pressed`, `aria-selected`, `data-active`] })
    state.resize.observe(el)

    // 控件刚被重建：先把滑块放回上一个实例的位置，再滑到新位置
    const start = state.key ? resolveThumbStart(lastBoxes.get(state.key), mode, Date.now()) : null
    if (start) {
      thumb.style.transform = `translate(${start.x}px, ${start.y}px)`
      thumb.style.width = `${start.width}px`
      thumb.style.height = `${start.height}px`
      thumb.classList.add(`is-visible`)
      // 读一次布局，让起点先生效，之后的改动才会走过渡
      void thumb.offsetWidth
      thumb.classList.add(`is-ready`)
      place(el, state)
      return
    }

    place(el, state)
    // 第一次量好之后再开过渡
    requestAnimationFrame(() => thumb.classList.add(`is-ready`))
  },
  unmounted(el) {
    const state = states.get(el)
    if (!state)
      return
    cancelAnimationFrame(state.frame)
    if (state.key && state.box)
      lastBoxes.set(state.key, { mode: state.mode, box: state.box, at: Date.now() })
    state.mutation.disconnect()
    state.resize.disconnect()
    states.delete(el)
  },
}
