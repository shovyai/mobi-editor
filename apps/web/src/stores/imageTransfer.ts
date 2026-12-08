import type { TransferQueue } from '@/services/images/transfer-queue'
import { useImageUploader } from '@/composables/useImageUploader'
import { getImageOrigin } from '@/config/runtime-config'
import { findImageRefs } from '@/services/images/image-refs'
import { needsTransfer } from '@/services/images/space-url'
import { createTransferQueue } from '@/services/images/transfer-queue'
import { useOwnerStore } from '@/stores/owner'
import { trackEvent } from '@/utils/telemetry'
import { imageTransferProps } from '@/utils/telemetry-events'

type ReadDoc = (doc: string) => string
type Replace = (from: string, to: string) => void

export const useImageTransferStore = defineStore(`imageTransfer`, () => {
  const { upload } = useImageUploader()
  const version = ref(0)
  // 发布页请求编辑器跳到第一张没存好的图；编辑器处理完置回 false
  const requestJump = ref(false)
  let replace: Replace = () => {}
  let lastDoc = ``

  // 每次 reset 换一代；旧一代队列在途的结果到了也一律丢掉，免得作用到新稿子上
  let generation = 0

  function makeQueue(): TransferQueue {
    const mine = ++generation
    const isCurrent = () => mine === generation
    return createTransferQueue({
      store: url => upload(url),
      onDone: (from, to) => {
        // 只记来源和结果，不带地址；来源先统一记 scan，区分 paste / drop 要从编辑器事务里带来源，暂不做
        trackEvent(`image_transfer`, imageTransferProps(`scan`, true))
        if (isCurrent())
          replace(from, to)
      },
      onFailed: (_url, code) => trackEvent(`image_transfer`, imageTransferProps(`scan`, false, code)),
      onChange: () => {
        if (isCurrent())
          version.value += 1
      },
    })
  }

  const queue = shallowRef(makeQueue())

  function bind(_read: ReadDoc, onReplace: Replace) {
    replace = onReplace
  }

  /** 文档里需要转存的地址，按出现顺序、去重 */
  function candidates(doc: string) {
    const origin = getImageOrigin()
    const slug = useOwnerStore().owner?.publicSlug ?? null
    const urls = new Set<string>()
    for (const ref of findImageRefs(doc)) {
      if (needsTransfer(ref.url, origin, slug))
        urls.add(ref.url)
    }
    return [...urls]
  }

  function scan(doc: string) {
    lastDoc = doc
    const present = new Set(candidates(doc))
    present.forEach(url => queue.value.enqueue(url))
    for (const [url, entry] of queue.value.entries()) {
      if (!present.has(url) && entry.status !== `done`)
        queue.value.forget(url)
    }
  }

  /** 文档里还没进队列的待转存图（扫描还没轮到它们）；发布页据此判断「还没开始存」，不能当成没有 */
  function untracked(doc: string) {
    void version.value
    return candidates(doc).filter(url => !queue.value.get(url)).length
  }

  function reset() {
    queue.value = makeQueue()
    lastDoc = ``
    version.value += 1
  }

  const summary = computed(() => {
    void version.value
    return queue.value.summary()
  })

  const failedUrls = computed(() => {
    void version.value
    return findImageRefs(lastDoc)
      .map(ref => ref.url)
      .filter((url, index, list) => list.indexOf(url) === index && queue.value.get(url)?.status === `failed`)
  })

  function statusOf(url: string) {
    void version.value
    return queue.value.get(url)
  }

  return { queue, version, requestJump, summary, failedUrls, bind, scan, untracked, reset, statusOf, retry: (url: string) => queue.value.retry(url) }
})
