import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CONSENT_KEY } from '../apps/web/src/services/api/image-space-rules'

const ensure = vi.fn()
vi.mock('../apps/web/src/stores/owner', () => ({ useOwnerStore: () => ({ ensure }) }))

const { ref } = await import('../apps/web/node_modules/vue')
vi.stubGlobal(`ref`, ref)
const { beginImageSpaceUpload, dismissSpaceNotice, spaceNoticeVisible } = await import('../apps/web/src/services/api/image-space')

beforeEach(() => {
  vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
  vi.stubGlobal(`toast`, { warning: vi.fn(), info: vi.fn() })
  localStorage.removeItem(CONSENT_KEY)
  spaceNoticeVisible.value = false
  ensure.mockReset().mockResolvedValue({ publicSlug: `local` })
})

describe(`图片空间上传前置流程`, () => {
  it(`第一次上传不等待同意：直接 ensure，显示说明条，但此时还不记为同意`, async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: true }), { status: 200 }))
    vi.stubGlobal(`fetch`, fetchMock)
    await expect(beginImageSpaceUpload()).resolves.toBe(true)
    expect(ensure).toHaveBeenCalledTimes(1)
    expect(spaceNoticeVisible.value).toBe(true)
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull()
  })

  it(`说明条没被点掉之前，每次上传都继续显示，上传照常进行`, async () => {
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: true }), { status: 200 })))
    await beginImageSpaceUpload()
    // 模拟刷新页面：内存里的开关复位，本地存档里仍没有同意记录
    spaceNoticeVisible.value = false
    await expect(beginImageSpaceUpload()).resolves.toBe(true)
    expect(spaceNoticeVisible.value).toBe(true)
    expect(ensure).toHaveBeenCalledTimes(2)
  })

  it(`点掉说明条才写同意记录，之后不再显示`, async () => {
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: true }), { status: 200 })))
    await beginImageSpaceUpload()
    dismissSpaceNotice()
    expect(spaceNoticeVisible.value).toBe(false)
    expect(localStorage.getItem(CONSENT_KEY)).toBe(`1`)
    await expect(beginImageSpaceUpload()).resolves.toBe(true)
    expect(spaceNoticeVisible.value).toBe(false)
  })

  it(`已经同意过的老用户不会再看到说明条`, async () => {
    localStorage.setItem(CONSENT_KEY, `1`)
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: true }), { status: 200 })))
    await expect(beginImageSpaceUpload()).resolves.toBe(true)
    expect(spaceNoticeVisible.value).toBe(false)
    expect(ensure).toHaveBeenCalledTimes(1)
  })

  it(`状态关闭时不要求同意，也不创建空间`, async () => {
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: false, reason: `上传已暂停` }), { status: 200 })))
    await expect(beginImageSpaceUpload()).resolves.toBe(false)
    expect(spaceNoticeVisible.value).toBe(false)
    expect(ensure).not.toHaveBeenCalled()
  })

  it(`prepareImageSpace 先于代取外链调用：检查状态、显示说明条、确保空间，行为与 begin 一致`, async () => {
    const { prepareImageSpace } = await import('../apps/web/src/services/api/image-space')
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: true }), { status: 200 })))
    await expect(prepareImageSpace()).resolves.toBe(true)
    expect(ensure).toHaveBeenCalledTimes(1)
    expect(spaceNoticeVisible.value).toBe(true)
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull()
  })

  it(`prepareImageSpace 遇到暂停返回 false，不创建空间也不显示说明条`, async () => {
    const { prepareImageSpace } = await import('../apps/web/src/services/api/image-space')
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(JSON.stringify({ uploadsOpen: false, reason: `上传已暂停` }), { status: 200 })))
    await expect(prepareImageSpace()).resolves.toBe(false)
    expect(ensure).not.toHaveBeenCalled()
    expect(spaceNoticeVisible.value).toBe(false)
  })

  it(`恢复码提示只在发布动作成功后出现一次`, async () => {
    const { noteFirstPublish, recoveryHintVisible } = await import('../apps/web/src/services/api/image-space')
    localStorage.removeItem(`mobi_recovery_hint_after_publish_v1`)
    noteFirstPublish({ hasRecoveryCode: false })
    expect(recoveryHintVisible.value).toBe(true)
    recoveryHintVisible.value = false
    noteFirstPublish({ hasRecoveryCode: false })
    expect(recoveryHintVisible.value).toBe(false)
  })

  it(`已有恢复码或还没有空间时不提示`, async () => {
    const { noteFirstPublish, recoveryHintVisible } = await import('../apps/web/src/services/api/image-space')
    localStorage.removeItem(`mobi_recovery_hint_after_publish_v1`)
    recoveryHintVisible.value = false
    noteFirstPublish({ hasRecoveryCode: true })
    noteFirstPublish(null)
    expect(recoveryHintVisible.value).toBe(false)
  })
})
