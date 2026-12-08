import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchRemote = vi.fn()
vi.mock('../apps/web/src/services/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apps/web/src/services/api/client')>()
  return { ...actual, api: { ...actual.api, fetchRemote } }
})
vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => true }))
vi.mock('../apps/web/src/services/api/image-space', () => ({
  prepareImageSpace: async () => true,
  beginImageSpaceUpload: async () => true,
  unsupportedImageMessage: () => ``,
  UploadSkipped: class extends Error {},
}))
vi.mock('../apps/web/src/stores/assets', () => ({
  useAssetsStore: () => ({ upload: vi.fn(), markUsed: async () => undefined }),
}))

const { ref } = await import('../apps/web/node_modules/vue')
vi.stubGlobal(`ref`, ref)
const { useImageUploader } = await import('../apps/web/src/composables/useImageUploader')
const { HEIC_MESSAGE, UNSUPPORTED_MESSAGE } = await import('../apps/web/src/services/images/normalize')

beforeEach(() => {
  fetchRemote.mockReset()
  localStorage.clear()
})

describe(`useImageUploader 规范化拒收`, () => {
  it(`外链是 heic 时，抛出的 TransferError 带 HEIC 码`, async () => {
    fetchRemote.mockResolvedValue(new File([new Uint8Array([1])], `a.heic`, { type: `image/heic` }))
    const { upload: run } = useImageUploader()
    await expect(run(`https://a.com/a.heic`)).rejects.toMatchObject({ name: `TransferError`, code: `HEIC`, message: HEIC_MESSAGE })
  })

  it(`外链是不支持的格式时，抛出的 TransferError 带 UNSUPPORTED 码`, async () => {
    fetchRemote.mockResolvedValue(new File([new Uint8Array([1])], `a.bmp`, { type: `image/bmp` }))
    const { upload: run } = useImageUploader()
    await expect(run(`https://a.com/a.bmp`)).rejects.toMatchObject({ name: `TransferError`, code: `UNSUPPORTED`, message: UNSUPPORTED_MESSAGE })
  })
})
