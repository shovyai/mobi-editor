import type { Directive } from 'vue'
import { playListEnter } from '@/utils/motion'

/**
 * v-list-enter：容器挂载时，让里面的前几项自下而上轻轻浮起、逐项错开。
 * 和主题库、组件库的列表入场是同一个函数，减少动态效果时它自己会降级。
 * 结果刷新时给容器换一个 :key 就会重新播放。
 */
export const vListEnter: Directive<HTMLElement> = {
  mounted: el => playListEnter(el),
}
