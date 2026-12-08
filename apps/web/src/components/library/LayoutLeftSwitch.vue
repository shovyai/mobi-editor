<script setup lang="ts">
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { useUIStore } from '@/stores/ui'

// 排版页左栏：主题和组件（板块、图排版）共用一栏，顶上一个切换，随时能来回
const uiStore = useUIStore()
const { libraryPage } = storeToRefs(uiStore)
const lastComponentPage = ref<`block` | `image`>(`block`)

watch(libraryPage, (page) => {
  if (page === `block` || page === `image`)
    lastComponentPage.value = page
}, { immediate: true })

const onComponents = computed(() => libraryPage.value === `block` || libraryPage.value === `image`)
</script>

<template>
  <div v-sliding-thumb:left-switch class="left-switch" role="group" aria-label="左栏内容">
    <button type="button" :class="{ 'is-on': !onComponents }" :aria-pressed="!onComponents" @click="uiStore.openLibraryPage('theme')">
      主题
    </button>
    <button type="button" :class="{ 'is-on': onComponents }" :aria-pressed="onComponents" @click="uiStore.openLibraryPage(lastComponentPage)">
      组件
    </button>
  </div>
</template>

<style scoped>
.left-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.left-switch button {
  height: 32px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.left-switch button.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.left-switch button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 1px;
}
</style>
