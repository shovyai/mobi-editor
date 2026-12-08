/**
 * 预览里手机外壳的尺寸：iPhone 15 Pro Max，屏幕 430 × 932（CSS 逻辑像素，Apple 公布的物理分辨率 ÷ 3），
 * 外框每边 10px。放不下时整体等比缩小，长宽比不变，不放大。
 */
export const PHONE_SCREEN = { width: 430, height: 932 } as const

/** 手机外框的 10px 边框 */
export const PHONE_BEZEL_PX = 10

export const PHONE_FRAME_WIDTH = PHONE_SCREEN.width + PHONE_BEZEL_PX * 2
export const PHONE_FRAME_HEIGHT = PHONE_SCREEN.height + PHONE_BEZEL_PX * 2

/** 在 availWidth × availHeight 的空间里放下手机外框：等比缩小到放得下为止，最多原尺寸 */
export function fitPhoneFrame(availWidth: number, availHeight: number) {
  const scale = Math.min(
    1,
    Math.max(availWidth, 1) / PHONE_FRAME_WIDTH,
    Math.max(availHeight, 1) / PHONE_FRAME_HEIGHT,
  )
  return { width: PHONE_FRAME_WIDTH * scale, height: PHONE_FRAME_HEIGHT * scale }
}
