import type { CodeBlockFrame } from '@mobi/shared/configs'
import { initRenderer, markdownNeedsMathJax } from '@mobi/core'
import { postProcessHtml, renderMarkdown } from '@/utils'
import { countDraftCharacters } from '@/utils/draft-statistics'
import { ensureMathJax, isMathJaxReady } from '@/utils/mathjax'
import { useThemeStore } from './theme'
import { useUIStore } from './ui'

/**
 * 渲染 Store
 * 负责 Markdown 渲染、HTML 输出、标题提取等
 */
export const useRenderStore = defineStore(`render`, () => {
  // 输出的 HTML
  const output = ref(``)
  const previewContentOverride = ref<string | null>(null)

  // 阅读时间统计
  const readingTime = reactive({
    chars: 0,
    words: 0,
    minutes: 0,
  })

  // 文章标题列表（用于生成目录）
  const titleList = ref<{
    url: string
    title: string
    level: number
  }[]>([])

  // 渲染器实例（延迟初始化）
  let renderer: ReturnType<typeof initRenderer> | null = null

  /**
   * 初始化渲染器（新主题系统）
   * 主题样式通过 useThemeStore().applyCurrentTheme() 注入到 <style> 标签
   */
  const initRendererInstance = (options?: {
    isShowCodeLanguage?: boolean
    isShowLineNumber?: boolean
    codeBlockFrame?: CodeBlockFrame
  }) => {
    renderer = initRenderer(options || {})
    return renderer
  }

  // 获取渲染器
  const getRenderer = () => renderer

  // 提取标题
  const extractTitles = () => {
    const div = document.createElement(`div`)
    div.innerHTML = output.value
    const list = div.querySelectorAll<HTMLElement>(`[data-heading]`)

    titleList.value = []
    let i = 0
    for (const item of list) {
      item.setAttribute(`id`, `${i}`)
      titleList.value.push({
        url: `#${i}`,
        title: `${item.textContent}`,
        level: Number(item.tagName.slice(1)),
      })
      i++
    }
    output.value = div.innerHTML
  }

  // 渲染内容
  const render = (content: string) => {
    if (!renderer) {
      throw new Error(`Renderer not initialized. Call initRendererInstance first.`)
    }

    const themeStore = useThemeStore()
    const uiStore = useUIStore()

    // 重置渲染器配置
    // 注意：isUseIndent 和 isUseJustify 通过 CSS 变量处理，不需要传递给渲染器
    renderer.reset({
      citeStatus: themeStore.isCiteStatus,
      legend: themeStore.legend,
      countStatus: themeStore.isCountStatus,
      isShowCodeLanguage: themeStore.isShowCodeLanguage,
      isShowLineNumber: themeStore.isShowLineNumber,
      codeBlockFrame: themeStore.codeBlockFrame,
      themeMode: uiStore.isDark ? `dark` : `light`,
      headingDecorationStatus: themeStore.isHeadingDecorationStatus,
      headingDecorationUrl: themeStore.headingDecorationUrl,
      headingDecorationPosition: themeStore.headingDecorationPosition,
    })

    // 渲染 Markdown
    const { html: baseHtml, readingTime: readingTimeResult } = renderMarkdown(content, renderer)

    // 更新统计信息
    readingTime.chars = countDraftCharacters(content)
    readingTime.words = readingTimeResult.words
    readingTime.minutes = Math.ceil(readingTimeResult.minutes)

    // 后处理 HTML
    output.value = postProcessHtml(baseHtml, readingTimeResult, renderer)

    // 提取标题
    extractTitles()

    if (markdownNeedsMathJax(content) && !isMathJaxReady()) {
      void ensureMathJax().then(() => {
        render(content)
      }).catch((error) => {
        console.error(error)
      })
    }

    return output.value
  }

  const resolvePreviewContent = (content: string) => {
    return previewContentOverride.value ?? content
  }

  const setPreviewContentOverride = (content?: string | null) => {
    previewContentOverride.value = content?.trim() ? content : null
  }

  const clearPreviewContentOverride = () => {
    previewContentOverride.value = null
  }

  return {
    // State
    output,
    previewContentOverride,
    readingTime,
    titleList,

    // Actions
    initRendererInstance,
    getRenderer,
    render,
    resolvePreviewContent,
    setPreviewContentOverride,
    clearPreviewContentOverride,
    extractTitles,
  }
})
