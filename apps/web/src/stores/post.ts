import { v4 as uuid } from 'uuid'
import DEFAULT_CONTENT from '@/assets/example/markdown.md?raw'
import { addPrefix } from '@/utils'
import { requestDraftPersistence } from '@/utils/draft-persistence'
import { firstDraftHeading, followsDraftHeading } from '@/utils/draft-title'
import { store } from '@/utils/storage'

/**
 * Post 结构接口
 */
export interface Post {
  id: string
  title: string
  titleManuallySet?: boolean
  content: string
  history: {
    datetime: string
    content: string
  }[]
  createDatetime: Date
  updateDatetime: Date
  // 父标签
  parentId?: string | null
  // 展开状态
  collapsed?: boolean
  // 磁盘上的 Markdown 路径；编辑器只导入，不再自动写回
  filePath?: string | null
  // 从哪个文件夹文件导入的，只作来源，不写回
  importedFrom?: string | null
  // 从 Obsidian 送入的笔记路径（库内相对路径），用来把同一篇笔记对应到同一份稿子
  obsidianPath?: string | null
  // 上次成功写盘时的正文哈希，用来发现外部改动
  syncedHash?: string | null
  // 属于哪个号；缺省或孤儿在打开时落回默认号
  profileId?: string | null
  // 收藏
  favorite?: boolean
}

/** 最近删除里的稿子：保留原样，多记一个删除时间，满 30 天自动清掉 */
export interface TrashedPost extends Post {
  deletedAt: string
}

export const TRASH_KEEP_DAYS = 30

/**
 * 文章管理 Store
 * 负责管理文章列表、当前文章、文章 CRUD 操作
 */
export const usePostStore = defineStore(`post`, () => {
  // 内容列表
  const posts = store.reactive<Post[]>(addPrefix(`posts`), [
    {
      id: uuid(),
      title: `写完的稿，怎样变成能贴出去的样子`,
      titleManuallySet: false,
      content: DEFAULT_CONTENT,
      history: [
        { datetime: new Date().toLocaleString(`zh-cn`), content: DEFAULT_CONTENT },
      ],
      createDatetime: new Date(),
      updateDatetime: new Date(),
    },
  ])

  // 最近删除
  const trash = store.reactive<TrashedPost[]>(addPrefix(`posts_trash`), [])

  // 当前文章 ID
  const currentPostId = store.reactive(addPrefix(`current_post_id`), ``)

  // 在补齐 id 后，若 currentPostId 无效 ➜ 自动指向第一篇
  onBeforeMount(() => {
    const cutoff = Date.now() - TRASH_KEEP_DAYS * 86400000
    trash.value = (Array.isArray(trash.value) ? trash.value : []).filter(item => new Date(item.deletedAt).getTime() >= cutoff)
    if (posts.value.length)
      void requestDraftPersistence()
    posts.value = posts.value.map((post, index) => {
      const now = Date.now()
      return {
        ...post,
        id: post.id ?? uuid(),
        titleManuallySet: !followsDraftHeading(post),
        title: followsDraftHeading(post) ? firstDraftHeading(post.content) ?? post.title : post.title,
        createDatetime: post.createDatetime ?? new Date(now + index),
        updateDatetime: post.updateDatetime ?? new Date(now + index),
      }
    })

    // 兼容：如果本地没有 currentPostId，或指向的文章已不存在
    if (!currentPostId.value || !posts.value.some(p => p.id === currentPostId.value)) {
      currentPostId.value = posts.value[0]?.id ?? ``
    }
  })

  // 根据 id 找索引
  const findIndexById = (id: string) => posts.value.findIndex(p => p.id === id)

  // computed: 让旧代码还能用 index，但底层映射 id
  const currentPostIndex = computed<number>({
    get: () => findIndexById(currentPostId.value),
    set: (idx) => {
      if (idx >= 0 && idx < posts.value.length) {
        currentPostId.value = posts.value[idx].id
      }
    },
  })

  // 获取 Post
  const getPostById = (id: string) => posts.value.find(p => p.id === id)

  // 获取当前文章
  const currentPost = computed(() => getPostById(currentPostId.value))

  // 添加文章
  const addPost = (title: string, parentId: string | null = null, profileId?: string | null) => {
    const resolvedTitle = title.trim() || `未命名`
    const newPost: Post = {
      id: uuid(),
      title: resolvedTitle,
      titleManuallySet: false,
      content: `# ${resolvedTitle}`,
      history: [
        { datetime: new Date().toLocaleString(`zh-cn`), content: `# ${resolvedTitle}` },
      ],
      createDatetime: new Date(),
      updateDatetime: new Date(),
      parentId,
      profileId: profileId || undefined,
    }
    void requestDraftPersistence()
    posts.value.push(newPost)
    currentPostId.value = newPost.id
    return newPost
  }

  // 重命名文章
  const renamePost = (id: string, title: string, options: { manual?: boolean } = {}) => {
    const post = getPostById(id)
    if (post) {
      post.titleManuallySet = options.manual ?? true
      post.title = title
      post.updateDatetime = new Date()
    }
  }

  // 删除文章
  const delPost = (id: string) => {
    const idx = findIndexById(id)
    if (idx === -1)
      return

    const [removed] = posts.value.splice(idx, 1)
    trash.value = [{ ...removed, deletedAt: new Date().toISOString() }, ...trash.value]
    currentPostId.value = posts.value[Math.min(idx, posts.value.length - 1)]?.id ?? ``
  }

  // 从最近删除里拿回来
  const restorePost = (id: string) => {
    const item = trash.value.find(entry => entry.id === id)
    if (!item)
      return undefined
    const { deletedAt: _deletedAt, ...post } = item
    const parentAlive = !post.parentId || posts.value.some(entry => entry.id === post.parentId)
    const restored: Post = { ...post, parentId: parentAlive ? post.parentId : null, updateDatetime: new Date() }
    trash.value = trash.value.filter(entry => entry.id !== id)
    posts.value.push(restored)
    currentPostId.value = restored.id
    return restored
  }

  // 从最近删除里彻底删掉
  const purgePost = (id: string) => {
    trash.value = trash.value.filter(entry => entry.id !== id)
  }

  const emptyTrash = () => {
    trash.value = []
  }

  const toggleFavorite = (id: string) => {
    const post = getPostById(id)
    if (!post)
      return false
    post.favorite = !post.favorite
    return post.favorite
  }

  // 更新文章父 ID
  const updatePostParentId = (postId: string, parentId: string | null) => {
    const post = getPostById(postId)
    if (post) {
      post.parentId = parentId
      post.updateDatetime = new Date()
    }
  }

  // 更新文章内容
  const updatePostContent = (id: string, content: string) => {
    const post = getPostById(id)
    if (post) {
      if (followsDraftHeading(post)) {
        const heading = firstDraftHeading(content)
        if (heading)
          post.title = heading
      }
      post.content = content
      post.updateDatetime = new Date()
    }
  }

  // 收起所有文章
  const collapseAllPosts = () => {
    posts.value.forEach((post) => {
      post.collapsed = true
    })
  }

  // 展开所有文章
  const expandAllPosts = () => {
    posts.value.forEach((post) => {
      post.collapsed = false
    })
  }

  return {
    // State
    posts,
    trash,
    currentPostId,
    currentPostIndex,
    currentPost,

    // Getters
    getPostById,
    findIndexById,

    // Actions
    addPost,
    renamePost,
    delPost,
    restorePost,
    purgePost,
    emptyTrash,
    toggleFavorite,
    updatePostParentId,
    updatePostContent,
    collapseAllPosts,
    expandAllPosts,
  }
})
