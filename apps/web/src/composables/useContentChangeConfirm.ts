import { nextTick, shallowRef } from 'vue'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { toast } from '@/utils/toast'

interface ContentChangeRequest {
  title: string
  description: string
  confirmLabel: string
}

export const contentChangeRequest = shallowRef<ContentChangeRequest | null>(null)
let resolveRequest: ((confirmed: boolean) => void) | null = null

export function settleContentChange(confirmed: boolean) {
  const resolve = resolveRequest
  resolveRequest = null
  contentChangeRequest.value = null
  resolve?.(confirmed)
}

export function requestContentChange(request: ContentChangeRequest): Promise<boolean> {
  settleContentChange(false)
  contentChangeRequest.value = request
  return new Promise((resolve) => { resolveRequest = resolve })
}

export function useContentChangeConfirm() {
  const editorStore = useEditorStore()
  const postStore = usePostStore()

  async function changeContent(
    request: ContentChangeRequest | null,
    apply: () => void,
    /** null：不弹「已替换 · 撤销」提示，调用方自己的界面里已有撤回入口（如 AI 改写的头部） */
    successMessage: string | (() => string) | null,
  ) {
    const id = postStore.currentPostId
    const previous = postStore.currentPost
      ? { title: postStore.currentPost.title, titleManuallySet: postStore.currentPost.titleManuallySet }
      : null
    // request 为 null 表示调用方已经在自己的界面里确认过，不再弹替换确认
    if (request && editorStore.getContent().trim() && !await requestContentChange(request))
      return false
    if (postStore.currentPostId !== id)
      return false
    const beforeContent = editorStore.getContent()
    apply()
    const appliedContent = editorStore.getContent()
    if (successMessage === null)
      return true
    toast.success(typeof successMessage === `function` ? successMessage() : successMessage, {
      duration: 10000,
      action: appliedContent === beforeContent
        ? undefined
        : {
            label: `撤销`,
            onClick: async () => {
              if (postStore.currentPostId !== id) {
                toast.info(`请先切回刚才的稿子，再使用编辑菜单里的撤销。`)
                return
              }
              if (editorStore.getContent() !== appliedContent) {
                toast.info(`正文已继续修改，请通过编辑菜单逐步撤销。`)
                return
              }
              editorStore.undoEdit()
              await nextTick()
              if (previous && postStore.currentPost)
                Object.assign(postStore.currentPost, previous)
            },
          },
    })
    return true
  }

  return { changeContent }
}
