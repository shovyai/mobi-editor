<script setup lang='ts'>
import type { EditorView } from '@codemirror/view'
import type { Format } from 'vue-pick-colors'
import { altSign, headingLevels as baseHeadingLevels, ctrlKey, ctrlSign, shiftSign } from '@mobi/shared/configs'
import { formatColor } from '@mobi/shared/editor'
import {
  Bold,
  ClipboardPaste,
  Copy,
  FileCode,
  FileDown,
  FileImage,
  FileText,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image,
  Import,
  Italic,
  Link,
  List,
  ListOrdered,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Strikethrough,
  Table,
  Trash2,
  Wand2,
} from 'lucide-vue-next'
import { defineAsyncComponent } from 'vue'
import DEFAULT_CONTENT from '@/assets/example/markdown.md?raw'
import { MobiIcon, RewriteIcon } from '@/components/ui/icon'
import { openAiRewrite, openAiSettings } from '@/composables/useAiGate'
import { useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { useEditorFormat } from '@/composables/useEditorFormat'
import { useImageQuickInsert } from '@/composables/useImageQuickInsert'
import { useLazyMount } from '@/composables/useLazyMount'
import { isFeatureRetired } from '@/config/retired-features'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { usePostStore } from '@/stores/post'
import { useUIStore } from '@/stores/ui'
import { copyPlain } from '@/utils/clipboard'
import { canOpenLooksLibrary } from '@/utils/library'
import { createAsyncDialog, loadImageQuickInsertDialog } from '@/views/lazy-dialogs'

// 颜色选择器只在右键菜单「文字颜色」子菜单打开时才会渲染，不用进首屏的 startup 依赖图。
const PickColors = defineAsyncComponent(() => import('vue-pick-colors'))

const { changeContent } = useContentChangeConfirm()
const editorStore = useEditorStore()
const postStore = usePostStore()
const exportStore = useExportStore()
const uiStore = useUIStore()

const {
  toggleShowInsertFormDialog,
  toggleShowInsertMpCardDialog,
  toggleShowImportMdDialog,
} = uiStore

const { editor } = storeToRefs(editorStore)
const { open: openQuickInsert, isOpen: quickInsertOpen, setOpen: setQuickInsertOpen } = useImageQuickInsert()

// 点击才出现：第一次打开才挂载，代码走异步 chunk（见 lazy-dialogs.ts）。
// 标签名必须有显式绑定，否则 unplugin-vue-components 会把模板里的同名标签补成静态 import
const ImageQuickInsertDialog = createAsyncDialog(loadImageQuickInsertDialog, () => setQuickInsertOpen(false), () => quickInsertOpen.value)
const imageQuickInsertDialogMounted = useLazyMount(() => quickInsertOpen.value)

const { addFormat } = useEditorFormat(editor)

// 文字颜色：给选中文本包一层带 color 的 span
const pickColorsContainer = useTemplateRef(`pickColorsContainer`)
const colorState = reactive({
  format: `rgb` as Format,
  formatOptions: [`rgb`] as Format[],
  textColor: `rgba(0, 0, 0, 1)`,
})

function textColorChanged(color: string) {
  colorState.textColor = color
  if (!editor.value)
    return
  formatColor(editor.value as EditorView, color)
}

const headingIcons = [Heading1, Heading2, Heading3, Heading4, Heading5, Heading6]
const headingLevels = baseHeadingLevels.map((item, index) => ({
  ...item,
  icon: headingIcons[index],
}))

// AI 改写、图文排版、额外导出格式的入口开关见 config/retired-features.ts
const showAiEntry = computed(() => !isFeatureRetired(`aiRewrite`))
const showExtraExports = computed(() => !isFeatureRetired(`extraExports`))

function openMediaLayout() {
  uiStore.toggleLooksLibrary()
}

// 格式化文档
async function formatContent() {
  const doc = await editorStore.formatContent()
  if (doc && postStore.currentPost) {
    postStore.updatePostContent(postStore.currentPostId, doc)
  }
}

// 导入默认内容
async function importDefaultContent() {
  await changeContent({
    title: `重置这篇文档？`,
    description: `当前正文会被默认示例替换。完成后可以通过提示里的“撤销”恢复。`,
    confirmLabel: `重置文档`,
  }, () => editorStore.importContent(DEFAULT_CONTENT), `文档已重置`)
}

// 清空内容
async function clearContent() {
  await changeContent({
    title: `清空这篇正文？`,
    description: `这篇稿子的正文会变为空白，稿子仍保留。完成后可以通过提示里的“撤销”恢复。`,
    confirmLabel: `清空正文`,
  }, () => editorStore.importContent(``), `内容已清空`)
}

// 复制到剪贴板
async function copyToClipboard() {
  const selectedText = editorStore.getSelection()
  copyPlain(selectedText)
}

// 从剪贴板粘贴
async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    editorStore.replaceSelection(text)
  }
  catch (error) {
    console.log(`粘贴失败`, error)
  }
}

// 重置样式确认
function resetStyleConfirm() {
  uiStore.isOpenConfirmDialog = true
}

// 导出函数
function exportEditorContent2HTML() {
  exportStore.exportEditorContent2HTML()
}

function exportEditorContent2PDF() {
  exportStore.exportEditorContent2PDF()
}

function exportEditorContent2MD() {
  exportStore.exportEditorContent2MD(editorStore.getContent())
}

function downloadAsCardImage() {
  exportStore.downloadAsCardImage()
}
</script>

<template>
  <ContextMenu>
    <ContextMenuTrigger as-child>
      <slot />
    </ContextMenuTrigger>
    <ContextMenuContent class="w-64 max-h-[80vh] overflow-y-auto">
      <!-- 插入子菜单 -->
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <MobiIcon :icon="Import" :size="14" class="mr-2" />
          插入
        </ContextMenuSubTrigger>
        <ContextMenuSubContent class="w-48">
          <ContextMenuItem @click="openQuickInsert('single')">
            <MobiIcon :icon="Image" :size="14" class="mr-2" />
            插入图片
          </ContextMenuItem>
          <ContextMenuItem v-if="canOpenLooksLibrary(uiStore.isMobile)" @click="openMediaLayout">
            <MobiIcon :icon="FileImage" :size="14" class="mr-2" />
            换样子
          </ContextMenuItem>
          <ContextMenuItem @click="toggleShowInsertFormDialog()">
            <MobiIcon :icon="Table" :size="14" class="mr-2" />
            表格
          </ContextMenuItem>
          <ContextMenuItem @click="toggleShowInsertMpCardDialog()">
            <MobiIcon :icon="FileText" :size="14" class="mr-2" />
            公众号名片
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <!-- 格式化子菜单 -->
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <MobiIcon :icon="Wand2" :size="14" class="mr-2" />
          文本格式
        </ContextMenuSubTrigger>
        <ContextMenuSubContent class="w-48">
          <ContextMenuItem @click="addFormat(`${ctrlKey}-B`)">
            <MobiIcon :icon="Bold" :size="14" class="mr-2" />
            加粗
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">B</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem @click="addFormat(`${ctrlKey}-I`)">
            <MobiIcon :icon="Italic" :size="14" class="mr-2" />
            斜体
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">I</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem @click="addFormat(`${ctrlKey}-D`)">
            <MobiIcon :icon="Strikethrough" :size="14" class="mr-2" />
            删除线
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">D</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem @click="addFormat(`${ctrlKey}-K`)">
            <MobiIcon :icon="Link" :size="14" class="mr-2" />
            超链接
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">K</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem @click="addFormat(`${ctrlKey}-E`)">
            <MobiIcon :icon="FileCode" :size="14" class="mr-2" />
            行内代码
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">E</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <MobiIcon :icon="Paintbrush" :size="14" class="mr-2" />
              文字颜色
            </ContextMenuSubTrigger>
            <ContextMenuSubContent class="w-min">
              <div ref="pickColorsContainer" class="p-1">
                <PickColors
                  v-model:value="colorState.textColor"
                  show-alpha
                  :format="colorState.format" :format-options="colorState.formatOptions"
                  :theme="uiStore.isDark ? 'dark' : 'light'"
                  :popup-container="pickColorsContainer!"
                  @change="textColorChanged"
                />
              </div>
            </ContextMenuSubContent>
          </ContextMenuSub>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <!-- 标题子菜单 -->
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <MobiIcon :icon="Heading1" :size="14" class="mr-2" />
          标题
        </ContextMenuSubTrigger>
        <ContextMenuSubContent class="w-48">
          <ContextMenuItem
            v-for="{ level, icon, label } in headingLevels"
            :key="level"
            @click="addFormat(`${ctrlKey}-${level}`)"
          >
            <MobiIcon :icon="icon" :size="14" class="mr-2" />
            {{ label }}
            <ContextMenuShortcut>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
              <kbd class="mx-1 bg-mobi-fill-selected">{{ level }}</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <!-- 列表 -->
      <ContextMenuItem @click="addFormat(`${ctrlKey}-U`)">
        <MobiIcon :icon="List" :size="14" class="mr-2" />
        无序列表
        <ContextMenuShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">U</kbd>
        </ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem @click="addFormat(`${ctrlKey}-O`)">
        <MobiIcon :icon="ListOrdered" :size="14" class="mr-2" />
        有序列表
        <ContextMenuShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">O</kbd>
        </ContextMenuShortcut>
      </ContextMenuItem>

      <ContextMenuSeparator />

      <!-- AI 改写（入口退场时连同它后面那条分隔线一起不画，见 config/retired-features.ts） -->
      <ContextMenuSub v-if="showAiEntry">
        <ContextMenuSubTrigger data-ai-context-entry>
          <MobiIcon :icon="RewriteIcon" :size="14" class="mr-2" />
          AI
        </ContextMenuSubTrigger>
        <ContextMenuSubContent class="w-44">
          <ContextMenuItem data-ai-rewrite-context @click="openAiRewrite()">
            改写
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem @click="openAiSettings()">
            AI 设置
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSeparator v-if="showAiEntry" />

      <!-- 导入导出操作 -->
      <ContextMenuItem @click="toggleShowImportMdDialog(true)">
        <MobiIcon :icon="FileUp" :size="14" class="mr-2" />
        导入 .md 文档
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <MobiIcon :icon="FileDown" :size="14" class="mr-2" />
          导出
        </ContextMenuSubTrigger>
        <ContextMenuSubContent class="w-48">
          <ContextMenuItem @click="exportEditorContent2MD()">
            <MobiIcon :icon="FileDown" :size="14" class="mr-2" />
            导出 .md 文档
          </ContextMenuItem>
          <ContextMenuItem v-if="showExtraExports" @click="exportEditorContent2HTML()">
            <MobiIcon :icon="FileCode" :size="14" class="mr-2" />
            导出 .html
          </ContextMenuItem>
          <ContextMenuItem v-if="showExtraExports" @click="exportEditorContent2PDF()">
            <MobiIcon :icon="FileText" :size="14" class="mr-2" />
            导出 .pdf
          </ContextMenuItem>
          <ContextMenuItem v-if="showExtraExports" @click="downloadAsCardImage()">
            <MobiIcon :icon="FileImage" :size="14" class="mr-2" />
            导出 .png
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSeparator />

      <!-- 文档操作 -->
      <ContextMenuItem @click="formatContent()">
        <MobiIcon :icon="Wand2" :size="14" class="mr-2" />
        格式化
        <ContextMenuShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ altSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ shiftSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">F</kbd>
        </ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem @click="importDefaultContent()">
        <MobiIcon :icon="RefreshCw" :size="14" class="mr-2" />
        重置文档
      </ContextMenuItem>
      <ContextMenuItem @click="resetStyleConfirm()">
        <MobiIcon :icon="RotateCcw" :size="14" class="mr-2" />
        重置样式
      </ContextMenuItem>
      <ContextMenuItem @click="clearContent()">
        <MobiIcon :icon="Trash2" :size="14" class="mr-2" />
        清空内容
      </ContextMenuItem>

      <ContextMenuSeparator />

      <!-- 编辑操作 -->
      <ContextMenuItem @click="copyToClipboard()">
        <MobiIcon :icon="Copy" :size="14" class="mr-2" />
        复制
        <ContextMenuShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">C</kbd>
        </ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem @click="pasteFromClipboard">
        <MobiIcon :icon="ClipboardPaste" :size="14" class="mr-2" />
        粘贴
        <ContextMenuShortcut>
          <kbd class="mx-1 bg-mobi-fill-selected">{{ ctrlSign }}</kbd>
          <kbd class="mx-1 bg-mobi-fill-selected">V</kbd>
        </ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>

  <ImageQuickInsertDialog v-if="imageQuickInsertDialogMounted" />
</template>
