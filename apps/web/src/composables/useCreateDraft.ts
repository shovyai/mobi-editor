import { useAccountProfileStore } from '@/stores/accountProfile'
import { usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'

/** 新建一篇空稿子并进入写作页：顶栏的「新建稿子」和稿子页空状态的按钮共用 */
export function useCreateDraft() {
  const uiStore = useUIStore()
  const postStore = usePostStore()
  const profileStore = useAccountProfileStore()

  return function createDraft() {
    postStore.addPost(`未命名`, null, profileStore.currentProfileId)
    uiStore.step = `write`
  }
}
