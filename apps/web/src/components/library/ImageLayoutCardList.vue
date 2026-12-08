<script setup lang="ts">
import type { MediaLayoutPreset } from '@/utils/image-layouts'
import { Star } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { getPresetPreviewBlueprint } from '@/utils/image-layout-preview'
import { mediaLayoutFamilyLabels, mediaLayoutTextModeLabels } from '@/utils/image-layouts'

const props = withDefaults(defineProps<{
  presets: MediaLayoutPreset[]
  selectedId?: string
  favoriteIds?: string[]
  showFavorite?: boolean
  layout?: `grid` | `stack`
}>(), {
  selectedId: ``,
  favoriteIds: () => [],
  showFavorite: false,
  layout: `grid`,
})

const emit = defineEmits<{
  select: [preset: MediaLayoutPreset]
  favorite: [preset: MediaLayoutPreset]
}>()

// 页面模式（桌面稿子页）整页铺开，一律用多列网格；stack 只给窄栏里的单列
const { pageMode } = useLibraryPageMode()
const layoutMode = computed(() => pageMode.value ? `grid` : props.layout)
const PAGE_TINTS = [`sand`, `peri`, `butter`, `blush`, `mint`] as const

function isFavorite(id: string) {
  return props.favoriteIds.includes(id)
}
</script>

<template>
  <div class="media-layout-preset-grid" :class="{ 'media-layout-preset-grid--page': pageMode }" :data-layout="layoutMode">
    <article
      v-for="(preset, position) in props.presets"
      :key="preset.id"
      class="media-layout-preset"
      :class="{ 'media-layout-preset--active': preset.id === props.selectedId }"
      :data-library-image="preset.id"
      :data-active="preset.id === props.selectedId"
      :data-tint="pageMode ? PAGE_TINTS[position % PAGE_TINTS.length] : undefined"
    >
      <button
        type="button"
        class="media-layout-preset__main"
        :title="`${preset.name} · ${preset.cue}\n${preset.description}\n${preset.slotCount} 张图 · ${mediaLayoutTextModeLabels[preset.textMode]} · ${mediaLayoutFamilyLabels[preset.family]}`"
        @click="emit(`select`, preset)"
      >
        <div class="media-layout-preset__preview">
          <span
            v-if="preset.pasteCaveat"
            class="paste-caveat-badge"
            :title="preset.pasteCaveat"
          >贴完会变</span>
          <template v-for="(cell, index) in getPresetPreviewBlueprint(preset.id).cells" :key="`${preset.id}-cell-${index}`">
            <span
              class="media-layout-preset__cell"
              :class="`media-layout-preset__cell--${cell.tone}`"
              :style="{ left: cell.left, top: cell.top, width: cell.width, height: cell.height }"
            />
          </template>
          <template v-for="(band, index) in getPresetPreviewBlueprint(preset.id).bands ?? []" :key="`${preset.id}-band-${index}`">
            <span
              class="media-layout-preset__band"
              :style="{ left: band.left, top: band.top, width: band.width, height: band.height }"
            />
          </template>
        </div>
        <div class="media-layout-preset__body">
          <div class="media-layout-preset__title">
            {{ preset.name }}
          </div>
          <div class="media-layout-preset__meta">
            {{ preset.slotCount }} 张图
          </div>
        </div>
      </button>
      <button
        v-if="props.showFavorite"
        type="button"
        class="media-layout-preset__star"
        :data-on="isFavorite(preset.id)"
        :title="isFavorite(preset.id) ? `取消收藏` : `收藏`"
        @click.stop="emit(`favorite`, preset)"
      >
        <MobiIcon :icon="Star" :size="14" :fill="isFavorite(preset.id) ? `currentColor` : `none`" />
      </button>
    </article>
  </div>
</template>

<style scoped lang="less">
.media-layout-preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.25rem, 1fr));
  gap: 0.5rem;
  margin-top: 0.4rem;
}

.media-layout-preset-grid[data-layout='stack'] {
  grid-template-columns: minmax(0, 1fr);
}

.media-layout-preset {
  position: relative;
  display: grid;
  gap: 0.5rem;
  padding: 0.5rem;
  border: 1px solid hsl(var(--border));
  border-radius: 14px;
  text-align: left;
  background: linear-gradient(180deg, hsl(var(--background)), hsl(var(--background) / 0.92));
}

.media-layout-preset--active {
  border-color: hsl(var(--ring));
  box-shadow: 0 0 0 3px hsl(var(--accent) / 0.26);
  background: hsl(var(--accent) / 0.28);
}

.media-layout-preset__main {
  display: grid;
  gap: 0.5rem;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.paste-caveat-badge {
  position: absolute;
  top: 0.28rem;
  right: 0.28rem;
  z-index: 2;
  padding: 0.06rem 0.32rem;
  border-radius: 999px;
  background: hsl(24 9% 13% / 0.82);
  color: hsl(40 22% 95%);
  font-size: var(--mobi-fs-xs);
  line-height: 1.4;
}

.media-layout-preset__preview {
  position: relative;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  border: 1px solid hsl(var(--border) / 0.72);
  border-radius: 10px;
  background:
    linear-gradient(180deg, #ffffff, hsl(var(--muted) / 0.55)),
    radial-gradient(circle at top left, hsl(var(--accent) / 0.34), transparent 44%);
}

.media-layout-preset__cell,
.media-layout-preset__band {
  position: absolute;
  border-radius: 12px;
}

.media-layout-preset__cell {
  border: 1px solid hsl(var(--border) / 0.5);
}

.media-layout-preset__cell--strong {
  background: linear-gradient(135deg, hsl(var(--primary) / 0.28), hsl(var(--primary) / 0.14));
}

.media-layout-preset__cell--soft {
  background: linear-gradient(135deg, hsl(var(--accent) / 0.42), hsl(var(--accent) / 0.18));
}

.media-layout-preset__cell--muted {
  background: linear-gradient(135deg, hsl(var(--muted) / 0.92), hsl(var(--muted) / 0.62));
}

.media-layout-preset__band {
  background: hsl(var(--background) / 0.84);
  border: 1px solid hsl(var(--border) / 0.52);
}

.media-layout-preset__body {
  display: grid;
  gap: 0.1rem;
  padding: 0 0.1rem;
}

.media-layout-preset__title {
  overflow: hidden;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.media-layout-preset__meta {
  font-size: var(--mobi-fs-xs);
  color: hsl(var(--muted-foreground));
}

.media-layout-preset__star {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: hsl(var(--background) / 0.88);
  color: hsl(var(--muted-foreground));

  &[data-on='true'] {
    color: #c4a35a;
  }
}

// 页面模式（桌面稿子页）：和板块卡同一套外观，预览底色按序号在五色里轮流
.media-layout-preset-grid--page {
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  margin-top: 0;
}

.media-layout-preset-grid--page .media-layout-preset {
  gap: 10px;
  padding: 10px;
  border: 0;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
  transition: box-shadow var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.media-layout-preset-grid--page .media-layout-preset:hover {
  box-shadow: 0 0 0 1px var(--mobi-line-strong);
}

.media-layout-preset-grid--page .media-layout-preset--active,
.media-layout-preset-grid--page .media-layout-preset--active:hover {
  background: var(--mobi-surface-sunken);
  box-shadow: 0 0 0 1.5px var(--mobi-primary);
}

.media-layout-preset-grid--page .media-layout-preset__main {
  gap: 10px;
}

.media-layout-preset-grid--page .media-layout-preset__preview {
  border: 0;
  border-radius: 12px;
  background: var(--mobi-tint-sand);
}

.media-layout-preset-grid--page .media-layout-preset[data-tint='sand'] .media-layout-preset__preview {
  background: var(--mobi-tint-sand);
}

.media-layout-preset-grid--page .media-layout-preset[data-tint='peri'] .media-layout-preset__preview {
  background: var(--mobi-tint-peri);
}

.media-layout-preset-grid--page .media-layout-preset[data-tint='butter'] .media-layout-preset__preview {
  background: var(--mobi-tint-butter);
}

.media-layout-preset-grid--page .media-layout-preset[data-tint='blush'] .media-layout-preset__preview {
  background: var(--mobi-tint-blush);
}

.media-layout-preset-grid--page .media-layout-preset[data-tint='mint'] .media-layout-preset__preview {
  background: var(--mobi-tint-mint);
}

.media-layout-preset-grid--page .media-layout-preset__body {
  gap: 2px;
  padding: 0 4px 2px;
}

.media-layout-preset-grid--page .media-layout-preset__title {
  font-size: var(--mobi-fs-md);
}

.media-layout-preset-grid--page .media-layout-preset__meta {
  color: var(--mobi-text-tertiary);
}

// 星标仍在预览的左上角（右上角是「贴完会变」的角标），位置随卡片内边距 10 + 预览内缩 8
.media-layout-preset-grid--page .media-layout-preset__star {
  top: 18px;
  left: 18px;
  color: var(--mobi-text-tertiary);
}

.media-layout-preset-grid--page .media-layout-preset__star[data-on='true'] {
  color: #c4a35a;
}

.media-layout-preset-grid--page .media-layout-preset__main:focus-visible,
.media-layout-preset-grid--page .media-layout-preset__star:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}
</style>
