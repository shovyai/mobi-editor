<script setup lang="ts">
import { useBrowserDraftExportReminder } from '@/composables/useBrowserDraftExportReminder'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { usePostStore } from '@/stores/post'
import { addPrefix } from '@/utils'
import { playSavePulse } from '@/utils/motion'
import { shouldPulseSave } from '@/utils/step-motion'
import { store } from '@/utils/storage'

const editorStore = useEditorStore()
const exportStore = useExportStore()
const { markExported } = useBrowserDraftExportReminder()
const postStore = usePostStore()
const dotRef = ref<HTMLElement | null>(null)
let lastPulseAt = 0

// 保存时圆点漾出一圈朱砂涟漪；连续打字只在间隔够久时才漾，免得一直闪
watch(() => postStore.currentPost?.updateDatetime, () => {
  const now = Date.now()
  if (!shouldPulseSave(now, lastPulseAt))
    return
  lastPulseAt = now
  playSavePulse(dotRef.value)
})

const lastExportedAt = store.reactive(addPrefix(`draft_export_exported_at`), 0)

const exportedLabel = computed(() => {
  if (!lastExportedAt.value)
    return `还没导出过`
  return `上次导出 ${new Date(lastExportedAt.value).toLocaleString(`zh-CN`)}`
})

function exportDraft() {
  exportStore.exportEditorContent2MD(editorStore.getContent())
  markExported()
}
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <button
        type="button"
        class="relative inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] text-mobi-t2 hover:bg-mobi-press"
        aria-label="已存本机"
      >
        <span ref="dotRef" class="save-dot" aria-hidden="true" />
        <span class="hidden xl:inline">已存本机</span>
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" class="w-72 border-mobi-line bg-mobi-surface p-3 shadow-mobi-overlay">
      <p class="text-sm text-mobi-text">
        稿子保存在这个浏览器里。清缓存会丢，建议导出一份 Markdown。
      </p>
      <p class="mt-2 text-sm text-mobi-t2">
        {{ exportedLabel }}
      </p>
      <Button type="button" variant="outline" size="sm" class="mt-3" @click="exportDraft">
        导出 Markdown
      </Button>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
/* 保存状态：绿色小圆点 + 柔和光晕（ok-soft 色块当光晕，不写死 rgba） */
.save-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--mobi-ok);
  box-shadow: 0 0 0 3px var(--mobi-ok-soft);
}
</style>
