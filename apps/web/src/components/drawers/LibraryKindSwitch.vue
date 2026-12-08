<script setup lang="ts">
import { useUIStore } from '@/stores/ui'

const uiStore = useUIStore()
const { draftsDrawerOpen } = storeToRefs(uiStore)
</script>

<template>
  <div class="flex gap-1 rounded-lg bg-mobi-press p-1 md:hidden" role="tablist" aria-label="稿子或素材">
    <button
      type="button"
      class="h-11 flex-1 rounded-md text-sm"
      :class="draftsDrawerOpen ? 'bg-mobi-surface text-mobi-text' : 'text-mobi-t2'"
      :aria-selected="draftsDrawerOpen"
      @click="uiStore.showDraftsDrawer()"
    >
      稿子
    </button>
    <button
      type="button"
      class="h-11 flex-1 rounded-md text-sm"
      :class="draftsDrawerOpen ? 'text-mobi-t2' : 'bg-mobi-surface text-mobi-text'"
      :aria-selected="!draftsDrawerOpen"
      @click="uiStore.showAssetsDrawer()"
    >
      素材
    </button>
  </div>
</template>
