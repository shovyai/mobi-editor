<script setup lang="ts">
import type { FeedbackSource } from '@/utils/feedback'
import { BookOpen, CircleHelp, Info, MessageSquare, Moon, Sun } from 'lucide-vue-next'
import SettingsDropdown from '@/components/editor/editor-header/SettingsDropdown.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MobiIcon } from '@/components/ui/icon'
import { Menubar } from '@/components/ui/menubar'
import { useLazyMount } from '@/composables/useLazyMount'
import { useUIStore } from '@/stores/ui'
import { readEntryState, shouldShowEntryDot, writeEntryState } from '@/utils/feedback-nudge'
import { createAsyncDialog, loadFeedbackDialog } from '@/views/lazy-dialogs'

// 顶栏右侧两个独立的小按钮：深浅外观、帮助（语法课 / 反馈 / 关于）。
// 它们原来都埋在「更多」的子菜单里，和页面内容搅在一起，也不容易被发现。
const uiStore = useUIStore()
const { isDark } = storeToRefs(uiStore)
// 反馈弹窗：第一次打开才挂载，代码走异步 chunk（见 lazy-dialogs.ts）。
// 标签名必须有显式绑定，否则 unplugin-vue-components 会把模板里的同名标签补成静态 import
const FeedbackDialog = createAsyncDialog(loadFeedbackDialog, () => { uiStore.isShowFeedbackDialog = false }, () => uiStore.isShowFeedbackDialog)
const feedbackDialogMounted = useLazyMount(() => uiStore.isShowFeedbackDialog)
const aboutDialogVisible = ref(false)
const markdownGuideDialogVisible = ref(false)
const entryState = ref(readEntryState())
const showFeedbackDot = computed(() => shouldShowEntryDot(entryState.value))

onMounted(() => {
  entryState.value = { ...entryState.value, sessions: entryState.value.sessions + 1 }
  writeEntryState(entryState.value)
  if (new URLSearchParams(location.search).get(`feedback`) === `1`)
    openFeedback(`error`)
})

function openFeedback(source: FeedbackSource = `button`) {
  if (!entryState.value.opened) {
    entryState.value = { ...entryState.value, opened: true }
    writeEntryState(entryState.value)
  }
  uiStore.openFeedback({ source })
}
</script>

<template>
  <div class="flex items-center">
    <Menubar class="h-auto border-0 bg-transparent p-0">
      <SettingsDropdown />
    </Menubar>
    <button
      type="button"
      class="header-icon"
      :aria-label="isDark ? '切换到浅色' : '切换到深色'"
      :title="isDark ? '浅色' : '深色'"
      @click="uiStore.toggleDark()"
    >
      <MobiIcon v-if="isDark" :icon="Sun" :size="20" />
      <MobiIcon v-else :icon="Moon" :size="20" />
    </button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <button type="button" class="header-icon relative" aria-label="帮助" title="帮助">
          <MobiIcon :icon="CircleHelp" :size="20" />
          <span v-if="showFeedbackDot" class="feedback-entry__dot absolute right-1.5 top-1.5 size-1.5 rounded-full bg-mobi-primary" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-48">
        <DropdownMenuItem @select="markdownGuideDialogVisible = true">
          <MobiIcon :icon="BookOpen" class="mr-2" /> Markdown 语法课
        </DropdownMenuItem>
        <DropdownMenuItem @select="openFeedback('menu')">
          <MobiIcon :icon="MessageSquare" class="mr-2" /> 反馈
        </DropdownMenuItem>
        <DropdownMenuItem @select="aboutDialogVisible = true">
          <MobiIcon :icon="Info" class="mr-2" /> 关于
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>

  <AboutDialog :visible="aboutDialogVisible" @close="aboutDialogVisible = false" />
  <MarkdownGuideDialog :visible="markdownGuideDialogVisible" @close="markdownGuideDialogVisible = false" />
  <FeedbackDialog v-if="feedbackDialogMounted" />
</template>

<style scoped>
/* 顶栏图标按钮：36×36，和保存状态、主按钮同一行时高度错落更协调 */
.header-icon {
  display: inline-flex;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text-secondary);
  cursor: pointer;
}

.header-icon:hover {
  background: var(--mobi-fill-press);
}

.header-icon:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}
</style>
