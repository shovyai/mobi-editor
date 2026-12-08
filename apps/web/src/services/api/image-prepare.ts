import type { AssetMime } from './image-file'
import { extensionForMime, fitWithin, normalizeAssetMime, sha256Hex } from './image-file'

export interface PreparedAsset {
  file: File
  mime: AssetMime
  sha256: string
  width: number
  height: number
}

function loadImage(file: File) {
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.src = url
  return image.decode().then(() => {
    URL.revokeObjectURL(url)
    return image
  }).catch((error) => {
    URL.revokeObjectURL(url)
    throw error
  })
}

async function blobFromCanvas(canvas: HTMLCanvasElement, type: `image/jpeg` | `image/png`, quality?: number) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
  if (!blob)
    throw new Error(`图片处理失败`)
  return blob
}

export async function prepareAssetFile(file: File): Promise<PreparedAsset> {
  const mime = normalizeAssetMime(file.type, file.name)
  if (!mime)
    throw new Error(`目前只接受 JPG、PNG 和 GIF`)
  if (file.size > 10 * 1024 * 1024)
    throw new Error(`图片大小不能超过 10MB`)

  if (mime === `image/gif`) {
    const image = await loadImage(file)
    const bytes = await file.arrayBuffer()
    return {
      file,
      mime,
      sha256: await sha256Hex(bytes),
      width: image.naturalWidth,
      height: image.naturalHeight,
    }
  }

  const image = await loadImage(file)
  const fitted = fitWithin(image.naturalWidth, image.naturalHeight)
  const canvas = document.createElement(`canvas`)
  canvas.width = fitted.width
  canvas.height = fitted.height
  const context = canvas.getContext(`2d`)
  if (!context)
    throw new Error(`图片处理失败`)
  context.drawImage(image, 0, 0, fitted.width, fitted.height)
  const outputMime = mime
  const blob = await blobFromCanvas(canvas, outputMime, outputMime === `image/jpeg` ? 0.85 : undefined)
  if (blob.size > 10 * 1024 * 1024)
    throw new Error(`处理后仍超过 10MB，请换一张小一些的图`)
  const next = new File([blob], `${file.name.replace(/\.[^.]+$/u, ``)}.${extensionForMime(outputMime)}`, { type: outputMime })
  return {
    file: next,
    mime: outputMime,
    sha256: await sha256Hex(await next.arrayBuffer()),
    width: fitted.width,
    height: fitted.height,
  }
}
