import { beforeEach, describe, expect, it, vi } from 'vitest'

const order: string[] = []
const fetchRemote = vi.fn()
const upload = vi.fn()
const prepareImageSpace = vi.fn()
const beginImageSpaceUpload = vi.fn()
vi.mock('../apps/web/src/services/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apps/web/src/services/api/client')>()
  return { ...actual, api: { ...actual.api, fetchRemote } }
})
vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => true }))
vi.mock('../apps/web/src/services/api/image-space', () => ({
  prepareImageSpace,
  beginImageSpaceUpload,
  unsupportedImageMessage: () => ``,
  UploadSkipped: class extends Error {},
}))
vi.mock('../apps/web/src/stores/assets', () => ({
  useAssetsStore: () => ({ upload, markUsed: async () => undefined }),
}))
vi.mock('../apps/web/src/services/images/normalize', () => ({ normalizeImageFile: async (file: File) => file }))

const { ref } = await import('../apps/web/node_modules/vue')
vi.stubGlobal(`ref`, ref)
const { useImageUploader } = await import('../apps/web/src/composables/useImageUploader')

beforeEach(() => {
  order.length = 0
  fetchRemote.mockReset().mockImplementation(async () => {
    order.push(`fetchRemote`)
    return new File([new Uint8Array([1, 2, 3])], `a.png`, { type: `image/png` })
  })
  upload.mockReset().mockImplementation(async () => {
    order.push(`upload`)
    return { id: `x`, url: `https://img.mobi/u/s/1.png` }
  })
  prepareImageSpace.mockReset().mockImplementation(async () => {
    order.push(`prepare`)
    return true
  })
  beginImageSpaceUpload.mockReset().mockImplementation(async () => {
    order.push(`begin`)
    return true
  })
  localStorage.clear()
  vi.stubGlobal(`fetch`, vi.fn(() => {
    throw new Error(`浏览器不应直接去取外链`)
  }))
})

describe(`useImageUploader 外链`, () => {
  it(`外链经 API 代取，再进图片空间`, async () => {
    const { upload: run } = useImageUploader()
    await expect(run(`https://a.com/a.png`)).resolves.toBe(`https://img.mobi/u/s/1.png`)
    expect(fetchRemote).toHaveBeenCalledWith(`https://a.com/a.png`)
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ name: `a.png` }))
  })

  it(`代取失败时把错误码带出去`, async () => {
    fetchRemote.mockRejectedValue(Object.assign(new Error(`x`), { code: `FETCH_FORBIDDEN` }))
    const { upload: run } = useImageUploader()
    await expect(run(`https://a.com/a.png`)).rejects.toMatchObject({ code: `FETCH_FORBIDDEN` })
  })

  it(`代取前先确保图片空间存在：准备 → 代取 → 上传，且只准备一次`, async () => {
    const { upload: run } = useImageUploader()
    await run(`https://a.com/a.png`)
    expect(order).toEqual([`prepare`, `fetchRemote`, `upload`])
    expect(beginImageSpaceUpload).not.toHaveBeenCalled()
  })

  it(`上传暂停时不发代取请求，以 SKIPPED 码结束`, async () => {
    prepareImageSpace.mockImplementation(async () => {
      order.push(`prepare`)
      return false
    })
    const { upload: run } = useImageUploader()
    await expect(run(`https://a.com/a.png`)).rejects.toMatchObject({ code: `SKIPPED` })
    expect(order).toEqual([`prepare`])
    expect(fetchRemote).not.toHaveBeenCalled()
  })

  it(`本地文件不走代取，仍由上传前置流程确保空间`, async () => {
    const { upload: run } = useImageUploader()
    await run(new File([new Uint8Array([9])], `b.png`, { type: `image/png` }))
    expect(order).toEqual([`begin`, `upload`])
    expect(prepareImageSpace).not.toHaveBeenCalled()
    expect(fetchRemote).not.toHaveBeenCalled()
  })
})
