import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { ref } = requireFromWeb(`vue`) as typeof import('vue')
const mocks = vi.hoisted(() => ({
  begin: vi.fn(),
  upload: vi.fn(),
  markUsed: vi.fn(),
  fileUpload: vi.fn(),
  checkImage: vi.fn(),
  toBase64: vi.fn(),
  get: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../apps/web/src/services/api/image-space', async () => {
  const rules = await vi.importActual<typeof import('../apps/web/src/services/api/image-space-rules')>('../apps/web/src/services/api/image-space-rules')
  return {
    beginImageSpaceUpload: mocks.begin,
    unsupportedImageMessage: rules.unsupportedImageMessage,
    UploadSkipped: class UploadSkipped extends Error {},
  }
})
vi.mock('../apps/web/src/stores/assets', () => ({ useAssetsStore: () => ({ upload: mocks.upload, markUsed: mocks.markUsed }) }))
vi.mock('../apps/web/src/utils', () => ({ checkImage: mocks.checkImage, toBase64: mocks.toBase64 }))
vi.mock('../apps/web/src/utils/file', () => ({ fileUpload: mocks.fileUpload }))
vi.mock('../apps/web/src/utils/image-library', () => ({ rememberRecentImages: vi.fn() }))
vi.mock('../apps/web/src/utils/storage', () => ({ store: { get: mocks.get } }))
const { useImageUpload } = await import('../apps/web/src/composables/useImageUpload')

function harness() {
  const dispatch = vi.fn()
  const closeUploadDialog = vi.fn()
  const actions = useImageUpload({
    getView: () => ({ state: { replaceSelection: (text: string) => text }, dispatch }) as never,
    closeUploadDialog,
    setupHint: `设置图片来源`,
  })
  return { ...actions, dispatch, closeUploadDialog }
}

beforeEach(() => {
  vi.stubGlobal(`ref`, ref)
  vi.stubGlobal(`toast`, { error: mocks.error, success: mocks.success })
  vi.clearAllMocks()
  mocks.checkImage.mockReturnValue({ ok: true })
  mocks.get.mockResolvedValue(`aliOSS`)
  mocks.toBase64.mockResolvedValue(`data:image/png;base64,a`)
  mocks.begin.mockResolvedValue(true)
  mocks.upload.mockResolvedValue({ id: `a`, url: `https://img.example/a.png` })
  mocks.markUsed.mockResolvedValue(undefined)
  mocks.fileUpload.mockResolvedValue(`https://legacy.example/a.png`)
})

describe(`编辑器上传路径`, () => {
  const file = new File([`a`], `a.png`, { type: `image/png` })

  it(`关闭图片空间仍走旧 fileUpload`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    const upload = harness()
    await upload.uploadImage(file, vi.fn())
    expect(mocks.fileUpload).toHaveBeenCalledTimes(1)
    expect(mocks.begin).not.toHaveBeenCalled()
  })

  it(`开启时先检查状态和同意，再上传并插入`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    const upload = harness()
    await upload.uploadImage(file)
    expect(mocks.begin).toHaveBeenCalledTimes(1)
    expect(mocks.upload).toHaveBeenCalledWith(file)
    expect(upload.dispatch).toHaveBeenCalledWith(expect.stringContaining(`![](https://img.example/a.png)`))
    expect(mocks.fileUpload).not.toHaveBeenCalled()
  })

  it(`用户未同意或上传暂停不会触发上传`, async () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    mocks.begin.mockResolvedValue(false)
    await harness().uploadImage(file)
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it.each([`heic`, `bmp`])(`%s 先提示格式限制`, async (ext) => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    await harness().uploadImage(new File([`a`], `a.${ext}`))
    expect(mocks.error).toHaveBeenCalledTimes(1)
    expect(mocks.begin).not.toHaveBeenCalled()
  })

  it.each([`svg`, `webp`])(`%s 不再被拦截，交给后面的规范化`, async (ext) => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    await harness().uploadImage(new File([`a`], `a.${ext}`))
    expect(mocks.error).not.toHaveBeenCalled()
    expect(mocks.begin).toHaveBeenCalledTimes(1)
  })
})
