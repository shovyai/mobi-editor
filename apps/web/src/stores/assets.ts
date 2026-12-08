import type { AssetItem } from '@/services/api/client'
import { api, ApiError } from '@/services/api/client'
import { prepareAssetFile } from '@/services/api/image-prepare'
import { postObject } from '@/services/api/oss-post'
import { normalizeImageFile } from '@/services/images/normalize'

export interface UploadTask {
  id: string
  name: string
  progress: number
  status: `queued` | `uploading` | `done` | `error` | `canceled`
  error?: string
  url?: string
  assetId?: string
}

const controllers = new Map<string, AbortController>()
const files = new Map<string, File>()

function taskId() {
  return `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export const useAssetsStore = defineStore(`assets`, () => {
  const items = ref<AssetItem[]>([])
  const cursor = ref<string | null>(null)
  const done = ref(false)
  const loading = ref(false)
  const queue = ref<UploadTask[]>([])

  function patch(id: string, partial: Partial<UploadTask>) {
    const index = queue.value.findIndex(item => item.id === id)
    if (index >= 0)
      queue.value[index] = { ...queue.value[index], ...partial }
  }

  async function refresh() {
    loading.value = true
    try {
      const page = await api.listAssets()
      items.value = page.assets
      cursor.value = page.nextCursor
      done.value = !page.nextCursor
    }
    finally {
      loading.value = false
    }
  }

  async function loadMore() {
    if (loading.value || done.value)
      return
    loading.value = true
    try {
      const page = await api.listAssets(cursor.value)
      items.value = [...items.value, ...page.assets]
      cursor.value = page.nextCursor
      done.value = !page.nextCursor
    }
    finally {
      loading.value = false
    }
  }

  async function upload(source: File) {
    const id = taskId()
    files.set(id, source)
    queue.value = [{ id, name: source.name, progress: 0, status: `queued` }, ...queue.value]
    try {
      return await runUpload(id, source)
    }
    catch (error) {
      const message = error instanceof ApiError || error instanceof Error ? error.message : `上传失败`
      if (queue.value.find(item => item.id === id)?.status !== `canceled`)
        patch(id, { status: `error`, error: message })
      throw error instanceof Error ? error : new Error(message)
    }
  }

  async function runUpload(id: string, source: File) {
    const controller = new AbortController()
    controllers.set(id, controller)
    patch(id, { status: `uploading`, progress: 0.02, error: undefined })
    // 所有图片空间上传的统一收口：WebP / SVG 在这里转成 JPG / PNG，HEIC 等不收的格式在这里抛错
    const prepared = await prepareAssetFile(await normalizeImageFile(source))
    if (controller.signal.aborted)
      throw new Error(`已取消上传`)
    const reserved = await api.createUpload({
      fileName: prepared.file.name,
      mime: prepared.mime,
      size: prepared.file.size,
      sha256: prepared.sha256,
      width: prepared.width,
      height: prepared.height,
    })
    if (controller.signal.aborted)
      throw new Error(`已取消上传`)
    if (reserved.duplicate && reserved.asset) {
      patch(id, { status: `done`, progress: 1, url: reserved.asset.url, assetId: reserved.asset.id })
      remember(reserved.asset)
      release(id)
      return reserved.asset
    }
    if (!reserved.upload || !reserved.assetId)
      throw new Error(`没有拿到上传地址`)
    await postObject(reserved.upload.url, reserved.upload.fields, prepared.file, (ratio) => {
      if (!controller.signal.aborted)
        patch(id, { progress: Math.max(0.05, ratio * 0.9) })
    }, controller.signal)
    if (controller.signal.aborted)
      throw new Error(`已取消上传`)
    const asset = await api.completeUpload(reserved.assetId)
    if (controller.signal.aborted)
      throw new Error(`已取消上传`)
    patch(id, { status: `done`, progress: 1, url: asset.url, assetId: asset.id })
    remember(asset)
    release(id)
    return asset
  }

  function remember(asset: AssetItem) {
    items.value = [asset, ...items.value.filter(item => item.id !== asset.id)]
  }

  async function retry(id: string) {
    const file = files.get(id)
    if (!file)
      return
    try {
      await runUpload(id, file)
    }
    catch (error) {
      const message = error instanceof Error ? error.message : `上传失败`
      if (queue.value.find(item => item.id === id)?.status !== `canceled`)
        patch(id, { status: `error`, error: message })
      throw error instanceof Error ? error : new Error(message)
    }
  }

  function release(id: string) {
    controllers.delete(id)
    files.delete(id)
  }

  function cancel(id: string) {
    controllers.get(id)?.abort()
    patch(id, { status: `canceled` })
    release(id)
  }

  function dismiss(id: string) {
    release(id)
    queue.value = queue.value.filter(item => item.id !== id)
  }

  async function markUsed(id: string) {
    await api.markUsed(id)
  }

  async function remove(id: string) {
    await api.deleteAsset(id)
    items.value = items.value.filter(item => item.id !== id)
  }

  return {
    items,
    loading,
    done,
    queue,
    refresh,
    loadMore,
    upload,
    retry,
    cancel,
    dismiss,
    markUsed,
    remove,
  }
})
