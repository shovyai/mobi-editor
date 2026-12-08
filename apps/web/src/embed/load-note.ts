import type { InitMessage } from '@mobi/shared/utils/obsidian-protocol'
import type { Post } from '@/stores/post'

/** 与 CodemirrorEditor.vue 的 30 秒历史定时器保持一致 */
export const HISTORY_LIMIT = 10

export interface NoteLoaderDeps {
  posts: Post[]
  addPost: (title: string, parentId: string | null, profileId?: string | null) => Post
  /** 取响应式的稿子对象：addPost 返回的是原始对象，直接改它不会触发持久化 */
  getPost: (id: string) => Post | undefined
  updatePostContent: (id: string, content: string) => void
  setCurrentPost: (id: string) => void
  importContent: (content: string) => void
  profileId?: string | null
  track?: (chars: number) => void
}

export function rememberInHistory(post: Post) {
  post.history ??= []
  if (post.history[0]?.content === post.content)
    return
  post.history.unshift({ content: post.content, datetime: new Date().toLocaleString(`zh-CN`) })
  post.history.length = Math.min(post.history.length, HISTORY_LIMIT)
}

export function loadObsidianNote(init: InitMessage, deps: NoteLoaderDeps): { postId: string, reused: boolean } {
  deps.track?.(init.markdown.length)
  const existing = deps.posts.find(post => post.obsidianPath === init.path)
  if (existing) {
    rememberInHistory(existing)
    deps.setCurrentPost(existing.id)
    deps.updatePostContent(existing.id, init.markdown)
    deps.importContent(init.markdown)
    return { postId: existing.id, reused: true }
  }
  const created = deps.addPost(init.title, null, deps.profileId)
  deps.updatePostContent(created.id, init.markdown)
  const stored = deps.getPost(created.id) ?? created
  stored.obsidianPath = init.path
  deps.importContent(init.markdown)
  return { postId: created.id, reused: false }
}
