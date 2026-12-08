import type { ImageTransferSummary } from '@/components/publish/publish-checks'
import { computed } from 'vue'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { useEditorStore } from '@/stores/editor'
import { useImageTransferStore } from '@/stores/imageTransfer'
import { usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'

/** 发布页的图片检查：读编辑区的转存队列，不在这一步做新的下载（只有进页面时补扫一遍） */
export function usePublishImageTransfer() {
  const transferStore = useImageTransferStore()
  const postStore = usePostStore()
  const editorStore = useEditorStore()
  const uiStore = useUIStore()
  const enabled = isAssetLibraryEnabled()

  const summary = computed<ImageTransferSummary>(() => {
    if (!enabled)
      return { pending: 0, failed: 0, done: 0 }
    const { pending, failed, done } = transferStore.summary
    // 还没轮到扫描的图（编辑后 400ms 内就进了发布页）也算正在存，不能让检查先报「都好了」
    return { pending: pending + transferStore.untracked(postStore.currentPost?.content ?? ``), failed, done }
  })

  /**
   * 进发布页时按编辑器此刻的内容扫一遍：自定义图床的用户写稿时不自动转存，图就是在这里入队；
   * 其他用户的图写稿时已经在队里，重复扫描不会重复下载。
   */
  function scanNow() {
    if (!enabled)
      return
    // 编辑器还没拿到内容时不能用空文档扫：那会把队列里没存完的图全部忘掉
    const doc = editorStore.getContent() || postStore.currentPost?.content || ``
    transferStore.scan(doc)
  }

  /** 「去处理」：回到写稿页，编辑器跳到第一张没存好的图（重试 / 换一张 / 删除都在那里） */
  function fixImages() {
    uiStore.step = `write`
    transferStore.requestJump = true
  }

  return { summary, scanNow, fixImages }
}
