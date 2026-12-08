<script setup lang="ts">
import type { BlockPreset } from '@/utils/blocks/types'
import { Star } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { PASTE_CAVEAT_BADGE } from '@/utils/blocks/floating-bar'
import { buildPresetThumbnailHtml } from '@/utils/blocks/preset-thumbnail'
import { LIBRARY_PAGE_GRID, libraryGridCardWidth } from '@/utils/library-grid'

const props = withDefaults(defineProps<{
  presets: BlockPreset[]
  selectedId?: string
  recentIds?: string[]
  favoriteIds?: string[]
  showFavorite?: boolean
  showEditContent?: boolean
}>(), {
  selectedId: ``,
  recentIds: () => [],
  favoriteIds: () => [],
  showFavorite: true,
  showEditContent: false,
})

const emit = defineEmits<{
  select: [preset: BlockPreset]
  favorite: [preset: BlockPreset]
  edit: [preset: BlockPreset]
}>()

const { pageMode } = useLibraryPageMode()
const gridRef = ref<HTMLElement | null>(null)
const { width: gridWidth } = useElementSize(gridRef)
const READER_WIDTH = 375
// 页面模式下是多列网格：预览按单卡宽度缩放（卡片内边距 10 + 预览区内边距 16，两侧共 52），窄栏里整列就是一张卡
const PAGE_CARD_INSET = 52
const PAGE_TINTS = [`sand`, `peri`, `butter`, `blush`, `mint`] as const
const thumbZoom = computed(() => {
  const inner = pageMode.value
    ? libraryGridCardWidth(gridWidth.value, LIBRARY_PAGE_GRID.min, LIBRARY_PAGE_GRID.gap) - PAGE_CARD_INSET
    : gridWidth.value - 36
  // 还没量到宽度时（gridWidth 为 0）先按 0.6 画，量到再放大
  return inner > 0 && gridWidth.value > 0 ? Math.min(1, Number((inner / READER_WIDTH).toFixed(3))) : 0.6
})

const thumbnails = computed(() => new Map(
  props.presets.map(preset => [preset.id, buildPresetThumbnailHtml(preset)] as const),
))

function isFavorite(id: string) {
  return props.favoriteIds.includes(id)
}
</script>

<template>
  <div ref="gridRef" class="heading-block-preset-grid" :class="{ 'heading-block-preset-grid--page': pageMode }">
    <article
      v-for="(preset, index) in props.presets"
      :key="preset.id"
      class="heading-block-preset"
      :class="{ 'heading-block-preset--active': preset.id === props.selectedId }"
      :data-library-block="preset.id"
      :data-active="preset.id === props.selectedId"
      :data-tint="pageMode ? PAGE_TINTS[index % PAGE_TINTS.length] : undefined"
    >
      <button
        type="button"
        class="heading-block-preset__main"
        :title="preset.description"
        @click="emit(`select`, preset)"
      >
        <div class="heading-block-preset__thumb">
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="heading-block-preset__canvas" :style="{ zoom: thumbZoom }" v-html="thumbnails.get(preset.id)" />
          <span
            v-if="preset.pasteCaveat"
            class="paste-caveat-badge"
            :title="preset.pasteCaveat"
          >{{ PASTE_CAVEAT_BADGE }}</span>
        </div>
        <div class="heading-block-preset__meta">
          <strong>{{ preset.name }}</strong>
          <em v-if="props.recentIds.includes(preset.id)" class="heading-block-preset__recent">最近</em>
          <span>{{ preset.cue }}</span>
        </div>
      </button>
      <button
        v-if="props.showFavorite"
        type="button"
        class="heading-block-preset__star"
        :data-on="isFavorite(preset.id)"
        :title="isFavorite(preset.id) ? `取消收藏` : `收藏`"
        @click.stop="emit(`favorite`, preset)"
      >
        <MobiIcon :icon="Star" :size="14" :fill="isFavorite(preset.id) ? `currentColor` : `none`" />
      </button>
      <button
        v-if="props.showEditContent"
        type="button"
        class="heading-block-preset__edit"
        @click.stop="emit(`edit`, preset)"
      >
        编辑内容
      </button>
    </article>
  </div>
</template>

<style scoped lang="less">
.heading-block-preset-grid {
  display: grid;
  gap: 0.65rem;
}

.heading-block-preset {
  position: relative;
  display: grid;
  gap: 0.4rem;
  padding: 0.4rem;
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  text-align: left;
  background: hsl(var(--background));
  transition: border-color var(--mobi-dur-fast) var(--mobi-ease-standard), box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.heading-block-preset:hover,
.heading-block-preset--active {
  border-color: hsl(var(--ring));
  box-shadow: 0 0 0 2px hsl(var(--accent) / 0.3);
}

.heading-block-preset__main {
  display: grid;
  gap: 0.4rem;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.heading-block-preset__thumb {
  position: relative;
  max-height: 11rem;
  padding: 0.5rem 0.6rem;
  border-radius: 10px;
  background: #ffffff;
  overflow: hidden;
}

.paste-caveat-badge {
  position: absolute;
  top: 0.35rem;
  right: 0.35rem;
  z-index: 2;
  padding: 0.08rem 0.32rem;
  border-radius: 999px;
  background: hsl(24 9% 13% / 0.82);
  color: hsl(40 22% 95%);
  font-size: var(--mobi-fs-xs);
  line-height: 1.4;
  letter-spacing: 0.01em;
}

.heading-block-preset__thumb::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1.6rem;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0), #ffffff);
  pointer-events: none;
}

.heading-block-preset__canvas {
  width: 375px;
}

.heading-block-preset__canvas :deep(.md-block) {
  margin: 0 !important;
}

.heading-block-preset__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0 0.15rem;
}

.heading-block-preset__recent {
  flex-shrink: 0;
  padding: 0.04rem 0.32rem;
  border-radius: 999px;
  background: hsl(var(--secondary));
  font-size: var(--mobi-fs-xs);
  font-style: normal;
  color: hsl(var(--muted-foreground));
}

.heading-block-preset__meta strong {
  overflow: visible;
  font-size: var(--mobi-fs-sm);
  white-space: normal;
}

.heading-block-preset__meta span {
  overflow: hidden;
  flex: 1;
  font-size: var(--mobi-fs-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: hsl(var(--muted-foreground));
}

.heading-block-preset__star {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: hsl(var(--background) / 0.88);
  color: hsl(var(--muted-foreground));
  box-shadow: 0 1px 3px hsl(var(--foreground) / 0.12);

  &[data-on='true'] {
    color: #c4a35a;
  }
}

.heading-block-preset__edit {
  justify-self: start;
  margin: 0 0.15rem 0.1rem;
  padding: 0.12rem 0.4rem;
  border: 0;
  border-radius: 999px;
  background: hsl(var(--secondary));
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

// 页面模式（桌面稿子页）：多列网格。卡片 = 淡底圆角框 + 色块托着的预览 + 名字行
.heading-block-preset-grid--page {
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.heading-block-preset-grid--page .heading-block-preset {
  gap: 10px;
  padding: 10px;
  border: 0;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
}

.heading-block-preset-grid--page .heading-block-preset:hover {
  border-color: transparent;
  box-shadow: 0 0 0 1px var(--mobi-line-strong);
}

.heading-block-preset-grid--page .heading-block-preset--active,
.heading-block-preset-grid--page .heading-block-preset--active:hover {
  box-shadow: 0 0 0 1.5px var(--mobi-primary);
}

.heading-block-preset-grid--page .heading-block-preset__main {
  gap: 10px;
}

.heading-block-preset-grid--page .heading-block-preset__thumb {
  display: grid;
  place-items: safe center;
  height: 128px;
  max-height: none;
  padding: 16px;
  border-radius: 12px;
  background: var(--mobi-tint-sand);
}

.heading-block-preset-grid--page .heading-block-preset__thumb::after {
  display: none;
}

.heading-block-preset-grid--page .heading-block-preset[data-tint='sand'] .heading-block-preset__thumb {
  background: var(--mobi-tint-sand);
}

.heading-block-preset-grid--page .heading-block-preset[data-tint='peri'] .heading-block-preset__thumb {
  background: var(--mobi-tint-peri);
}

.heading-block-preset-grid--page .heading-block-preset[data-tint='butter'] .heading-block-preset__thumb {
  background: var(--mobi-tint-butter);
}

.heading-block-preset-grid--page .heading-block-preset[data-tint='blush'] .heading-block-preset__thumb {
  background: var(--mobi-tint-blush);
}

.heading-block-preset-grid--page .heading-block-preset[data-tint='mint'] .heading-block-preset__thumb {
  background: var(--mobi-tint-mint);
}

// 预览本身是一张白色小卡，在色块里居中
.heading-block-preset-grid--page .heading-block-preset__canvas {
  overflow: hidden;
  border-radius: 8px;
  background: #ffffff;
}

.heading-block-preset-grid--page .heading-block-preset__meta {
  gap: 8px;
  padding: 0 4px 2px;
}

.heading-block-preset-grid--page .heading-block-preset__meta strong {
  flex-shrink: 0;
  font-size: var(--mobi-fs-md);
  font-weight: 600;
}

.heading-block-preset-grid--page .heading-block-preset__meta span {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
}

// 星标压在色块的右上角（卡片内边距 10 + 色块内缩 8）
.heading-block-preset-grid--page .heading-block-preset__star {
  top: 18px;
  right: 18px;
  color: var(--mobi-text-tertiary);
}

.heading-block-preset-grid--page .heading-block-preset__star[data-on='true'] {
  color: #c4a35a;
}

// 「编辑内容」落在名字行右端，悬停或键盘焦点进入卡片时才出现；左侧用卡片底色淡出，盖住说明文字的尾巴
.heading-block-preset-grid--page .heading-block-preset__edit {
  position: absolute;
  right: 14px;
  bottom: 12px;
  margin: 0;
  padding: 0 10px;
  height: 26px;
  background: var(--mobi-field);
  box-shadow: -12px 0 8px var(--mobi-surface-sunken);
  color: var(--mobi-text);
  opacity: 0;
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.heading-block-preset-grid--page .heading-block-preset:hover .heading-block-preset__edit,
.heading-block-preset-grid--page .heading-block-preset:focus-within .heading-block-preset__edit {
  opacity: 1;
}

.heading-block-preset-grid--page .heading-block-preset__edit:focus-visible,
.heading-block-preset-grid--page .heading-block-preset__main:focus-visible,
.heading-block-preset-grid--page .heading-block-preset__star:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .heading-block-preset-grid--page .heading-block-preset__edit {
    transition: none;
  }
}
</style>
