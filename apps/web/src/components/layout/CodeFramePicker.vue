<script setup lang="ts">
import type { CodeBlockFrame, CodeBlockTone } from '@mobi/shared/configs'
import { CODE_BLOCK_FRAME_OPTIONS, CODE_BLOCK_TONE_OPTIONS } from '@mobi/shared/configs'
import { useEditorStore } from '@/stores/editor'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { trackEvent } from '@/utils/telemetry'

// 代码块外框：Mac / GitHub，颜色可选白色、黑色、跟随主题。
// 「快速样式」和「全部样式」两处都用，所以自己负责刷新和埋点。
const props = withDefaults(defineProps<{
  /** 埋点里区分是从哪块面板调的 */
  surface?: string
}>(), { surface: `layout` })

const themeStore = useThemeStore()
const editorStore = useEditorStore()
const renderStore = useRenderStore()
const { codeBlockFrame, codeBlockTone } = storeToRefs(themeStore)

function refresh() {
  themeStore.updateCodeTheme()
  renderStore.render(renderStore.resolvePreviewContent(editorStore.getContent()))
}

function track(control: string, value: string) {
  trackEvent(`style_adjust`, { control, surface: props.surface, value })
}

function pickFrame(value: CodeBlockFrame) {
  themeStore.codeBlockFrame = value
  refresh()
  track(`code_block_frame`, value)
}

function pickTone(value: CodeBlockTone) {
  themeStore.codeBlockTone = value
  refresh()
  track(`code_block_tone`, value)
}
</script>

<template>
  <div class="space-y-3">
    <div>
      <h3 class="mb-2.5 text-sm text-mobi-t2">
        代码块外框
      </h3>
      <div class="seg grid grid-cols-3" role="group" aria-label="代码块外框">
        <button
          v-for="item in CODE_BLOCK_FRAME_OPTIONS"
          :key="item.value"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': codeBlockFrame === item.value }"
          :aria-pressed="codeBlockFrame === item.value"
          @click="pickFrame(item.value)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
    <div v-if="codeBlockFrame !== 'theme'">
      <h3 class="mb-2.5 text-sm text-mobi-t2">
        外框颜色
      </h3>
      <div class="seg grid grid-cols-3" role="group" aria-label="代码块外框颜色">
        <button
          v-for="item in CODE_BLOCK_TONE_OPTIONS"
          :key="item.value"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': codeBlockTone === item.value }"
          :aria-pressed="codeBlockTone === item.value"
          @click="pickTone(item.value)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.seg {
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.seg-btn {
  min-width: 48px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.seg-btn.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.seg-btn:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

@media (max-width: 767px) {
  .seg-btn {
    min-height: 44px;
  }
}
</style>
