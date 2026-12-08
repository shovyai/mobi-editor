import sharp from 'sharp'

const MAX_INPUT_PIXELS = 40_000_000

export function imagePipeline() {
  return sharp({ limitInputPixels: MAX_INPUT_PIXELS }).autoOrient()
}

export async function localImageProcessor(body: Buffer, process: string): Promise<Buffer | null> {
  const longEdge = Math.min(8192, Number(/(?:^|[,/])l_(\d+)/.exec(process)?.[1] ?? 0))
  const quality = Math.min(100, Math.max(10, Number(/(?:^|[,/])q_(\d+)/.exec(process)?.[1] ?? 85)))
  try {
    const pipeline = imagePipeline()
    if (longEdge)
      pipeline.resize(longEdge, longEdge, { fit: `inside`, withoutEnlargement: true })
    const result = pipeline.jpeg({ quality }).toBuffer()
    pipeline.end(body)
    return await result
  }
  catch {
    return null
  }
}
