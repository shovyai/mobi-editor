import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref } = requireFromWeb(`vue`) as typeof import('vue')
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
const { useOwnerStore } = await import('../apps/web/src/stores/owner')

beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
  vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
})

describe(`图片空间恢复选择 API 流程`, () => {
  it.each([`merge`, `switch`] as const)(`needsChoice 后以 %s 继续并更新当前 owner`, async (mode) => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { code: string, mode?: string }
      if (!body.mode)
        return new Response(JSON.stringify({ needsChoice: true, currentAssets: 2 }), { status: 200 })
      return new Response(JSON.stringify({ owner: {
        publicSlug: `restored`,
        storageBytes: 10,
        quotaBytes: 100,
        hasRecoveryCode: true,
        createdAt: `2026-09-29T00:00:00Z`,
      } }), { status: 200 })
    })
    vi.stubGlobal(`fetch`, fetchMock)
    const store = useOwnerStore()

    expect(await store.restore(`MOBI-CODE`)).toMatchObject({ needsChoice: true, currentAssets: 2 })
    expect(store.owner).toBeNull()
    expect(await store.restore(`MOBI-CODE`, mode)).toMatchObject({ owner: { publicSlug: `restored` } })
    expect(store.owner?.publicSlug).toBe(`restored`)
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))
    expect(second).toEqual({ code: `MOBI-CODE`, mode })
    expect(fetchMock.mock.calls.every(call => String(call[0]).startsWith(`http://127.0.0.1:8787/`))).toBe(true)
  })
})
