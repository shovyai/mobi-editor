import { EditorView } from '@codemirror/view'
import { nextTick, onBeforeUnmount, watch } from 'vue'
import { findImageRefs } from '@/services/images/image-refs'
import { useImageTransferStore } from '@/stores/imageTransfer'

/**
 * 光标落到这张图的地址上，把它所在的行滚到可视区中部并把焦点还给编辑器；文档里已经没有这张图就返回 false。
 * 不用事务自带的 scrollIntoView: true：它只保证露出一点边，目标行会贴在滚动区底边，被浮动工具栏盖住。
 */
export function scrollToImageRef(view: EditorView, url: string) {
  const target = findImageRefs(view.state.doc.toString()).find(ref => ref.url === url)
  if (!target)
    return false
  view.dispatch({
    selection: { anchor: target.from },
    effects: EditorView.scrollIntoView(target.from, { y: `center` }),
  })
  view.focus()
  return true
}

/**
 * 响应发布页的「去处理」：请求一到，等编辑区显示出来，再跳到第一张还在文档里的没存好的图。
 * 请求只管一次，处理完（哪怕没有可跳的图）就置回 false。
 */
export function useImageJumpRequest(getView: () => EditorView | null) {
  const transferStore = useImageTransferStore()
  let disposed = false

  const stop = watch(() => transferStore.requestJump, async (requested) => {
    if (!requested)
      return
    transferStore.requestJump = false
    // 发布页刚切到写稿页，编辑区这一帧才从隐藏变成显示：先等界面更新，滚动才量得准
    await nextTick()
    const view = getView()
    if (disposed || !view)
      return
    for (const url of transferStore.failedUrls) {
      if (scrollToImageRef(view, url))
        return
    }
  })

  onBeforeUnmount(() => {
    disposed = true
    stop()
  })
}
