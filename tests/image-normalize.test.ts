import { afterEach, describe, expect, it, vi } from 'vitest'
import { unsupportedImageMessage } from '../apps/web/src/services/api/image-space-rules'
import { HEIC_MESSAGE, NormalizeError, normalizeImageFile, normalizeKind, UNSUPPORTED_MESSAGE } from '../apps/web/src/services/images/normalize'

function file(name: string, type: string) {
  return new File([new Uint8Array([1])], name, { type })
}

describe(`normalizeKind`, () => {
  it.each([
    [`a.jpg`, `image/jpeg`, `pass`],
    [`a.png`, `image/png`, `pass`],
    [`a.gif`, `image/gif`, `pass`],
    [`a.webp`, `image/webp`, `webp`],
    [`a.webp`, ``, `webp`],
    [`a.svg`, `image/svg+xml`, `svg`],
    [`a.heic`, `image/heic`, `heic`],
    [`a.HEIF`, ``, `heic`],
    [`a.bmp`, `image/bmp`, `unsupported`],
  ])(`%s (%s) → %s`, (name, type, kind) => {
    expect(normalizeKind(file(name, type))).toBe(kind)
  })
})

describe(`unsupportedImageMessage`, () => {
  it(`webp 和 svg 不再拒收，heic 仍拒收并说清怎么改`, () => {
    expect(unsupportedImageMessage(file(`a.webp`, `image/webp`))).toBe(``)
    expect(unsupportedImageMessage(file(`a.svg`, `image/svg+xml`))).toBe(``)
    expect(unsupportedImageMessage(file(`a.heic`, `image/heic`))).toContain(`兼容性最佳`)
  })
})

describe(`normalizeImageFile 拒收`, () => {
  it(`heic 抛带 HEIC 错误码的错误，消息不变`, async () => {
    await expect(normalizeImageFile(file(`a.heic`, `image/heic`))).rejects.toMatchObject({ code: `HEIC`, message: HEIC_MESSAGE })
  })

  it(`不支持的格式抛带 UNSUPPORTED 错误码的错误，消息不变`, async () => {
    await expect(normalizeImageFile(file(`a.bmp`, `image/bmp`))).rejects.toMatchObject({ code: `UNSUPPORTED`, message: UNSUPPORTED_MESSAGE })
  })

  it(`拒收错误仍是 Error 的子类`, async () => {
    await expect(normalizeImageFile(file(`a.heic`, `image/heic`))).rejects.toBeInstanceOf(Error)
  })
})

// jsdom 不会真的解码图片，也没有 canvas 绘制：用最小替身把 SVG 的解码和导出跑通
function stubSvgEnvironment(options: { natural?: [number, number], fail?: boolean, alpha?: number } = {}) {
  const { natural = [0, 0], fail = false, alpha = 255 } = options
  const createImageBitmap = vi.fn(async () => ({ width: 1, height: 1, close: vi.fn() }))
  vi.stubGlobal(`createImageBitmap`, createImageBitmap)
  const revoke = vi.fn()
  Object.assign(URL, { createObjectURL: vi.fn(() => `blob:svg`), revokeObjectURL: revoke })
  const drawn: Array<[number, number, number, number]> = []
  class FakeImage {
    naturalWidth = natural[0]
    naturalHeight = natural[1]
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    get src() {
      return ``
    }

    set src(_value: string) {
      queueMicrotask(() => (fail ? this.onerror?.() : this.onload?.()))
    }
  }
  vi.stubGlobal(`Image`, FakeImage)
  vi.spyOn(HTMLCanvasElement.prototype, `getContext`).mockImplementation((() => ({
    drawImage: (_image: unknown, ...rest: [number, number, number, number]) => drawn.push(rest),
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, alpha]) }),
  })) as never)
  vi.spyOn(HTMLCanvasElement.prototype, `toBlob`).mockImplementation(((callback: BlobCallback, type?: string) => {
    callback(new Blob([`x`], { type }))
  }) as never)
  return { createImageBitmap, revoke, drawn }
}

function svg(content: string, name = `a.svg`) {
  return new File([content], name, { type: `image/svg+xml` })
}

describe(`normalizeImageFile 的 svg 分支`, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(URL, `createObjectURL`)
    Reflect.deleteProperty(URL, `revokeObjectURL`)
  })

  it(`浏览器给出了固有尺寸时直接用，长边超过 2000 则等比缩小`, async () => {
    const env = stubSvgEnvironment({ natural: [4000, 1000] })
    const out = await normalizeImageFile(svg(`<svg width="4000" height="1000"/>`))
    expect(out.type).toBe(`image/jpeg`)
    expect(out.name).toBe(`a.jpg`)
    expect(env.drawn[0]).toEqual([0, 0, 2000, 500])
    expect(env.createImageBitmap).not.toHaveBeenCalled()
    expect(env.revoke).toHaveBeenCalledWith(`blob:svg`)
  })

  it(`长边不到 2000 时不放大`, async () => {
    const env = stubSvgEnvironment({ natural: [300, 200] })
    await normalizeImageFile(svg(`<svg width="300" height="200"/>`))
    expect(env.drawn[0]).toEqual([0, 0, 300, 200])
  })

  it(`naturalWidth 为 0 且只有 viewBox 时，按 viewBox 的尺寸`, async () => {
    const env = stubSvgEnvironment()
    await normalizeImageFile(svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4000 1000"><rect/></svg>`))
    expect(env.drawn[0]).toEqual([0, 0, 2000, 500])
    expect(env.createImageBitmap).not.toHaveBeenCalled()
  })

  it(`只写了一个边加 viewBox 时，另一个边按 viewBox 的比例算`, async () => {
    const env = stubSvgEnvironment()
    await normalizeImageFile(svg(`<svg viewBox="0 0 200 100" width="400"/>`))
    expect(env.drawn[0]).toEqual([0, 0, 400, 200])
  })

  it(`宽高带百分比或其他单位时忽略，退回 viewBox`, async () => {
    const env = stubSvgEnvironment()
    await normalizeImageFile(svg(`<svg width="100%" height="10mm" viewBox="0 0 120 60"/>`))
    expect(env.drawn[0]).toEqual([0, 0, 120, 60])
  })

  it(`什么尺寸都没有时用浏览器默认的 300×150`, async () => {
    const env = stubSvgEnvironment()
    await normalizeImageFile(svg(`<svg xmlns="http://www.w3.org/2000/svg"><circle/></svg>`))
    expect(env.drawn[0]).toEqual([0, 0, 300, 150])
  })

  it(`有透明像素时导出 png`, async () => {
    stubSvgEnvironment({ natural: [100, 100], alpha: 0 })
    const out = await normalizeImageFile(svg(`<svg width="100" height="100"/>`, `logo.svg`))
    expect(out.type).toBe(`image/png`)
    expect(out.name).toBe(`logo.png`)
  })

  it(`解码失败时抛带 UNSUPPORTED 码的 NormalizeError，并释放对象地址`, async () => {
    const env = stubSvgEnvironment({ fail: true })
    const error = await normalizeImageFile(svg(`<svg`)).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(NormalizeError)
    expect(error).toMatchObject({ code: `UNSUPPORTED`, message: expect.stringContaining(`SVG`) })
    expect(env.revoke).toHaveBeenCalledWith(`blob:svg`)
  })
})
