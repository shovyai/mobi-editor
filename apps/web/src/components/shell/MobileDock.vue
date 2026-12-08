<script setup lang="ts">
import type { MarkdownToolbarCommand } from '@/utils/markdown-toolbar'
import {
  Bold,
  Heading1,
  ImagePlus,
  List,
  Plus,
  Quote,
  Undo2,
} from 'lucide-vue-next'
import { MobiIcon, RewriteIcon } from '@/components/ui/icon'
import { openAiRewrite, openAiSettings } from '@/composables/useAiGate'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useImageQuickInsert } from '@/composables/useImageQuickInsert'
import { isFeatureRetired } from '@/config/retired-features'
import { useEditorStore } from '@/stores/editor'
import { useUIStore } from '@/stores/ui'
import { applyMarkdownCommand } from '@/utils/markdown-toolbar'

const uiStore = useUIStore()
const editorStore = useEditorStore()
const { isMobile, mobileKeyboardInset, isMobileKeyboardOpen, step, draftsDrawerOpen, assetsDrawerOpen } = storeToRefs(uiStore)
const { open: openQuickInsert } = useImageQuickInsert()
// AI 改写审阅期间底栏收起，让位给底部审阅卡
const { active: aiActive } = useAiRewrite()
const moreOpen = ref(false)
// AI 改写入口退场（config/retired-features.ts），恢复时把那里的开关改回 false
const showAiEntry = computed(() => !isFeatureRetired(`aiRewrite`))

// 写页的底栏；排版页的底栏是 layout/MobileThemeStrip.vue
const visible = computed(() => {
  if (!isMobile.value)
    return false
  if (step.value !== `write`)
    return false
  if (aiActive.value)
    return false
  if (draftsDrawerOpen.value || assetsDrawerOpen.value)
    return false
  return true
})

// 写页：胶囊和「＋」面板贴着键盘（键盘没弹出时是 0，样式里按是否弹出取不同的离底距离）
const writeStyle = computed(() => ({
  '--mobi-keyboard-inset': `${mobileKeyboardInset.value}px`,
}))

const nextLabel = `下一步 · 排版`

const extraCommands: Array<{ command: MarkdownToolbarCommand, label: string }> = [
  { command: `link`, label: `链接` },
  { command: `italic`, label: `斜体` },
  { command: `strike`, label: `删除线` },
  { command: `code`, label: `行内代码` },
  { command: `heading-2`, label: `二级标题` },
  { command: `heading-3`, label: `三级标题` },
  { command: `ordered-list`, label: `有序列表` },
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
  moreOpen.value = false
}

function goNext() {
  step.value = `layout`
}
</script>

<template>
  <!-- 写页：卡片里的深色胶囊工具栏 + 悬浮的朱砂「下一步」，键盘弹出时只留胶囊贴着键盘 -->
  <template v-if="visible">
    <div v-if="moreOpen" class="mobile-dock__more" :class="{ 'is-keyboard': isMobileKeyboardOpen }" :style="writeStyle">
      <button
        v-for="item in extraCommands"
        :key="item.command"
        type="button"
        class="mobile-dock__more-item"
        @mousedown.prevent
        @click="runCommand(item.command)"
      >
        {{ item.label }}
      </button>
      <button type="button" class="mobile-dock__more-item" @mousedown.prevent @click="moreOpen = false; uiStore.toggleShowInsertFormDialog(true)">
        表格
      </button>
      <button type="button" class="mobile-dock__more-item" @mousedown.prevent @click="moreOpen = false; uiStore.toggleShowInsertMpCardDialog(true)">
        名片
      </button>
      <template v-if="showAiEntry">
        <button
          type="button"
          class="mobile-dock__more-item"
          data-ai-entry-mobile
          @mousedown.prevent
          @click="moreOpen = false; openAiRewrite()"
        >
          AI 改写
        </button>
        <button type="button" class="mobile-dock__more-item" @mousedown.prevent @click="moreOpen = false; openAiSettings()">
          AI 设置
        </button>
      </template>
    </div>
    <div class="mobile-dock__capsule" :class="{ 'is-keyboard': isMobileKeyboardOpen }" :style="writeStyle" role="toolbar" aria-label="格式">
      <button type="button" class="mobile-dock__hit" aria-label="加粗" @mousedown.prevent @click="runCommand('bold')">
        <MobiIcon :icon="Bold" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="标题" @mousedown.prevent @click="runCommand('heading-1')">
        <MobiIcon :icon="Heading1" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="引用" @mousedown.prevent @click="runCommand('quote')">
        <MobiIcon :icon="Quote" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="列表" @mousedown.prevent @click="runCommand('unordered-list')">
        <MobiIcon :icon="List" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="图片" @mousedown.prevent @click="openQuickInsert('single')">
        <MobiIcon :icon="ImagePlus" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="更多格式" :aria-expanded="moreOpen" @mousedown.prevent @click="moreOpen = !moreOpen">
        <MobiIcon :icon="Plus" :size="20" />
      </button>
      <button v-if="showAiEntry" type="button" class="mobile-dock__hit mobile-dock__hit--ai" aria-label="AI 改写" @mousedown.prevent @click="openAiRewrite()">
        <MobiIcon :icon="RewriteIcon" :size="20" />
      </button>
      <button type="button" class="mobile-dock__hit" aria-label="撤销" @mousedown.prevent @click="editorStore.undoEdit()">
        <MobiIcon :icon="Undo2" :size="20" />
      </button>
    </div>
    <Button v-if="!isMobileKeyboardOpen" type="button" size="lg" class="mobile-dock__cta" @click="goNext">
      {{ nextLabel }}
    </Button>
  </template>
</template>

<style scoped>
/* 写页：深色胶囊，在卡片底部往上 14px，水平居中；按钮 40 宽，放不下时横向滑 */
.mobile-dock__capsule {
  position: fixed;
  z-index: 31;
  bottom: calc(var(--mobi-mobile-cta-zone) + 14px + env(safe-area-inset-bottom));
  left: 50%;
  display: flex;
  max-width: calc(100% - 36px);
  align-items: center;
  gap: 2px;
  padding: 4px;
  overflow-x: auto;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-capsule);
  box-shadow: var(--mobi-elev-soft);
  color: var(--mobi-capsule-text);
  scrollbar-width: none;
  transform: translateX(-50%);
}

.mobile-dock__capsule::-webkit-scrollbar {
  display: none;
}

/* 键盘弹出：主按钮收起，胶囊贴着键盘上沿 */
.mobile-dock__capsule.is-keyboard {
  bottom: calc(var(--mobi-keyboard-inset) + 24px);
}

.mobile-dock__hit {
  display: inline-flex;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: transparent;
  color: inherit;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.mobile-dock__hit:active {
  background: rgb(255 255 255 / 14%);
}

.mobile-dock__hit--ai {
  background: var(--mobi-primary-fill);
  color: var(--mobi-text-on-primary);
}

.mobile-dock__hit--ai:active {
  background: var(--mobi-primary-press);
}

.mobile-dock__cta {
  position: fixed;
  z-index: 31;
  right: 14px;
  bottom: calc(26px + env(safe-area-inset-bottom));
  left: 14px;
  width: auto;
  border-radius: var(--mobi-radius-full);
  box-shadow: var(--mobi-elev-fab);
}

/* 「＋」面板：浮在胶囊上面的一张小卡片 */
.mobile-dock__more {
  position: fixed;
  z-index: 31;
  right: 14px;
  bottom: calc(var(--mobi-mobile-cta-zone) + 14px + 48px + 8px + env(safe-area-inset-bottom));
  left: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
}

.mobile-dock__more.is-keyboard {
  bottom: calc(var(--mobi-keyboard-inset) + 24px + 48px + 8px);
}

.mobile-dock__more-item {
  height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-field);
  color: var(--mobi-text);
  font-size: var(--mobi-fs-sm);
}
</style>
