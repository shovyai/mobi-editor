import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// store 源码靠 unplugin-auto-import 注入 ref / defineStore，测试里手动补上
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref } = requireFromWeb(`vue`) as typeof import('vue')
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)

const ensureOwner = vi.fn()
vi.mock('../apps/web/src/services/api/client', () => ({ api: { ensureOwner } }))
vi.mock('../apps/web/src/services/api/feature', () => ({ isAssetLibraryEnabled: () => true }))

const { useOwnerStore } = await import('../apps/web/src/stores/owner')

beforeEach(() => {
  setActivePinia(createPinia())
  ensureOwner.mockReset().mockImplementation(async () => ({ owner: { publicSlug: `s1` } }))
})

describe(`owner store ensure`, () => {
  it(`同时来多个 ensure 只创建一次空间`, async () => {
    const store = useOwnerStore()
    const results = await Promise.all([store.ensure(), store.ensure(), store.ensure()])
    expect(ensureOwner).toHaveBeenCalledTimes(1)
    expect(results.map(item => item.publicSlug)).toEqual([`s1`, `s1`, `s1`])
  })

  it(`已有空间时不重复创建；创建失败后可以重试`, async () => {
    const store = useOwnerStore()
    ensureOwner.mockRejectedValueOnce(new Error(`boom`))
    await expect(store.ensure()).rejects.toThrow(`boom`)
    await store.ensure()
    await store.ensure()
    expect(ensureOwner).toHaveBeenCalledTimes(2)
  })
})
