import type { ObsidianBridge } from '@/embed/obsidian-bridge'
import { until } from '@vueuse/core'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { loadObsidianNote, rememberInHistory } from '@/embed/load-note'
import { isObsidianEmbed, startObsidianBridge } from '@/embed/obsidian-bridge'
import { ObsidianSyncClient } from '@/embed/sync-client'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { trackContentEdit } from '@/utils/telemetry'
import { toast } from '@/utils/toast'

const CONFLICT_TOAST_ID = `obsidian-conflict`
/** 嵌入 Obsidian 时加在 html 上，全局样式据此关掉 backdrop-filter（见 assets/index.css） */
const EMBED_CLASS = `obsidian-embed`

/** 在 App 里调用一次：嵌入 Obsidian 时启动与宿主的握手，并把送入的笔记载入编辑器 */
export function useObsidianEmbed() {
  let stop: (() => void) | undefined

  onMounted(() => {
    if (!isObsidianEmbed(window))
      return
    document.documentElement.classList.add(EMBED_CLASS)
    const postStore = usePostStore()
    const editorStore = useEditorStore()
    const profileStore = useAccountProfileStore()
    // 必须是响应式的：watch 的 getter 在路径对不上时不会读 post.content，路径赋值后要靠它触发重算并订阅正文
    const notePath = ref(``)
    let bridge: ObsidianBridge | null = null

    const client = new ObsidianSyncClient({
      post: (message) => { bridge?.post(message) },
      // 读编辑器里的实时内容：编辑器要过 300 毫秒才把输入写进稿子，这段时间里到达的 update 不能当成「没有未同步改动」
      getContent: () => editorStore.getContent(),
      setContent: (markdown) => {
        const post = postStore.currentPost
        if (!post)
          return
        // 先把编辑器里还没存进稿子的输入存下来，再记进历史，免得替换时丢掉
        postStore.updatePostContent(post.id, editorStore.getContent())
        rememberInHistory(post)
        postStore.updatePostContent(post.id, markdown)
        editorStore.importContent(markdown)
      },
      notifyConflict: (_reason, choose) => {
        toast.warning(`笔记在 Obsidian 里和墨笔里都改了`, {
          id: CONFLICT_TOAST_ID,
          duration: Infinity,
          description: `选一边保留，另一边的内容会进入历史（用笔记版本）或被覆盖（用墨笔版本）。`,
          action: { label: `用笔记版本`, onClick: () => { toast.dismiss(CONFLICT_TOAST_ID); choose(`note`) } },
          cancel: { label: `用墨笔版本`, onClick: () => { toast.dismiss(CONFLICT_TOAST_ID); choose(`mobi`) } },
        })
      },
      notifyInfo: text => toast.info(text),
    })

    bridge = startObsidianBridge({
      win: window,
      appVersion: typeof __APP_VERSION__ !== `undefined` ? __APP_VERSION__ : `0.0.0`,
      onInit: async (init) => {
        // 编辑器还没挂载时 importContent 会静默返回，先等它就绪
        await until(() => editorStore.editor).not.toBeNull({ timeout: 5000, throwOnTimeout: true })
        notePath.value = init.path
        const markdown = client.begin(init)
        const { reused } = loadObsidianNote({ ...init, markdown }, {
          posts: postStore.posts,
          addPost: postStore.addPost,
          getPost: postStore.getPostById,
          updatePostContent: postStore.updatePostContent,
          setCurrentPost: (id) => { postStore.currentPostId = id },
          importContent: content => editorStore.importContent(content),
          profileId: profileStore.currentProfileId,
          track: chars => trackContentEdit(`file`, chars),
        })
        toast.success(reused ? `已从 Obsidian 更新「${init.title}」，旧内容在历史里` : `已从 Obsidian 载入「${init.title}」`)
      },
      onUpdate: update => client.applyUpdate(update),
      onConflict: conflict => client.onConflict(conflict),
      onProtocolMismatch: () => {
        toast.error(`Obsidian 插件与墨笔的协议版本不一致，请更新插件`)
      },
    })

    // 只看和这篇笔记对应的稿子；切到别的稿子时不会把别的内容写进笔记
    const unwatch = watch(
      () => {
        const post = postStore.currentPost
        return post && post.obsidianPath === notePath.value ? post.content : null
      },
      (content) => {
        if (content !== null)
          client.onContentChanged()
      },
    )

    stop = () => {
      document.documentElement.classList.remove(EMBED_CLASS)
      unwatch()
      client.stop()
      bridge?.stop()
    }
  })

  onUnmounted(() => stop?.())
}
