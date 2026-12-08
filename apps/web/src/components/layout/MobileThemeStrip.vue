<script setup lang="ts">
import ThemeSampleFrame from '@/components/theme/ThemeSampleFrame.vue'
import { useThemeChange } from '@/composables/useThemeChange'
import { useThemeUndo } from '@/composables/useThemeUndo'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { filterThemeLibrary, readLibraryActivity, rememberLibraryActivity, writeLibraryActivity } from '@/utils/library'
import { prefersReducedMotion } from '@/utils/motion'
import { themeTint } from '@/utils/theme-card'
import { buildThemeLibrarySamples, namespaceThemeSample } from '@/utils/theme-sample'

/*
 * 手机排版页的贴底主题条（设计说明「手机端」、交互对照板 1A）：预览始终完整露出，
 * 主题卡左右滑，点一下就换，「全部 N ›」展开成半高面板；下面一行是样式、组件和「下一步 · 发布」。
 * 换主题后的「已换成…撤销」就在标题行里，不压预览。
 */
const emit = defineEmits<{
  openAll: []
  openStyle: []
  openComponents: []
}>()

const uiStore = useUIStore()
const themeStore = useThemeStore()
const { step, mobileKeyboardInset } = storeToRefs(uiStore)
const { theme, favoriteThemes, recentThemes } = storeToRefs(themeStore)
const { commitTheme } = useThemeChange()
const { state: themeUndo, show: showThemeUndo, undo: undoTheme } = useThemeUndo()

// 退场的主题不进主题条，正在用的那套还留着
const keepIds = computed(() => [theme.value])
const samples = computed(() => buildThemeLibrarySamples([], keepIds.value))
const sampleMap = computed(() => new Map(samples.value.flatMap(group => group.themes.map(item => [item.id, item]))))
// 和主题库「全部」是同一份
const items = computed(() => filterThemeLibrary({
  category: `all`,
  sub: `all`,
  query: ``,
  recent: recentThemes.value,
  favorites: favoriteThemes.value,
  keepIds: keepIds.value,
}).flatMap((option) => {
  const sample = sampleMap.value.get(option.value)
  if (!sample)
    return []
  // 「全部」面板同时挂载时也用这份样张，scopeId 加前缀避免重复 DOM id
  const strip = namespaceThemeSample(sample, `strip`)
  return [{ id: option.value, label: strip.label, sample: strip, tint: themeTint(option.value) }]
}))
const total = computed(() => items.value.length)

const chipsRef = ref<HTMLElement | null>(null)

function pick(id: string, label: string) {
  const from = theme.value
  commitTheme(id as never, `library`)
  writeLibraryActivity(rememberLibraryActivity(readLibraryActivity(), { kind: `theme`, id, via: `recent` }))
  if (from !== id)
    showThemeUndo(from, label)
}

function scrollCurrentIntoView() {
  const current = chipsRef.value?.querySelector<HTMLElement>(`[data-strip-theme="${theme.value}"]`)
  current?.scrollIntoView({ inline: `center`, block: `nearest`, behavior: prefersReducedMotion() ? `auto` : `smooth` })
}

onMounted(() => nextTick(scrollCurrentIntoView))
watch(theme, () => nextTick(scrollCurrentIntoView))
</script>

<template>
  <div class="mobile-strip" :style="{ bottom: `${mobileKeyboardInset}px` }">
    <div class="mobile-strip__grab" aria-hidden="true" />
    <div class="mobile-strip__head">
      <b>主题</b>
      <span v-if="themeUndo" class="mobile-strip__undo" role="status">
        已换成「{{ themeUndo.label }}」
        <button type="button" @click="undoTheme()">撤销</button>
      </span>
      <button v-else type="button" class="mobile-strip__all" @click="emit('openAll')">
        全部 {{ total }} ›
      </button>
    </div>
    <div ref="chipsRef" class="mobile-strip__chips" role="group" aria-label="主题">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="mobile-strip__chip"
        :data-strip-theme="item.id"
        :aria-pressed="theme === item.id"
        @click="pick(item.id, item.label)"
      >
        <span class="mobile-strip__tile" :data-tint="item.tint">
          <ThemeSampleFrame :scope-id="item.sample.scopeId" :markup="item.sample.markup" size="library" />
        </span>
        <span class="mobile-strip__name">{{ item.label }}</span>
      </button>
    </div>
    <div class="mobile-strip__bottom">
      <button type="button" class="mobile-strip__tool" @click="emit('openStyle')">
        样式
      </button>
      <button type="button" class="mobile-strip__tool" @click="emit('openComponents')">
        组件
      </button>
      <Button type="button" size="lg" class="mobile-strip__next" @click="step = 'publish'">
        下一步 · 发布
      </Button>
    </div>
  </div>
</template>

<style scoped>
.mobile-strip {
  position: fixed;
  z-index: 30;
  right: 0;
  left: 0;
  display: grid;
  gap: 10px;
  padding: 10px 0 calc(12px + env(safe-area-inset-bottom));
  border-radius: var(--mobi-radius-panel) var(--mobi-radius-panel) 0 0;
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-3);
}

.mobile-strip__grab {
  width: 36px;
  height: 4px;
  margin: 0 auto 2px;
  border-radius: 2px;
  background: var(--mobi-line-strong);
}

.mobile-strip__head {
  display: flex;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.mobile-strip__head b {
  color: var(--mobi-text);
}

.mobile-strip__all {
  min-height: 36px;
  margin-right: -8px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.mobile-strip__undo {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  padding: 0 4px 0 12px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
  font-size: var(--mobi-fs-xs);
  white-space: nowrap;
}

.mobile-strip__undo button {
  min-height: 32px;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font-weight: 600;
}

.mobile-strip__chips {
  display: flex;
  gap: 10px;
  padding: 0 18px 4px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-padding: 0 18px;
  scrollbar-width: none;
}

.mobile-strip__chips::-webkit-scrollbar {
  display: none;
}

.mobile-strip__chip {
  display: grid;
  flex: none;
  gap: 6px;
  justify-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
  scroll-snap-align: start;
}

.mobile-strip__chip[aria-pressed='true'] {
  color: var(--mobi-text);
  font-weight: 600;
}

/* 色块托一张真实缩小的文章；选中朱砂描边 */
.mobile-strip__tile {
  position: relative;
  display: block;
  width: 82px;
  height: 100px;
  padding: 8px 8px 0;
  overflow: hidden;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-tint-sand);
  transition: box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.mobile-strip__tile :deep(.theme-sample-frame) {
  --theme-sample-scale: 0.2;
  height: 100%;
  border-radius: 6px 6px 0 0;
}

.mobile-strip__chip[aria-pressed='true'] .mobile-strip__tile {
  box-shadow: 0 0 0 2px var(--mobi-primary);
}

.mobile-strip__tile[data-tint='mint'] {
  background: var(--mobi-tint-mint);
}

.mobile-strip__tile[data-tint='butter'] {
  background: var(--mobi-tint-butter);
}

.mobile-strip__tile[data-tint='peri'] {
  background: var(--mobi-tint-peri);
}

.mobile-strip__tile[data-tint='blush'] {
  background: var(--mobi-tint-blush);
}

.mobile-strip__name {
  max-width: 82px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mobile-strip__bottom {
  display: flex;
  gap: 8px;
  padding: 0 14px;
}

.mobile-strip__tool {
  width: 54px;
  height: 48px;
  flex: none;
  border: 0;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-field);
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
}

.mobile-strip__tool:active {
  background: var(--mobi-fill-selected);
}

.mobile-strip__next {
  min-width: 0;
  flex: 1;
  border-radius: var(--mobi-radius-full);
  box-shadow: var(--mobi-elev-fab);
}

.mobile-strip__chip:focus-visible,
.mobile-strip__tool:focus-visible,
.mobile-strip__all:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .mobile-strip__tile {
    transition-duration: 1ms;
  }
}
</style>
