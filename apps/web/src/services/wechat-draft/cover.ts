const LIMIT = Math.floor(1.5 * 1024 * 1024)
const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.65, 0.6]

export interface CoverSource {
  width: number
  height: number
  source: CanvasImageSource
}

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ``
  const step = 0x8000
  for (let index = 0; index < bytes.length; index += step)
    binary += String.fromCharCode(...bytes.subarray(index, index + step))
  return btoa(binary)
}

function scaled(width: number, height: number) {
  const edge = Math.max(width, height)
  if (edge <= 1600)
    return { width, height }
  const ratio = 1600 / edge
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

async function loadInBrowser(file: Blob): Promise<CoverSource> {
  if (typeof createImageBitmap === `function`) {
    const bitmap = await createImageBitmap(file)
    return { width: bitmap.width, height: bitmap.height, source: bitmap }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error(`封面无法读取`))
      element.src = url
    })
    return { width: image.naturalWidth, height: image.naturalHeight, source: image }
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

async function encodeInBrowser(source: CanvasImageSource, width: number, height: number, quality: number) {
  const canvas = document.createElement(`canvas`)
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext(`2d`)
  if (!context)
    throw new Error(`封面无法读取`)
  context.drawImage(source, 0, 0, width, height)
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error(`封面无法读取`)), `image/jpeg`, quality)
  })
  return blob
}

export const DRAFT_BODY_BUDGET = 3 * 1024 * 1024 - 16 * 1024
const COVER_TOO_LONG = `正文太长，放不下封面：请换一张更小的封面，或选正文里的图做封面`

export function jsonByteSize(value: unknown) {
  return new Blob([JSON.stringify(value)]).size
}

function bytesFromBase64(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index)
  return bytes
}

export async function compressCoverFile(file: Blob, deps?: {
  load?: (file: Blob) => Promise<CoverSource>
  encode?: (source: CanvasImageSource, width: number, height: number, quality: number) => Promise<Blob>
  maxBytes?: number
}) {
  const load = deps?.load ?? loadInBrowser
  const encode = deps?.encode ?? encodeInBrowser
  const limit = deps?.maxBytes ?? LIMIT
  const loaded = await load(file)
  const size = scaled(loaded.width, loaded.height)
  const keepOriginal = (file.type === `image/jpeg` || file.type === `image/png`)
    && file.size <= limit
    && size.width === loaded.width
    && size.height === loaded.height
  if (keepOriginal)
    return blobToBase64(file)
  let best: Blob | null = null
  for (const quality of QUALITIES) {
    const blob = await encode(loaded.source, size.width, size.height, quality)
    best = blob
    if (blob.size <= limit)
      break
  }
  if (!best || best.size > limit)
    throw new Error(`封面太大，请换一张小一点的图`)
  return blobToBase64(best)
}

export async function fitDraftPayload<T extends { cover: { src: string } | { upload: string } }>(
  body: T,
  deps?: Parameters<typeof compressCoverFile>[1],
) {
  if (jsonByteSize(body) <= DRAFT_BODY_BUDGET)
    return body
  if (!(`upload` in body.cover))
    throw new Error(COVER_TOO_LONG)
  const blob = new Blob([bytesFromBase64(body.cover.upload)], { type: `image/jpeg` })
  for (const maxBytes of [1_000_000, 700_000, 400_000, 200_000, 120_000, 80_000]) {
    try {
      const upload = await compressCoverFile(blob, { ...deps, maxBytes })
      const next = { ...body, cover: { upload } }
      if (jsonByteSize(next) <= DRAFT_BODY_BUDGET)
        return next
    }
    catch {
      continue
    }
  }
  throw new Error(COVER_TOO_LONG)
}
