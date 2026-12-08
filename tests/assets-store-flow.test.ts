import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref } = requireFromWeb(`vue`) as typeof import('vue')

const mocks = vi.hoisted(() => ({
  createUpload: vi.fn(),
  completeUpload: vi.fn(),
  postObject: vi.fn(),
  prepareAssetFile: vi.fn(),
}))
vi.mock('../apps/web/src/services/api/client', () => ({
  api: { createUpload: mocks.createUpload, completeUpload: mocks.completeUpload },
  ApiError: class extends Error {},
}))
vi.mock('../apps/web/src/services/api/image-prepare', () => ({ prepareAssetFile: mocks.prepareAssetFile }))
vi.mock('../apps/web/src/services/api/oss-post', () => ({ postObject: mocks.postObject }))

vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
const { useAssetsStore } = await import('../apps/web/src/stores/assets')
const file = new File([`image`], `a.png`, { type: `image/png` })
const asset = { id: `a`, url: `https://img.example/a.png` }

beforeEach(() => {
  vi.stubGlobal(`defineStore`, defineStore)
  vi.stubGlobal(`ref`, ref)
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.prepareAssetFile.mockResolvedValue({ file, mime: `image/png`, sha256: `a`, width: 1, height: 1 })
  mocks.createUpload.mockResolvedValue({ assetId: `a`, upload: { url: `http://localhost/upload`, fields: {} } })
  mocks.completeUpload.mockResolvedValue(asset)
  mocks.postObject.mockImplementation(async (_url, _fields, _file, onProgress: (n: number) => void) => { onProgress(0.5) })
})

describe(`图片上传队列`, () => {
  it(`进度结束后释放源文件并记录素材`, async () => {
    const store = useAssetsStore()
    await expect(store.upload(file)).resolves.toEqual(asset)
    expect(store.queue[0]).toMatchObject({ status: `done`, progress: 1, url: asset.url })
    expect(store.items[0]).toEqual(asset)
    await store.retry(store.queue[0].id)
    expect(mocks.createUpload).toHaveBeenCalledTimes(1)
  })

  it(`失败后保留源文件供重试，成功后释放并清理条目`, async () => {
    mocks.postObject.mockRejectedValueOnce(new Error(`网络断开`))
    const store = useAssetsStore()
    await expect(store.upload(file)).rejects.toThrow(`网络断开`)
    const id = store.queue[0].id
    expect(store.queue[0]).toMatchObject({ status: `error`, error: `网络断开` })
    await store.retry(id)
    expect(store.queue[0]).toMatchObject({ status: `done`, progress: 1 })
    store.dismiss(id)
    expect(store.queue).toHaveLength(0)
    await store.retry(id)
    expect(mocks.createUpload).toHaveBeenCalledTimes(2)
  })

  it(`重试再次失败后恢复 error 状态并保留再次重试能力`, async () => {
    mocks.postObject.mockRejectedValueOnce(new Error(`首次失败`))
      .mockRejectedValueOnce(new Error(`重试失败`))
    const store = useAssetsStore()
    await expect(store.upload(file)).rejects.toThrow(`首次失败`)
    const id = store.queue[0].id

    await expect(store.retry(id)).rejects.toThrow(`重试失败`)
    expect(store.queue[0]).toMatchObject({ status: `error`, error: `重试失败` })
    await store.retry(id)
    expect(store.queue[0]).toMatchObject({ status: `done`, progress: 1 })
    expect(mocks.createUpload).toHaveBeenCalledTimes(3)
  })

  it(`取消后即使直传晚到成功也不写入完成状态`, async () => {
    let complete: (() => void) | undefined
    mocks.postObject.mockImplementation(() => new Promise<void>((resolve) => {
      complete = resolve
    }))
    const store = useAssetsStore()
    const upload = store.upload(file)
    await vi.waitFor(() => expect(mocks.postObject).toHaveBeenCalledTimes(1))
    const id = store.queue[0].id
    store.cancel(id)
    complete?.()
    await expect(upload).rejects.toThrow(`已取消上传`)
    expect(store.queue[0].status).toBe(`canceled`)
    expect(mocks.completeUpload).not.toHaveBeenCalled()
  })

  it(`取消后仍保持 canceled 状态，源文件无法重试`, async () => {
    let abort: (() => void) | undefined
    mocks.postObject.mockImplementation((_url, _fields, _file, _progress, signal: AbortSignal) => new Promise((_resolve, reject) => {
      abort = () => reject(new Error(`已取消上传`))
      signal.addEventListener(`abort`, () => abort?.())
    }))
    const store = useAssetsStore()
    const upload = store.upload(file)
    await vi.waitFor(() => expect(mocks.postObject).toHaveBeenCalledTimes(1))
    const id = store.queue[0].id
    store.cancel(id)
    await expect(upload).rejects.toThrow(`已取消上传`)
    expect(store.queue[0].status).toBe(`canceled`)
    await store.retry(id)
    expect(mocks.createUpload).toHaveBeenCalledTimes(1)
  })
})
