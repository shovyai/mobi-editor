import type { Owner } from '@/services/api/client'
import { api } from '@/services/api/client'
import { isAssetLibraryEnabled } from '@/services/api/feature'

export const useOwnerStore = defineStore(`owner`, () => {
  const owner = ref<Owner | null>(null)
  const ready = ref(false)

  async function refresh() {
    if (!isAssetLibraryEnabled())
      return null
    try {
      const body = await api.owner()
      owner.value = body.owner
      ready.value = true
      return body.owner
    }
    catch {
      ready.value = false
      return null
    }
  }

  // 转存队列并发时会同时发起多次 ensure，没有 cookie 的请求每次都会新建空间，所以合并成一次
  let pendingEnsure: Promise<Owner> | null = null

  async function ensure() {
    if (owner.value)
      return owner.value
    pendingEnsure ??= api.ensureOwner()
      .then((body) => {
        owner.value = body.owner
        ready.value = true
        return body.owner
      })
      .finally(() => {
        pendingEnsure = null
      })
    return pendingEnsure
  }

  async function restore(code: string, mode?: `switch` | `merge`) {
    const body = await api.restore(code, mode)
    if (body.owner)
      owner.value = body.owner
    return body
  }

  async function rotateRecoveryCode() {
    const body = await api.recoveryCode()
    if (owner.value)
      owner.value = { ...owner.value, hasRecoveryCode: true }
    return body.code
  }

  async function deleteAll() {
    await api.deleteOwner()
    owner.value = null
  }

  async function forgetThisBrowser() {
    await api.forgetBrowser()
    owner.value = null
    ready.value = false
  }

  return {
    owner,
    ready,
    refresh,
    ensure,
    restore,
    rotateRecoveryCode,
    deleteAll,
    forgetThisBrowser,
  }
})
