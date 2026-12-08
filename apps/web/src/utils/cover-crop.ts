/** 公众号封面的两种裁剪：订阅号消息列表的 2.35:1 大图，和转发 / 小图用的 1:1 */
export type CoverRatioId = `c235` | `c11`

export const COVER_RATIOS: Record<CoverRatioId, { ratio: number, label: string, hint: string }> = {
  c235: { ratio: 2.35, label: `2.35 : 1`, hint: `订阅号消息列表的大图` },
  c11: { ratio: 1, label: `1 : 1`, hint: `转发卡片和小图` },
}

/** 相对原图的位置和大小，都是 0 到 1 的小数 */
export interface CropRect {
  x: number
  y: number
  w: number
  h: number
}

export type CoverCrops = Partial<Record<CoverRatioId, CropRect>>

const MIN_SIDE = 0.1

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** 在原图里能放下的最大裁剪框（保持比例），居中 */
export function maxCrop(imageWidth: number, imageHeight: number, ratio: number): CropRect {
  const imageRatio = imageWidth / imageHeight
  if (imageRatio >= ratio) {
    const w = ratio / imageRatio
    return { x: (1 - w) / 2, y: 0, w, h: 1 }
  }
  const h = imageRatio / ratio
  return { x: 0, y: (1 - h) / 2, w: 1, h }
}

/** 默认就是居中的最大框，和公众号不动手时的样子一致 */
export function initialCrop(imageWidth: number, imageHeight: number, ratio: number) {
  return maxCrop(imageWidth, imageHeight, ratio)
}

/** 拖动：dx、dy 是相对原图的位移（0 到 1），框不能出图 */
export function moveCrop(rect: CropRect, dx: number, dy: number): CropRect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, 1 - rect.w),
    y: clamp(rect.y + dy, 0, 1 - rect.h),
  }
}

/** 缩放：factor 小于 1 框变小（裁得更紧），大于 1 变大；围绕框中心，保持比例，不超出原图 */
export function zoomCrop(rect: CropRect, factor: number, imageWidth: number, imageHeight: number, ratio: number): CropRect {
  const largest = maxCrop(imageWidth, imageHeight, ratio)
  const minW = Math.min(largest.w, Math.max(MIN_SIDE, (MIN_SIDE * imageHeight * ratio) / imageWidth))
  const nextW = clamp(rect.w * factor, minW, largest.w)
  const nextH = (nextW * imageWidth) / (ratio * imageHeight)
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  return {
    w: nextW,
    h: nextH,
    x: clamp(cx - nextW / 2, 0, 1 - nextW),
    y: clamp(cy - nextH / 2, 0, 1 - nextH),
  }
}

/** 框相对最大框的缩放程度：1 是最大（不裁），越小裁得越紧。给滑块用 */
export function zoomLevel(rect: CropRect, imageWidth: number, imageHeight: number, ratio: number) {
  return rect.w / maxCrop(imageWidth, imageHeight, ratio).w
}

function fixed(value: number) {
  return String(Number(clamp(value, 0, 1).toFixed(6)))
}

/** 交给公众号草稿接口的写法：X1_Y1_X2_Y2 */
export function toPicCrop(rect: CropRect) {
  return `${fixed(rect.x)}_${fixed(rect.y)}_${fixed(rect.x + rect.w)}_${fixed(rect.y + rect.h)}`
}

/** 只把用户真的动过的裁剪发给服务端；没动就让公众号用自己的默认居中裁剪 */
export function coverCropPayload(crops: CoverCrops) {
  const payload: { c235?: string, c11?: string } = {}
  if (crops.c235)
    payload.c235 = toPicCrop(crops.c235)
  if (crops.c11)
    payload.c11 = toPicCrop(crops.c11)
  return payload.c235 || payload.c11 ? payload : undefined
}

/** 预览小框里放图的样式：让裁剪框刚好铺满小框 */
export function cropFrameStyle(rect: CropRect) {
  return {
    width: `${(100 / rect.w).toFixed(4)}%`,
    left: `${((-rect.x / rect.w) * 100).toFixed(4)}%`,
    top: `${((-rect.y / rect.h) * 100).toFixed(4)}%`,
  }
}
