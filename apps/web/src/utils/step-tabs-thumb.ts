/**
 * 顶栏步骤条滑块的位置：滑块贴合当前标签的矩形，不另留内边距
 * （胶囊容器的内边距已经把左右留出来了，和手机端三步胶囊头的 .mobile-header__steps 同一手法）。
 * 纯函数只做减法，方便单测；真实量测用 getBoundingClientRect() 在组件里取数后传入。
 */
export interface StepThumbRect {
  x: number
  width: number
}

export function computeStepThumbRect(navLeft: number, tabLeft: number, tabWidth: number): StepThumbRect {
  return { x: tabLeft - navLeft, width: tabWidth }
}
