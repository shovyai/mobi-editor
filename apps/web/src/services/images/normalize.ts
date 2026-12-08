import { isWebp } from '@/utils/webp-convert'

export type NormalizeKind = `pass` | `webp` | `svg` | `heic` | `unsupported`

const MAX_BYTES = 10 * 1024 * 1024
const SVG_LONG_EDGE = 2000

export const HEIC_MESSAGE = `HEIC 照片请先转成 JPG（iPhone 可在「设置 → 相机 → 格式」选「兼容性最佳」）`
export const UNSUPPORTED_MESSAGE = `只能用 JPG、PNG、GIF、WebP 或 SVG 图片`

/** 规范化拒收时抛出，`code` 是转存队列「不重试」集合里认的错误码 */
export class NormalizeError extends Error {
  constructor(message: string, readonly code: `HEIC` | `UNSUPPORTED`) {
    super(message)
    this.name = `NormalizeError`
  }
}

export function normalizeKind(file: File): NormalizeKind {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  if (type === `image/heic` || type === `image/heif` || /\.hei[cf]$/.test(name))
    return `heic`
  if (isWebp(file))
    return `webp`
  if (type === `image/svg+xml` || name.endsWith(`.svg`))
    return `svg`
  if ([`image/jpeg`, `image/png`, `image/gif`].includes(type) || /\.(?:jpe?g|png|gif)$/.test(name))
    return `pass`
  return `unsupported`
}

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = context.getImageData(0, 0, width, height)
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 255)
      return true
  }
  return false
}

async function canvasToFile(canvas: HTMLCanvasElement, baseName: string, type: `image/jpeg` | `image/png`) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, type === `image/jpeg` ? 0.92 : undefined))
  if (!blob)
    throw new Error(`图片处理失败`)
  return new File([blob], `${baseName}.${type === `image/png` ? `png` : `jpg`}`, { type })
}

function baseNameOf(file: File) {
  return file.name.replace(/\.[^.]+$/, ``) || `image`
}

/** 按像素尺寸画到画布上，有透明导出 PNG，否则 JPG；超过 longEdge 时等比缩小，不放大 */
function drawToFile(source: CanvasImageSource, width: number, height: number, baseName: string, longEdge?: number) {
  const scale = longEdge ? Math.min(1, longEdge / Math.max(width, height)) : 1
  const canvas = document.createElement(`canvas`)
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext(`2d`, { willReadFrequently: true })
  if (!context)
    throw new Error(`图片处理失败`)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const type = hasTransparency(context, canvas.width, canvas.height) ? `image/png` : `image/jpeg`
  return canvasToFile(canvas, baseName, type)
}

async function rasterizeBitmap(file: File) {
  const bitmap = await createImageBitmap(file)
  try {
    return drawToFile(bitmap, bitmap.width, bitmap.height, baseNameOf(file))
  }
  finally {
    bitmap.close()
  }
}

export const SVG_DECODE_MESSAGE = `这个 SVG 打不开，请换成 PNG 或 JPG 再试`
/** 既没有宽高也没有 viewBox 的 SVG，浏览器自己也按 300×150 渲染 */
const SVG_DEFAULT_SIZE = { width: 300, height: 150 }

/** 只认无单位或 px 的正数；百分比、mm、em 等没法换算成像素，当作没写 */
function parseSvgLength(value: string | null) {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?|\.\d+)(?:px)?$/i)
  const length = match ? Number(match[1]) : 0
  return length > 0 ? length : 0
}

/** Chrome 对只有 viewBox 的 SVG 可能给出 naturalWidth 为 0，这时自己读根元素的 width / height / viewBox */
async function readSvgSize(file: File) {
  try {
    const root = new DOMParser().parseFromString(await file.text(), `image/svg+xml`).documentElement
    if (root.localName !== `svg`)
      return SVG_DEFAULT_SIZE
    let width = parseSvgLength(root.getAttribute(`width`))
    let height = parseSvgLength(root.getAttribute(`height`))
    const box = root.getAttribute(`viewBox`)?.trim().split(/[\s,]+/).map(Number)
    const boxWidth = box?.length === 4 && box[2] > 0 ? box[2] : 0
    const boxHeight = box?.length === 4 && box[3] > 0 ? box[3] : 0
    if (boxWidth && boxHeight) {
      if (!width && !height) {
        width = boxWidth
        height = boxHeight
      }
      else if (!height) {
        height = width * boxHeight / boxWidth
      }
      else if (!width) {
        width = height * boxWidth / boxHeight
      }
    }
    return { width: width || SVG_DEFAULT_SIZE.width, height: height || SVG_DEFAULT_SIZE.height }
  }
  catch {
    return SVG_DEFAULT_SIZE
  }
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new NormalizeError(SVG_DECODE_MESSAGE, `UNSUPPORTED`))
    image.src = url
  })
}

/** Chrome 的 createImageBitmap 解不了 SVG Blob，改走 <img>；用完立刻释放对象地址 */
async function rasterizeSvg(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    const size = image.naturalWidth > 0 && image.naturalHeight > 0
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : await readSvgSize(file)
    return await drawToFile(image, size.width, size.height, baseNameOf(file), SVG_LONG_EDGE)
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * 把任何能进图片空间的图变成 JPG / PNG / GIF：
 * WebP、SVG 在浏览器里转；有透明就出 PNG，否则 JPG；HEIC 和其他格式抛出带说明的错误。
 * 超过 10MB 的 JPG / PNG 交给后面的 prepareAssetFile 缩放。
 */
export async function normalizeImageFile(file: File): Promise<File> {
  const kind = normalizeKind(file)
  if (kind === `pass`)
    return file
  if (kind === `webp`)
    return rasterizeBitmap(file)
  if (kind === `svg`)
    return rasterizeSvg(file)
  if (kind === `heic`)
    throw new NormalizeError(HEIC_MESSAGE, `HEIC`)
  throw new NormalizeError(UNSUPPORTED_MESSAGE, `UNSUPPORTED`)
}

export { MAX_BYTES as NORMALIZE_MAX_BYTES }
