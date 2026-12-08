import type { BuiltinTemplate } from '@/utils/templates/types'
import { themeOptions } from '@mobi/shared/configs'
import { useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { useThemeChange } from '@/composables/useThemeChange'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { buildTemplateContent } from '@/utils/templates/build'
import { toast } from '@/utils/toast'

export function useBuiltinTemplate() {
  const { changeContent } = useContentChangeConfirm()
  const { themeChanged } = useThemeChange()
  const editorStore = useEditorStore()
  const postStore = usePostStore()

  function themeLabel(template: BuiltinTemplate) {
    return themeOptions.find(item => item.value === template.themeId)?.label ?? template.themeId
  }

  /** 替换整篇正文并换到推荐主题。撤销提示只还原正文，主题要在主题库里自己换回去。 */
  async function applyTemplate(template: BuiltinTemplate) {
    const content = buildTemplateContent(template)
    return changeContent({
      title: `用模板「${template.name}」替换当前正文？`,
      description: `当前正文会被模板内容替换，主题会换成「${themeLabel(template)}」。撤销只能还原正文，主题可以到主题库里换回去。自定义的主色和标题样式会恢复为该主题的默认值。`,
      confirmLabel: `使用模板`,
    }, () => {
      editorStore.importContent(content)
      if (postStore.currentPost)
        postStore.updatePostContent(postStore.currentPost.id, content)
      themeChanged(template.themeId, `library`)
    }, `已套用模板「${template.name}」，把【】里的内容换成你自己的`)
  }

  /** 只把正文插到光标处，不换主题。前后补足空行；编辑器还没挂载时返回 false */
  function insertTemplate(template: BuiltinTemplate) {
    if (!editorStore.insertBlockAtCursor(buildTemplateContent(template))) {
      toast.error(`编辑器还没准备好，稍后再试。`)
      return false
    }
    if (postStore.currentPost)
      postStore.updatePostContent(postStore.currentPost.id, editorStore.getContent())
    toast.success(`已插入模板「${template.name}」，把【】里的内容换成你自己的`)
    return true
  }

  return { applyTemplate, insertTemplate, themeLabel }
}
