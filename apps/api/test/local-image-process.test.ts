import sharp from 'sharp'
import { expect, it } from 'vitest'
import { localImageProcessor } from '../src/wechat-draft/local-image-process'

it(`bounds both dimensions, auto-orients and applies JPEG quality on any platform`, async () => {
  const png = await sharp({ create: { width: 400, height: 200, channels: 3, background: `red` } }).png().withMetadata({ orientation: 6 }).toBuffer()
  const output = await localImageProcessor(png, `image/resize,l_100/format,jpg/quality,q_30`)
  expect(output).not.toBeNull()
  expect(await sharp(output!).metadata()).toMatchObject({ format: `jpeg`, width: 50, height: 100 })
  const highQuality = await localImageProcessor(png, `image/resize,l_100/format,jpg/quality,q_95`)
  expect(highQuality).not.toEqual(output)
})

it(`returns null for invalid image bytes`, async () => {
  expect(await localImageProcessor(Buffer.from(`not an image`), `image/resize,l_1600/format,jpg/quality,q_70`)).toBeNull()
})
