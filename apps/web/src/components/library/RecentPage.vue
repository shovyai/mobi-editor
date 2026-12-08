<script setup lang="ts">
import type { RecentActivity } from '@/utils/library'
import { themeOptions } from '@mobi/shared/configs'
import { useThemeChange } from '@/composables/useThemeChange'
import { isFeatureRetired } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { getBlockPreset } from '@/utils/blocks/registry'
import { mediaLayoutPresets } from '@/utils/image-layouts'
import {
  collectRecentActivities,
  filterRetiredRecentActivities,
  readLibraryActivity,
  resolveRecentActivityTarget,
} from '@/utils/library'

const profileStore = useAccountProfileStore()
const themeStore = useThemeStore()
const uiStore = useUIStore()
const { themeChanged } = useThemeChange()
const { favoriteThemes, recentThemes } = storeToRefs(themeStore)

const { theme } = storeToRefs(themeStore)

// 退场的主题、板块、图排版不再列出来；正在用的那套主题留着
const emptyText = computed(() => isFeatureRetired(`imageLayout`)
  ? `换过的主题、用过的板块会排在这里`
  : `换过的主题、用过的板块、收藏的图排版会排在这里`,
)
const items = computed(() => filterRetiredRecentActivities(collectRecentActivities({
  activities: readLibraryActivity(),
  recentThemes: recentThemes.value,
  recentBlocks: profileStore.currentProfile?.recentBlockPresets,
  recentImages: profileStore.currentProfile?.recentImageLayouts,
  favoriteThemes: favoriteThemes.value,
  favoriteBlocks: profileStore.currentProfile?.favoriteBlockPresets,
  favoriteImages: profileStore.currentProfile?.favoriteImageLayouts,
}), { themeIds: [theme.value] }))

function labelFor(item: RecentActivity) {
  if (item.kind === `theme`)
    return themeOptions.find(option => option.value === item.id)?.label ?? item.id
  if (item.kind === `block`)
    return getBlockPreset(item.id)?.name ?? item.id
  return mediaLayoutPresets.find(preset => preset.id === item.id)?.name ?? item.id
}

function kindLabel(kind: RecentActivity[`kind`]) {
  if (kind === `theme`)
    return `主题`
  if (kind === `block`)
    return `板块`
  return `图`
}

function onOpen(item: RecentActivity) {
  const target = resolveRecentActivityTarget(item)
  if (!target)
    return
  if (target.action === `theme`) {
    themeChanged(target.id, `library`)
    return
  }
  uiStore.openLibraryPage(target.page, target.category, undefined, target.presetId)
}
</script>

<template>
  <section class="recent-page" data-library-column>
    <header class="recent-page__head">
      <h2>最近</h2>
      <span>{{ items.length }} 条</span>
    </header>
    <p v-if="items.length === 0" class="recent-page__empty">
      {{ emptyText }}
    </p>
    <button
      v-for="item in items"
      :key="`${item.kind}:${item.id}`"
      type="button"
      class="recent-page__row"
      :data-recent-kind="item.kind"
      :data-recent-id="item.id"
      @click="onOpen(item)"
    >
      <strong>{{ labelFor(item) }}</strong>
      <span>{{ kindLabel(item.kind) }} · {{ item.via === `favorite` ? `收藏` : `最近` }}</span>
    </button>
  </section>
</template>

<style scoped lang="less">
.recent-page {
  display: flex;
  height: 100%;
  min-width: 0;
  flex-direction: column;
  background: hsl(var(--background));
  border-right: 1px solid hsl(var(--border) / 0.8);
}

.recent-page__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px;
}

.recent-page__head h2 {
  margin: 0;
  font-size: var(--mobi-fs-md);
  font-weight: 650;
}

.recent-page__head span,
.recent-page__empty,
.recent-page__row span {
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-xs);
}

.recent-page__empty {
  margin: 24px 12px;
  text-align: center;
}

.recent-page__row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 10px 8px;
  padding: 10px;
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  background: hsl(var(--background));
  text-align: left;
}

.recent-page__row strong {
  font-size: var(--mobi-fs-sm);
}
</style>
