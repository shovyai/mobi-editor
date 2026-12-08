<script setup lang="ts">
import type { Component } from 'vue'
import type { LibraryPage } from '@/utils/library'
import { ChevronRight } from 'lucide-vue-next'
import LibraryKindSwitch from '@/components/drawers/LibraryKindSwitch.vue'
import SideDrawer from '@/components/drawers/SideDrawer.vue'
import { AssetsIcon, ComponentIcon, MobiIcon, ThemeIcon } from '@/components/ui/icon'
import { isFeatureRetired } from '@/config/retired-features'
import { thumbUrl } from '@/services/api/feature'
import { useAssetsStore } from '@/stores/assets'
import { useThemeDesignerStore } from '@/stores/themeDesigner'
import { useUIStore } from '@/stores/ui'
import { countBlocksByCategory, countImageLayoutsByFamily } from '@/utils/library'

const uiStore = useUIStore()
const assetsStore = useAssetsStore()
const designerStore = useThemeDesignerStore()
const { assetsDrawerOpen } = storeToRefs(uiStore)
const { items } = storeToRefs(assetsStore)
const { customThemes } = storeToRefs(designerStore)

const blockCount = computed(() => countBlocksByCategory().reduce((sum, item) => sum + item.count, 0))
const layoutCount = computed(() => isFeatureRetired(`imageLayout`) ? 0 : countImageLayoutsByFamily().reduce((sum, item) => sum + item.count, 0))
const imageCount = computed(() => items.value.length)
const themeCount = computed(() => customThemes.value.length)
const imageThumbs = computed(() => items.value.slice(0, 4).map(item => ({ id: item.id, src: thumbUrl(item.url) })))

const rows = computed<Array<{ id: LibraryPage, label: string, hint: string, icon: Component }>>(() => [
  { id: `myimages`, label: `我的图片`, hint: `上传过的图，写稿时一点就能插入`, icon: AssetsIcon },
  { id: `block`, label: `组件库`, hint: isFeatureRetired(`imageLayout`) ? `现成的版式片段：名片、分隔、提示框` : `现成的版式片段和图排版：名片、分隔、提示框、几张图怎么摆`, icon: ComponentIcon },
  { id: `theme`, label: `我的主题`, hint: `从排版里存下来的样式`, icon: ThemeIcon },
])

function countFor(id: LibraryPage) {
  if (id === `myimages`)
    return `${imageCount.value} 张`
  if (id === `block`)
    return `${blockCount.value + layoutCount.value} 个`
  return `${themeCount.value} 套`
}

function openPage(id: LibraryPage) {
  if (id === `myimages`)
    uiStore.openAssetsPage(`images`)
  else if (id === `block`)
    void uiStore.openBlockLibrary()
  else if (id === `theme`)
    void uiStore.openLayoutLibrary(`theme`)
  assetsDrawerOpen.value = false
}

watch(assetsDrawerOpen, (open) => {
  if (open)
    void assetsStore.refresh().catch(() => undefined)
})
</script>

<template>
  <SideDrawer
    v-model:open="assetsDrawerOpen"
    title="素材"
    description="你存下来、反复会用的东西"
  >
    <LibraryKindSwitch class="mx-5 mb-3" />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <button
        v-for="row in rows"
        :key="row.id"
        type="button"
        class="flex min-h-11 w-full items-center gap-3 border-b border-mobi-line px-5 py-4 text-left hover:bg-mobi-press"
        @click="openPage(row.id)"
      >
        <MobiIcon :icon="row.icon" :size="20" class="shrink-0 text-mobi-text" />
        <span class="min-w-0 flex-1">
          <span class="block text-sm text-mobi-text">
            {{ row.label }}
            <span class="text-mobi-t2">{{ countFor(row.id) }}</span>
          </span>
          <span class="mt-0.5 block text-sm text-mobi-t2">{{ row.hint }}</span>
          <span v-if="row.id === 'myimages' && imageThumbs.length" class="mt-2 flex gap-1">
            <img
              v-for="thumb in imageThumbs"
              :key="thumb.id"
              :src="thumb.src"
              alt=""
              class="size-8 rounded-md bg-mobi-surface-sunken object-cover"
              loading="lazy"
              referrerpolicy="no-referrer"
            >
          </span>
        </span>
        <MobiIcon :icon="ChevronRight" class="text-mobi-t3" />
      </button>
    </div>
    <p class="border-t border-mobi-line px-5 py-3 text-sm text-mobi-t2">
      图片存在这台浏览器里
    </p>
  </SideDrawer>
</template>
