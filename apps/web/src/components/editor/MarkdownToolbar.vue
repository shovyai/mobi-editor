<script setup lang="ts">
import type { MarkdownToolbarCommand } from '@/utils/markdown-toolbar'
import {
  Bold,
  Code2,
  Contact,
  Ellipsis,
  Heading,
  ImagePlus,
  Italic,
  LayoutTemplate,
  Link2,
  List,
  ListOrdered,
  Plus,
  Quote,
  Strikethrough,
  Table,
} from 'lucide-vue-next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ComponentIcon, MobiIcon, RewriteIcon } from '@/components/ui/icon'
import { openAiRewrite, openAiSettings } from '@/composables/useAiGate'
import { useImageQuickInsert } from '@/composables/useImageQuickInsert'
import { isFeatureRetired } from '@/config/retired-features'
import { useEditorStore } from '@/stores/editor'
import { useUIStore } from '@/stores/ui'
import { autoFormatMarkdown, createAutoFormatTransaction } from '@/utils/auto-format-markdown'
import { applyMarkdownCommand } from '@/utils/markdown-toolbar'

const editorStore = useEditorStore()
const uiStore = useUIStore()
const { open: openQuickInsert } = useImageQuickInsert()
const toolbarRef = ref<HTMLElement | null>(null)
const hostRef = ref<HTMLElement | null>(null)
onMounted(() => {
  hostRef.value = toolbarRef.value?.parentElement ?? null
})
const { width: hostWidth } = useElementSize(hostRef)
// 工具条永远一行：编辑栏窄到放不下时，图片 / 表格 / 插入 / 自动排版收进「⋯」
// AI 改写入口退场（config/retired-features.ts），恢复时把那里的开关改回 false
const showAiEntry = computed(() => !isFeatureRetired(`aiRewrite`))
const compact = computed(() => hostWidth.value > 0 && hostWidth.value < 560)

function autoFormatContent() {
  const view = editorStore.editor
  if (!view)
    return

  const content = view.state.doc.toString()
  if (!content.trim()) {
    toast.info(`暂无可排版内容`)
    return
  }

  const result = autoFormatMarkdown(content)
  if (!result.changed) {
    toast.info(`当前内容已经排版`)
    return
  }

  const selection = view.state.selection.main
  const scrollTop = view.scrollDOM.scrollTop
  view.dispatch(createAutoFormatTransaction(content, result, {
    anchor: selection.anchor,
    head: selection.head,
  }))
  view.focus()
  requestAnimationFrame(() => {
    view.scrollDOM.scrollTop = scrollTop
  })
  toast.success(`已整理 ${result.stats.headings} 个标题、${result.stats.listItems} 个列表项、${result.stats.paragraphs} 个段落`)
}

const inlineGroup: Array<{
  command: MarkdownToolbarCommand
  label: string
  icon: typeof Bold
}> = [
  { command: `bold`, label: `加粗`, icon: Bold },
  { command: `italic`, label: `斜体`, icon: Italic },
  { command: `strike`, label: `删除线`, icon: Strikethrough },
  { command: `link`, label: `链接`, icon: Link2 },
]

const blockGroup: typeof inlineGroup = [
  { command: `quote`, label: `引用`, icon: Quote },
  { command: `unordered-list`, label: `无序列表`, icon: List },
  { command: `ordered-list`, label: `有序列表`, icon: ListOrdered },
]

const headingItems: Array<{ command: MarkdownToolbarCommand, label: string }> = [
  { command: `heading-1`, label: `一级标题` },
  { command: `heading-2`, label: `二级标题` },
  { command: `heading-3`, label: `三级标题` },
]

function runCommand(command: MarkdownToolbarCommand) {
  const view = editorStore.editor
  if (!view)
    return

  const selection = view.state.selection.main
  const result = applyMarkdownCommand(
    view.state.doc.toString(),
    { from: selection.from, to: selection.to },
    command,
  )
  view.dispatch({
    changes: { from: result.from, to: result.to, insert: result.insert },
    selection: result.selection,
    scrollIntoView: true,
  })
  view.focus()
}

function insertImage() {
  openQuickInsert(`single`)
}

function insertTable() {
  uiStore.toggleShowInsertFormDialog(true)
}

function insertMpCard() {
  uiStore.toggleShowInsertMpCardDialog(true)
}

function insertCode() {
  runCommand(`code`)
}

function openBlockLibrary() {
  void uiStore.openBlockLibrary()
}

function openTemplates() {
  uiStore.toggleShowTemplateDialog(true)
}
</script>

<template>
  <nav ref="toolbarRef" class="markdown-toolbar" aria-label="Markdown 快捷格式">
    <div class="markdown-toolbar__rail">
      <div class="markdown-toolbar__group">
        <button
          v-for="item in inlineGroup"
          :key="item.command"
          type="button"
          class="markdown-toolbar__button"
          :aria-label="item.label"
          :title="item.label"
          @mousedown.prevent
          @click="runCommand(item.command)"
        >
          <MobiIcon :icon="item.icon" :size="20" />
        </button>
      </div>
      <div class="markdown-toolbar__group">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="markdown-toolbar__button" aria-label="标题" title="标题" @mousedown.prevent>
              <MobiIcon :icon="Heading" :size="20" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="min-w-32" @close-auto-focus.prevent>
            <DropdownMenuItem v-for="item in headingItems" :key="item.command" @select="runCommand(item.command)">
              {{ item.label }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          v-for="item in blockGroup"
          :key="item.command"
          type="button"
          class="markdown-toolbar__button"
          :aria-label="item.label"
          :title="item.label"
          @mousedown.prevent
          @click="runCommand(item.command)"
        >
          <MobiIcon :icon="item.icon" :size="20" />
        </button>
      </div>
      <div v-if="!compact" class="markdown-toolbar__group markdown-toolbar__group--insert">
        <button
          type="button"
          class="markdown-toolbar__button markdown-toolbar__button--image"
          aria-label="插入图片"
          title="插入图片"
          @mousedown.prevent
          @click="insertImage"
        >
          <MobiIcon :icon="ImagePlus" :size="20" />
        </button>
        <button
          type="button"
          class="markdown-toolbar__button"
          aria-label="插入表格"
          title="插入表格"
          @mousedown.prevent
          @click="insertTable"
        >
          <MobiIcon :icon="Table" :size="20" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="markdown-toolbar__button markdown-toolbar__button--text" aria-label="插入" title="插入" @mousedown.prevent>
              <MobiIcon :icon="Plus" :size="20" />
              <span>插入</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="min-w-40" @close-auto-focus.prevent>
            <DropdownMenuItem @select="insertMpCard">
              <MobiIcon :icon="Contact" class="mr-2" /> 公众号名片
            </DropdownMenuItem>
            <DropdownMenuItem @select="openBlockLibrary">
              <MobiIcon :icon="ComponentIcon" class="mr-2" /> 组件库
            </DropdownMenuItem>
            <DropdownMenuItem @select="openTemplates">
              <MobiIcon :icon="LayoutTemplate" class="mr-2" /> 模板
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="insertCode">
              <MobiIcon :icon="Code2" class="mr-2" /> 行内代码
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div v-if="!compact && showAiEntry" class="markdown-toolbar__group">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="markdown-toolbar__button markdown-toolbar__button--text" aria-label="AI" title="AI" data-ai-entry @mousedown.prevent>
              <MobiIcon :icon="RewriteIcon" :size="20" />
              <span>AI</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="min-w-40" @close-auto-focus.prevent>
            <DropdownMenuItem data-ai-rewrite-entry @select="openAiRewrite()">
              AI 改写
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="openAiSettings()">
              AI 设置
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div v-if="!compact" class="markdown-toolbar__group markdown-toolbar__group--auto-format">
        <button
          type="button"
          class="markdown-toolbar__button markdown-toolbar__button--text"
          aria-label="自动排版"
          title="自动排版"
          @mousedown.prevent
          @click="autoFormatContent"
        >
          <span>自动排版</span>
        </button>
      </div>
      <div v-else class="markdown-toolbar__group">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="markdown-toolbar__button" aria-label="更多格式" title="更多" @mousedown.prevent>
              <MobiIcon :icon="Ellipsis" :size="20" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="min-w-40" @close-auto-focus.prevent>
            <DropdownMenuItem @select="insertImage">
              插入图片
            </DropdownMenuItem>
            <DropdownMenuItem @select="insertTable">
              插入表格
            </DropdownMenuItem>
            <DropdownMenuItem @select="insertMpCard">
              公众号名片
            </DropdownMenuItem>
            <DropdownMenuItem @select="openBlockLibrary">
              组件库
            </DropdownMenuItem>
            <DropdownMenuItem @select="openTemplates">
              模板
            </DropdownMenuItem>
            <DropdownMenuItem @select="insertCode">
              行内代码
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="autoFormatContent">
              自动排版
            </DropdownMenuItem>
            <template v-if="showAiEntry">
              <DropdownMenuSeparator />
              <DropdownMenuItem data-ai-entry-compact @select="openAiRewrite()">
                AI 改写
              </DropdownMenuItem>
              <DropdownMenuItem @select="openAiSettings()">
                AI 设置
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  </nav>
</template>

<style scoped lang="less">
.markdown-toolbar {
  position: absolute;
  z-index: 20;
  left: 50%;
  bottom: var(--mobi-write-toolbar-gap);
  display: flex;
  height: var(--mobi-write-toolbar-h);
  width: max-content;
  max-width: calc(100% - 32px);
  transform: translateX(-50%);
  align-items: center;
  min-width: 0;
  padding: 0 8px;
  border: 1px solid var(--mobi-line);
  border-radius: 12px;
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-3);
}

.markdown-toolbar__rail {
  display: flex;
  flex-wrap: nowrap;
  min-width: 0;
  align-items: center;
  gap: 0;
}

/* 分组之间只用一条细线隔开，不再给每组套一个描边盒子 */
.markdown-toolbar__group {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  border: 0;
  background: transparent;
}

.markdown-toolbar__group + .markdown-toolbar__group {
  margin-left: 6px;
  padding-left: 6px;
  border-left: 1px solid var(--mobi-line);
}

.markdown-toolbar__button {
  display: inline-flex;
  height: 34px;
  min-width: 34px;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.markdown-toolbar__button:hover {
  background: var(--mobi-fill-press);
}

.markdown-toolbar__button:focus-visible {
  position: relative;
  z-index: 1;
  outline: 2px solid hsl(var(--ring));
  outline-offset: -2px;
}

.markdown-toolbar__button--text {
  padding-inline: 10px;
}

.markdown-toolbar__button--text span {
  font-size: var(--mobi-fs-sm);
  font-weight: 500;
  white-space: nowrap;
}
</style>
