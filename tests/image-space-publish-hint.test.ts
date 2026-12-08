import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = {
  enabled: true,
  done: 0,
  assets: 0,
  owner: { hasRecoveryCode: false } as { hasRecoveryCode: boolean } | null,
}
const noteFirstPublish = vi.fn()

vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => state.enabled }))
vi.mock('../apps/web/src/services/api/image-space', () => ({ noteFirstPublish: (owner: unknown) => noteFirstPublish(owner) }))
vi.mock('../apps/web/src/stores/imageTransfer', () => ({ useImageTransferStore: () => ({ summary: { done: state.done } }) }))
vi.mock('../apps/web/src/stores/assets', () => ({ useAssetsStore: () => ({ items: Array.from({ length: state.assets }) }) }))
vi.mock('../apps/web/src/stores/owner', () => ({ useOwnerStore: () => ({ owner: state.owner }) }))

const { noteFirstPublishWithSpaceImages } = await import('../apps/web/src/composables/useNoteFirstPublish')

beforeEach(() => {
  noteFirstPublish.mockReset()
  Object.assign(state, { enabled: true, done: 0, assets: 0, owner: { hasRecoveryCode: false } })
})

describe(`发布成功后的恢复码提示入口`, () => {
  it(`稿子里没有图片空间的图时不提示`, () => {
    noteFirstPublishWithSpaceImages()
    expect(noteFirstPublish).not.toHaveBeenCalled()
  })

  it(`本稿有转存成功的图时交给 noteFirstPublish`, () => {
    state.done = 2
    noteFirstPublishWithSpaceImages()
    expect(noteFirstPublish).toHaveBeenCalledWith(state.owner)
  })

  it(`空间里已有图片时也交给 noteFirstPublish`, () => {
    state.assets = 1
    noteFirstPublishWithSpaceImages()
    expect(noteFirstPublish).toHaveBeenCalledTimes(1)
  })

  it(`没有开启图片空间的部署里什么都不做`, () => {
    state.enabled = false
    state.done = 3
    noteFirstPublishWithSpaceImages()
    expect(noteFirstPublish).not.toHaveBeenCalled()
  })
})
