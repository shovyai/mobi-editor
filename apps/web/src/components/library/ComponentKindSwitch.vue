<script setup lang="ts">
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { isFeatureRetired } from '@/config/retired-features'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { useUIStore } from '@/stores/ui'

// 组件库里有两类：板块（版式片段）和图排版（几张图怎么摆）
const uiStore = useUIStore()
const { libraryPage } = storeToRefs(uiStore)
const { pageMode } = useLibraryPageMode()

// 图排版退场（config/retired-features.ts）后只剩板块一类，整个切换就不画了
const kinds = computed<ReadonlyArray<{ id: `block` | `image`, label: string }>>(() => [
  { id: `block`, label: `板块` },
  ...(isFeatureRetired(`imageLayout`) ? [] : [{ id: `image` as const, label: `图排版` }]),
])
</script>

<template>
  <div v-if="kinds.length > 1" v-sliding-thumb:kind-switch class="kind-switch" :class="{ 'kind-switch--page': pageMode }" role="group" aria-label="组件类型">
    <button
      v-for="kind in kinds"
      :key="kind.id"
      type="button"
      :class="{ 'is-on': libraryPage === kind.id }"
      :aria-pressed="libraryPage === kind.id"
      @click="uiStore.openLibraryPage(kind.id)"
    >
      {{ kind.label }}
    </button>
  </div>
</template>

<style scoped>
.kind-switch {
  display: inline-flex;
  align-self: flex-start;
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.kind-switch button {
  height: 28px;
  min-width: 56px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.kind-switch button.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.kind-switch button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}

/* 页面模式：放在标题行右端的分段控件，滑块的底色由 v-sliding-thumb 画 */
.kind-switch--page {
  align-self: center;
  padding: 3px;
  gap: 2px;
  border-radius: var(--mobi-radius-ctl);
  background: var(--mobi-field);
}

.kind-switch--page button {
  height: 28px;
  min-width: 0;
  padding: 0 14px;
  border-radius: 9px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.kind-switch--page button.is-on {
  background: transparent;
  color: var(--mobi-text);
  box-shadow: none;
}

.kind-switch--page :deep(.sliding-thumb--segment) {
  border-radius: 9px;
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
}
</style>
