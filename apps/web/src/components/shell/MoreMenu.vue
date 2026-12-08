<script setup lang="ts">
import type { CopyMode } from '@/utils/copy-formats'
import type { FeedbackSource } from '@/utils/feedback'
import { MoreHorizontal } from 'lucide-vue-next'
import BottomSheet from '@/components/drawers/BottomSheet.vue'
import EditDropdown from '@/components/editor/editor-header/EditDropdown.vue'
import FileDropdown from '@/components/editor/editor-header/FileDropdown.vue'
import HelpDropdown from '@/components/editor/editor-header/HelpDropdown.vue'
import SettingsDropdown from '@/components/editor/editor-header/SettingsDropdown.vue'
import { MobiIcon } from '@/components/ui/icon'
import { provideFlatMenu } from '@/components/ui/menubar/flat-menu'
import { useLazyMount } from '@/composables/useLazyMount'
import { useUIStore } from '@/stores/ui'
import { readEntryState, shouldShowEntryDot, writeEntryState } from '@/utils/feedback-nudge'
import { createAsyncDialog, loadFeedbackDialog } from '@/views/lazy-dialogs'

const emit = defineEmits<{
  copyFormat: [mode: CopyMode]
}>()

const uiStore = useUIStore()
// 反馈弹窗：第一次打开才挂载，代码走异步 chunk（见 lazy-dialogs.ts）。
// 标签名必须有显式绑定，否则 unplugin-vue-components 会把模板里的同名标签补成静态 import
const FeedbackDialog = createAsyncDialog(loadFeedbackDialog, () => { uiStore.isShowFeedbackDialog = false }, () => uiStore.isShowFeedbackDialog)
const feedbackDialogMounted = useLazyMount(() => uiStore.isShowFeedbackDialog)
const open = ref(false)
// 面板里的菜单项点完就关面板
provideFlatMenu({ close: () => { open.value = false } })
const aboutDialogVisible = ref(false)
const markdownGuideDialogVisible = ref(false)
const entryState = ref(readEntryState())
const showFeedbackDot = computed(() => shouldShowEntryDot(entryState.value))

onMounted(() => {
  entryState.value = { ...entryState.value, sessions: entryState.value.sessions + 1 }
  writeEntryState(entryState.value)
  if (new URLSearchParams(location.search).get(`feedback`) === `1`)
    handleOpenFeedback(`error`)
})

function handleOpenFeedback(source: FeedbackSource = `button`) {
  if (!entryState.value.opened) {
    entryState.value = { ...entryState.value, opened: true }
    writeEntryState(entryState.value)
  }
  uiStore.openFeedback({ source })
}
</script>

<template>
  <button type="button" class="more-trigger" aria-label="更多" aria-haspopup="dialog" @click="open = true">
    <MobiIcon :icon="MoreHorizontal" :size="20" />
    <span v-if="showFeedbackDot" class="feedback-entry__dot absolute right-1 top-1 size-1.5 rounded-full bg-mobi-primary" aria-hidden="true" />
  </button>

  <!-- 底部面板：文件 / 编辑 / 设置 / 帮助直接铺开，不用级联子菜单（平铺逻辑见 components/ui/menubar/flat-menu.ts） -->
  <BottomSheet v-model:open="open" title="更多" size="auto">
    <div class="more-sheet">
      <FileDropdown :as-sub="true" @copy-format="emit('copyFormat', $event)" />
      <EditDropdown :as-sub="true" />
      <SettingsDropdown :as-sub="true" />
      <HelpDropdown
        :as-sub="true"
        @open-about="aboutDialogVisible = true"
        @open-markdown-guide="markdownGuideDialogVisible = true"
        @open-feedback="handleOpenFeedback('menu')"
      />
    </div>
  </BottomSheet>

  <AboutDialog :visible="aboutDialogVisible" @close="aboutDialogVisible = false" />
  <MarkdownGuideDialog :visible="markdownGuideDialogVisible" @close="markdownGuideDialogVisible = false" />
  <FeedbackDialog v-if="feedbackDialogMounted" />
</template>

<style scoped>
.more-trigger {
  position: relative;
  display: inline-flex;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: transparent;
  color: var(--mobi-text);
}

.more-trigger:active {
  background: var(--mobi-fill-press);
}

.more-trigger:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: -2px;
}

.more-sheet {
  padding-bottom: max(12px, env(safe-area-inset-bottom));
}
</style>
