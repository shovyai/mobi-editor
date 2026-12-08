import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkImage } from '../packages/shared/src/utils/basicHelpers'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref } = requireFromWeb(`vue`) as typeof import('vue')

const mocks = vi.hoisted(() => ({
  createUpload: vi.fn(),
  completeUpload: vi.fn(),
  postObject: vi.fn(),
  prepareAssetFile: vi.fn(),
  error: vi.fn(),
  enabled: true,
  alpha: 255,
}))
vi.mock('../apps/web/src/services/api/client', () => ({
  api: { createUpload: mocks.createUpload, completeUpload: mocks.completeUpload },
  ApiError: class extends Error {},
}))
vi.mock('../apps/web/src/services/api/image-prepare', () => ({ prepareAssetFile: mocks.prepareAssetFile }))
vi.mock('../apps/web/src/services/api/oss-post', () => ({ postObject: mocks.postObject }))
vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => mocks.enabled }))
vi.mock('../apps/web/src/utils/storage', () => ({ store: { get: vi.fn(async () => `default`) } }))

vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
const { useAssetsStore } = await import('../apps/web/src/stores/assets')
const { checkImageForSpace } = await import('../apps/web/src/services/api/image-space-rules')
const { normalizeImageFile } = await import('../apps/web/src/services/images/normalize')
const { useImageUpload } = await import('../apps/web/src/composables/useImageUpload')

function file(name: string, type: string, size = 1) {
  return new File([new Uint8Array(size)], name, { type })
}

// jsdom 没有 createImageBitmap 和 canvas 绘制，用最小替身把转换跑通
function stubCanvas() {
  vi.stubGlobal(`createImageBitmap`, vi.fn(async () => ({ width: 4000, height: 1000, close: vi.fn() })))
  // SVG 走 <img> 解码，jsdom 的 Image 不会触发 onload，换成立刻加载成功的替身
  vi.stubGlobal(`Image`, class {
    naturalWidth = 4000
    naturalHeight = 1000
    onload: (() => void) | null = null
    get src() {
      return ``
    }

    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  })
  Object.assign(URL, { createObjectURL: vi.fn(() => `blob:svg`), revokeObjectURL: vi.fn() })
  vi.spyOn(HTMLCanvasElement.prototype, `getContext`).mockImplementation((() => ({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, mocks.alpha]) }),
  })) as never)
  vi.spyOn(HTMLCanvasElement.prototype, `toBlob`).mockImplementation(((callback: BlobCallback, type?: string) => {
    callback(new Blob([`x`], { type }))
  }) as never)
}

beforeEach(() => {
  vi.stubGlobal(`defineStore`, defineStore)
  vi.stubGlobal(`ref`, ref)
  vi.stubGlobal(`toast`, { error: mocks.error, success: vi.fn(), warning: vi.fn() })
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.enabled = true
  mocks.alpha = 255
  stubCanvas()
  mocks.prepareAssetFile.mockImplementation(async (source: File) => ({ file: source, mime: source.type, sha256: `a`, width: 1, height: 1 }))
  mocks.createUpload.mockResolvedValue({ assetId: `a`, upload: { url: `http://localhost/upload`, fields: {} } })
  mocks.completeUpload.mockResolvedValue({ id: `a`, url: `https://img.example/a.jpg` })
  mocks.postObject.mockResolvedValue(undefined)
})

describe(`checkImageForSpace`, () => {
  it(`svg 和 webp 通过前置检查`, () => {
    expect(checkImageForSpace(file(`a.svg`, `image/svg+xml`))).toEqual({ ok: true, msg: `` })
    expect(checkImageForSpace(file(`a.webp`, `image/webp`))).toEqual({ ok: true, msg: `` })
  })

  it(`heic 和 bmp 仍被拒绝，提示沿用 unsupportedImageMessage`, () => {
    expect(checkImageForSpace(file(`a.heic`, `image/heic`))).toMatchObject({ ok: false, msg: expect.stringContaining(`兼容性最佳`) })
    expect(checkImageForSpace(file(`a.bmp`, `image/bmp`))).toEqual({ ok: false, msg: `只能用 JPG、PNG、GIF、WebP 或 SVG 图片` })
  })

  it(`超过 10MB 被拒绝`, () => {
    expect(checkImageForSpace(file(`a.png`, `image/png`, 10 * 1024 * 1024 + 1)).ok).toBe(false)
  })
})

describe(`自定义图床仍用 checkImage 的旧规则`, () => {
  it(`svg 被拒绝，webp 通过`, () => {
    expect(checkImage(file(`a.svg`, `image/svg+xml`)).ok).toBe(false)
    expect(checkImage(file(`a.webp`, `image/webp`)).ok).toBe(true)
  })

  it(`beforeImageUpload 在关闭图片空间时拒绝 svg，开启时放行`, async () => {
    const { beforeImageUpload } = useImageUpload({ getView: () => undefined as never, closeUploadDialog: vi.fn(), setupHint: `设置图片来源` })
    mocks.enabled = false
    expect(await beforeImageUpload(file(`a.svg`, `image/svg+xml`))).toBe(false)
    expect(mocks.error).toHaveBeenCalledWith(`请上传 GIF/JPG/JPEG/PNG/WEBP 格式的图片`)
    mocks.error.mockClear()
    mocks.enabled = true
    expect(await beforeImageUpload(file(`a.svg`, `image/svg+xml`))).toBe(true)
    expect(await beforeImageUpload(file(`a.webp`, `image/webp`))).toBe(true)
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it(`beforeImageUpload 在开启图片空间时仍拒绝 heic 和 bmp`, async () => {
    const { beforeImageUpload } = useImageUpload({ getView: () => undefined as never, closeUploadDialog: vi.fn(), setupHint: `设置图片来源` })
    expect(await beforeImageUpload(file(`a.heic`, `image/heic`))).toBe(false)
    expect(mocks.error).toHaveBeenLastCalledWith(expect.stringContaining(`兼容性最佳`))
    expect(await beforeImageUpload(file(`a.bmp`, `image/bmp`))).toBe(false)
    expect(mocks.error).toHaveBeenLastCalledWith(`只能用 JPG、PNG、GIF、WebP 或 SVG 图片`)
  })
})

describe(`assets.upload 统一规范化`, () => {
  it(`webp 在预约上传前被转成 jpg`, async () => {
    await useAssetsStore().upload(file(`photo.webp`, `image/webp`))
    const passed = mocks.prepareAssetFile.mock.calls[0][0] as File
    expect(passed.type).toBe(`image/jpeg`)
    expect(passed.name).toBe(`photo.jpg`)
  })

  it(`带透明的 svg 被转成 png，长边按 2000 缩放`, async () => {
    mocks.alpha = 0
    await useAssetsStore().upload(file(`logo.svg`, `image/svg+xml`))
    const passed = mocks.prepareAssetFile.mock.calls[0][0] as File
    expect(passed.type).toBe(`image/png`)
    expect(passed.name).toBe(`logo.png`)
    const canvas = vi.mocked(HTMLCanvasElement.prototype.toBlob).mock.contexts[0] as HTMLCanvasElement
    expect([canvas.width, canvas.height]).toEqual([2000, 500])
  })

  it(`jpg 原样交给后面的步骤`, async () => {
    const jpg = file(`a.jpg`, `image/jpeg`)
    await useAssetsStore().upload(jpg)
    expect(mocks.prepareAssetFile.mock.calls[0][0]).toBe(jpg)
  })

  it(`heic 在规范化时被拒绝，不会预约上传`, async () => {
    await expect(useAssetsStore().upload(file(`a.heic`, `image/heic`))).rejects.toThrow(`兼容性最佳`)
    expect(mocks.createUpload).not.toHaveBeenCalled()
  })

  it(`规范化幂等：转换后的文件再过一次原样返回`, async () => {
    const once = await normalizeImageFile(file(`a.webp`, `image/webp`))
    expect(await normalizeImageFile(once)).toBe(once)
    mocks.alpha = 0
    const png = await normalizeImageFile(file(`a.svg`, `image/svg+xml`))
    expect(png.type).toBe(`image/png`)
    expect(await normalizeImageFile(png)).toBe(png)
  })
})
