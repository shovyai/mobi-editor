import { useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { titleFromImportedMarkdown } from '@/utils/imported-markdown'
import { trackContentEdit } from '@/utils/telemetry'

const MARKDOWN_FILE_PATTERN = /\.(md|markdown|txt)$/i

function isSupportedMarkdownFile(file: File) {
  return MARKDOWN_FILE_PATTERN.test(file.name)
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.readAsText(file, `UTF-8`)
    reader.onload = event => resolve((event.target?.result as string) || ``)
    reader.onerror = () => resolve(``)
  })
}

export function useMarkdownImportActions() {
  const { changeContent } = useContentChangeConfirm()
  const editorStore = useEditorStore()
  const postStore = usePostStore()

  async function applyImportedMarkdown(content: string, fallbackTitle = `未命名`) {
    return changeContent({
      title: `导入并替换当前正文？`,
      description: `当前正文会被导入文稿替换，稿子标题会按文稿更新。完成后可以通过提示里的“撤销”恢复。`,
      confirmLabel: `导入文稿`,
    }, () => {
      trackContentEdit(`file`, content.length)
      editorStore.importContent(content)
      const post = postStore.currentPost
      if (post) {
        postStore.updatePostContent(post.id, content)
        postStore.renamePost(post.id, titleFromImportedMarkdown(content, fallbackTitle), { manual: false })
      }
    }, `Markdown 已导入`)
  }

  async function importMarkdownFiles(files: File[]) {
    const validFiles = files.filter(isSupportedMarkdownFile)
    if (validFiles.length === 0) {
      toast.error(`请选择 Markdown 文件（.md / .markdown / .txt）`)
      return false
    }

    const contents = await Promise.all(validFiles.map(readFileAsText))
    const merged = contents.filter(content => content.trim()).join(`\n\n`)
    if (!merged) {
      toast.error(`导入失败，文件内容为空`)
      return false
    }

    const fallback = validFiles[0]?.name.replace(/\.(md|markdown|txt)$/i, ``) || `未命名`
    if (!await applyImportedMarkdown(merged, fallback))
      return false
    return true
  }

  return {
    importMarkdownFiles,
    applyImportedMarkdown,
    isSupportedMarkdownFile,
  }
}
