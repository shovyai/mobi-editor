import type { EditorView } from '@codemirror/view'
import type { TransferEntry } from '@/services/images/transfer-queue'
import type { ImageLineStatus } from '@/utils/image-transfer-field'
import { Transaction } from '@codemirror/state'
import { onBeforeUnmount, watch } from 'vue'
import { useImageUploader } from '@/composables/useImageUploader'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { removeImageRefs, replaceImageRefs } from '@/services/images/image-refs'
import { transferErrorText } from '@/services/images/transfer-errors'
import { useImageTransferStore } from '@/stores/imageTransfer'
import { setFailedImageActions, setImageTransferStatus } from '@/utils/image-transfer-field'
import { store } from '@/utils/storage'
import { toast } from '@/utils/toast'

/**
 * 把正文里所有指向 from 的图片地址换成 to；不进撤销栈，撤销时不会把地址变回外链。
 * 位置按「此刻」的文档重新找，转存期间用户继续写字也不会错位。
 */
export function applyImageReplacement(view: EditorView, from: string, to: string) {
  const changes = replaceImageRefs(view.state.doc.toString(), from, to)
  if (!changes.length)
    return
  view.dispatch({
    changes,
    annotations: [Transaction.addToHistory.of(false), Transaction.userEvent.of(`image.transfer`)],
  })
}

const SCAN_DELAY_MS = 400

/** 队列文案表里没有的两类入库前错误（HEIC、格式不支持），错误自带的说明比通用文案更有用 */
function failureReason(entry: TransferEntry | undefined) {
  if (entry?.message && (entry.code === `HEIC` || entry.code === `UNSUPPORTED`))
    return entry.message
  return transferErrorText(entry?.code)
}

/** 用户在高级设置里选了第三方图床：写稿时不自动转存，推送 / 导出前统一转存 */
async function usesCustomImageHost() {
  const imgHost = await store.get(`imgHost`)
  return Boolean(imgHost) && imgHost !== `default`
}

/**
 * 编辑器每次变化后（防抖）扫一遍图片，外链和 data 图自动转存，转存成功就替换地址。
 * 只在开启图片空间时工作；用了自定义图床的用户在推送 / 导出前统一转存。
 */
export function useImageAutoTransfer(getView: () => EditorView | null) {
  const transferStore = useImageTransferStore()
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  const { upload } = useImageUploader()

  transferStore.bind(doc => doc, (from, to) => {
    const view = getView()
    if (view)
      applyImageReplacement(view, from, to)
  })

  /** 把队列里每个地址此刻的状态交给编辑器，由它画行样式和「没存好」按钮 */
  function syncStatuses() {
    const view = getView()
    if (!view || disposed)
      return
    const statuses: Record<string, ImageLineStatus> = {}
    for (const [url, entry] of transferStore.queue.entries())
      statuses[url] = entry.status
    view.dispatch({ effects: setImageTransferStatus.of(statuses) })
  }

  const stopWatching = watch(() => transferStore.version, syncStatuses)

  // 「换一张」：同一张图上一次还没传完，不再开第二个选择框
  const replacing = new Set<string>()

  async function replaceWithFile(url: string, file: File) {
    // 上传期间若换了稿子（队列整个重建），这次结果不属于新稿子，丢掉
    const queue = transferStore.queue
    replacing.add(url)
    try {
      const next = await upload(file)
      const view = getView()
      if (disposed || !view || transferStore.queue !== queue)
        return
      const changes = replaceImageRefs(view.state.doc.toString(), url, next)
      if (!changes.length)
        return
      // 这是用户主动换图，要能撤销：不加 addToHistory.of(false)
      view.dispatch({ changes, userEvent: `input.image.replace` })
      queue.forget(url)
    }
    catch (error) {
      const code = (error as { code?: unknown } | null)?.code
      if (code === `SKIPPED` || disposed)
        return
      toast.error(failureReason({ status: `failed`, code: typeof code === `string` ? code : undefined, message: error instanceof Error ? error.message : undefined }))
    }
    finally {
      replacing.delete(url)
    }
  }

  function openReplacePicker(url: string) {
    if (replacing.has(url))
      return
    const input = document.createElement(`input`)
    input.type = `file`
    input.accept = `image/*`
    input.addEventListener(`change`, () => {
      const file = input.files?.[0]
      if (file)
        void replaceWithFile(url, file)
    })
    input.click()
  }

  const clearActions = setFailedImageActions({
    retry: url => transferStore.retry(url),
    reason: url => failureReason(transferStore.statusOf(url)),
    remove: (url) => {
      const view = getView()
      if (!view)
        return
      const changes = removeImageRefs(view.state.doc.toString(), url)
      if (changes.length)
        view.dispatch({ changes, userEvent: `delete.image` })
    },
    replace: openReplacePicker,
  })

  async function scanNow() {
    if (await usesCustomImageHost() || disposed)
      return
    // 读配置是异步的，文档可能已经变了：扫描一律读此刻的文档
    const view = getView()
    if (!view)
      return
    transferStore.scan(view.state.doc.toString())
    // 视图可能是刚重建的：补发一次现有状态，装饰才不会丢
    syncStatuses()
  }

  function schedule() {
    if (disposed || !isAssetLibraryEnabled())
      return
    clearTimeout(timer)
    timer = setTimeout(() => {
      void scanNow()
    }, SCAN_DELAY_MS)
  }

  function switchPost() {
    clearTimeout(timer)
    transferStore.reset()
    schedule()
  }

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    stopWatching()
    clearActions()
  })

  return { schedule, switchPost }
}
