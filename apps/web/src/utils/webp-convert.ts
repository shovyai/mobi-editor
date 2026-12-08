export function isWebp(file: Blob & { name?: string }) {
  return file.type.toLowerCase() === `image/webp` || /\.webp(?:$|\?)/i.test(file.name ?? ``)
}

/**
 * 公众号和图片空间都不收 WebP。外链图是 WebP 时，在浏览器里转成 JPEG 再传：
 * 先铺白底再画，透明部分变白而不是变黑；扩展名一并改掉。
 */
export async function webpToJpeg(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement(`canvas`)
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext(`2d`)
    if (!context)
      throw new Error(`图片处理失败`)
    context.fillStyle = `#fff`
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, `image/jpeg`, 0.92))
    if (!blob)
      throw new Error(`图片处理失败`)
    const base = file.name.replace(/\.webp.*$/i, ``) || `image`
    return new File([blob], `${base}.jpg`, { type: `image/jpeg` })
  }
  finally {
    bitmap.close()
  }
}
