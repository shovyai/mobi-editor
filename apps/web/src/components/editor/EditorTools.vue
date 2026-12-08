<script setup lang="ts">
import { ListTree, Redo2, Replace, Search, Undo2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useEditorStore } from '@/stores/editor'
import { useUIStore } from '@/stores/ui'

// 写页稿名下面一行右侧的编辑小工具：撤销、重做、查找、替换、目录开关。
// 它们原来在「更多 → 编辑 / 设置」里，离正文很远。
//
// 「目录」按钮是双语义的，取决于编辑栏够不够宽（父组件通过 wide 传进来）：
// - 够宽：左侧有目录面板，按钮切的是「目录显示」偏好（isOutlineShown，落盘）
// - 不够宽：没有面板，只有悬浮目录浮层，按钮切的是浮层开合（isFloatingTocOpen，不落盘）
const props = withDefaults(defineProps<{ wide?: boolean }>(), { wide: false })

const editorStore = useEditorStore()
const uiStore = useUIStore()
const { isOutlineShown, isFloatingTocOpen } = storeToRefs(uiStore)
const isTocOn = computed(() => props.wide ? isOutlineShown.value : isFloatingTocOpen.value)

function toggleToc() {
  if (props.wide)
    uiStore.toggleOutlineShown()
  else
    uiStore.toggleFloatingTocOpen()
}

function selectedText() {
  const view = editorStore.editor
  if (!view)
    return ``
  const selection = view.state.selection.main
  return view.state.doc.sliceString(selection.from, selection.to).trim()
}

function openSearch(replace = false) {
  if (!editorStore.editor)
    return
  uiStore.openSearchTab(selectedText(), replace)
}
</script>

<template>
  <div class="editor-tools" role="toolbar" aria-label="编辑工具">
    <button type="button" aria-label="撤销" title="撤销" @mousedown.prevent @click="editorStore.undoEdit()">
      <MobiIcon :icon="Undo2" :size="20" />
    </button>
    <button type="button" aria-label="重做" title="重做" @mousedown.prevent @click="editorStore.redoEdit()">
      <MobiIcon :icon="Redo2" :size="20" />
    </button>
    <button type="button" aria-label="查找" title="查找" @click="openSearch(false)">
      <MobiIcon :icon="Search" :size="20" />
    </button>
    <button type="button" aria-label="替换" title="替换" @click="openSearch(true)">
      <MobiIcon :icon="Replace" :size="20" />
    </button>
    <button
      type="button"
      class="toc-toggle-btn"
      :class="{ 'is-on': isTocOn }"
      :aria-pressed="isTocOn"
      aria-label="目录"
      title="显示或隐藏目录"
      @click="toggleToc"
    >
      <MobiIcon :icon="ListTree" :size="20" />
    </button>
  </div>
</template>

<style scoped>
.editor-tools {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.editor-tools button {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.editor-tools button:hover {
  background: var(--mobi-fill-press);
  color: var(--mobi-text);
}

.editor-tools button.is-on {
  color: var(--mobi-text);
}

.editor-tools button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}
</style>
