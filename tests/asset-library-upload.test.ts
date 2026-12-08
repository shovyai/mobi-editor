import { beforeEach, describe, expect, it, vi } from 'vitest'

const fileUpload = vi.fn(async () => `https://host.example/old.png`)
const assetUpload = vi.fn(async () => ({ id: `asset-1`, url: `https://img.example/a.png` }))
const markUsed = vi.fn(async () => {})

vi.mock(`@/utils/file`, () => ({
  fileUpload: (...args: unknown[]) => fileUpload(...args),
}))

vi.mock(`@/services/api/feature`, () => ({
  isAssetLibraryEnabled: () => true,
}))

vi.mock(`@/stores/assets`, () => ({
  useAssetsStore: () => ({
    upload: assetUpload,
    markUsed,
  }),
}))

vi.mock(`@/services/api/image-space`, () => ({
  beginImageSpaceUpload: async () => true,
  unsupportedImageMessage: () => ``,
  UploadSkipped: class UploadSkipped extends Error {},
}))

vi.mock(`@/utils/image-library`, () => ({
  rememberRecentImages: () => {},
}))

describe(`图片空间打开时的转存`, () => {
  beforeEach(() => {
    fileUpload.mockClear()
    assetUpload.mockClear()
    markUsed.mockClear()
    localStorage.clear()
  })

  it(`没选图床也会把文件交给图片空间，不会调用 fileUpload`, async () => {
    const { useImageUploader } = await import(`@/composables/useImageUploader`)
    const { upload } = useImageUploader()
    const file = new File([new Uint8Array([1, 2, 3, 4])], `a.png`, { type: `image/png` })
    const url = await upload(file)
    expect(url).toBe(`https://img.example/a.png`)
    expect(assetUpload).toHaveBeenCalledTimes(1)
    expect(fileUpload).not.toHaveBeenCalled()
  })
})
