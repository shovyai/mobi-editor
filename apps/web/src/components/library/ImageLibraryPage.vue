<script setup lang="ts">
import type { MediaLayoutPreset } from '@/utils/image-layouts'
import type { LibrarySubFilter } from '@/utils/library'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { isFeatureRetired, librarySearchPlaceholder } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'
import {
  mediaLayoutPresets,
  parseMediaLayoutBlocks,
  replaceMediaLayoutPreset,
} from '@/utils/image-layouts'
import {
  bucketSearchLength,
  countImageLayoutsByFamily,
  filterImageLibrary,
  readLibraryActivity,
  rememberLibraryActivity,
  writeLibraryActivity,
} from '@/utils/library'
import { trackEvent } from '@/utils/telemetry'
import ComponentKindSwitch from './ComponentKindSwitch.vue'
import ImageLayoutCardList from './ImageLayoutCardList.vue'
import LayoutLeftSwitch from './LayoutLeftSwitch.vue'
import LibraryColumn from './LibraryColumn.vue'

const uiStore = useUIStore()
const { step } = storeToRefs(uiStore)
const { pageMode } = useLibraryPageMode()
const profileStore = useAccountProfileStore()
const trialStore = useBlockTrialStore()
const editorStore = useEditorStore()
const postStore = usePostStore()
const renderStore = useRenderStore()
const { mediaTarget } = storeToRefs(trialStore)
const { blockLibraryCategoryRequest } = storeToRefs(uiStore)

const searchQuery = ref(``)
// 搜索框退场（config/retired-features.ts）后输入框不画，残留的词也不参与过滤
const effectiveQuery = computed(() => isFeatureRetired(`librarySearch`) ? `` : searchQuery.value)
const family = ref(`all`)
const sub = ref<LibrarySubFilter>(`recommended`)
const listRef = ref<HTMLElement | null>(null)
const requestedPresetId = ref(``)

const recentIds = computed(() => profileStore.currentProfile?.recentImageLayouts ?? [])
const favoriteIds = computed(() => profileStore.currentProfile?.favoriteImageLayouts ?? [])
const families = computed(() => [
  { id: `all`, label: `全部`, count: countImageLayoutsByFamily().reduce((sum, item) => sum + item.count, 0) },
  ...countImageLayoutsByFamily(),
])
const subFilters = computed(() => [
  { id: `recommended`, label: `推荐` },
  { id: `recent`, label: `最近`, count: recentIds.value.length || undefined },
  { id: `favorite`, label: `收藏`, count: favoriteIds.value.length },
  { id: `all`, label: `全部` },
])
const visiblePresets = computed(() => filterImageLibrary({
  family: family.value,
  sub: sub.value === `recommended` ? `all` : sub.value,
  query: effectiveQuery.value,
  recent: recentIds.value,
  favorites: favoriteIds.value,
}))
const groupedPresets = computed(() => {
  if (family.value !== `all` || effectiveQuery.value.trim() || sub.value === `recent` || sub.value === `favorite`) {
    return [{ id: family.value, label: ``, presets: visiblePresets.value }]
  }
  return countImageLayoutsByFamily()
    .map(group => ({
      id: group.id,
      label: group.label,
      presets: visiblePresets.value.filter(item => item.family === group.id),
    }))
    .filter(group => group.presets.length > 0)
})
const selectedId = computed(() => {
  if (requestedPresetId.value)
    return requestedPresetId.value
  const index = mediaTarget.value?.index
  if (typeof index !== `number`)
    return ``
  return parseMediaLayoutBlocks(editorStore.getContent())[index]?.presetId ?? ``
})
const totalCount = computed(() => families.value.find(item => item.id === `all`)?.count ?? 0)

watch(family, (value) => {
  trackEvent(`library_filter`, { kind: `category`, value, page: `image` })
})

watch(sub, (value) => {
  trackEvent(`library_filter`, { kind: `sub`, value, page: `image` })
})

watch(searchQuery, (value) => {
  const trimmed = value.trim()
  if (trimmed.length < 1)
    return
  const hits = filterImageLibrary({
    family: family.value,
    sub: sub.value === `recommended` ? `all` : sub.value,
    query: trimmed,
    recent: recentIds.value,
    favorites: favoriteIds.value,
  })
  trackEvent(`library_search`, {
    length: bucketSearchLength(trimmed.length),
    hits: hits.length > 0 ? `some` : `none`,
  })
})

watch(blockLibraryCategoryRequest, (request) => {
  if (request?.category !== `image`)
    return
  requestedPresetId.value = request.presetId ?? ``
  const preset = mediaLayoutPresets.find(option => option.id === request.presetId)
  if (preset) {
    family.value = preset.family
    searchQuery.value = ``
    sub.value = `all`
  }
  nextTick(scrollCurrentIntoView)
}, { immediate: true })

function scrollCurrentIntoView() {
  const currentId = selectedId.value
  if (!currentId)
    return
  listRef.value?.querySelector<HTMLElement>(`[data-library-image="${currentId}"]`)
    ?.scrollIntoView({ block: `nearest` })
}

function recordActivity(id: string, via: `recent` | `favorite`) {
  writeLibraryActivity(rememberLibraryActivity(readLibraryActivity(), {
    kind: `image`,
    id,
    via,
  }))
}

function onSelect(preset: MediaLayoutPreset) {
  requestedPresetId.value = ``
  const index = mediaTarget.value?.index
  if (typeof index !== `number`) {
    toast.message(`先点预览里的图，再换排版`)
    return
  }

  const content = editorStore.getContent()
  const nextContent = replaceMediaLayoutPreset(content, index, preset.id)
  if (!nextContent) {
    toast.error(`当前图不够换这个排版`)
    return
  }

  editorStore.importContent(nextContent)
  if (postStore.currentPost)
    postStore.updatePostContent(postStore.currentPost.id, nextContent)
  renderStore.render(nextContent)
  profileStore.rememberImageLayout(preset.id)
  recordActivity(preset.id, `recent`)
  trackEvent(`image_layout_apply`, { preset: preset.id, source: `library` })
}

function onFavorite(preset: MediaLayoutPreset) {
  const before = favoriteIds.value.includes(preset.id)
  profileStore.toggleImageLayoutFavorite(preset.id)
  trackEvent(`library_favorite`, { type: `image`, on: !before })
  if (!before)
    recordActivity(preset.id, `favorite`)
}
</script>

<template>
  <LibraryColumn
    v-model:search="searchQuery"
    v-model:category="family"
    v-model:sub="sub"
    title="组件库"
    :meta="`${totalCount} 种图排版`"
    :search-placeholder="librarySearchPlaceholder('搜排版名称')"
    :categories="families"
    :sub-filters="subFilters"
    :flat-tabs="step === 'layout'"
  >
    <template v-if="step === 'layout'" #top>
      <LayoutLeftSwitch />
    </template>
    <!-- 页面模式：切换放在标题行右端；其余场景仍在标题下面 -->
    <template v-if="!pageMode" #head>
      <ComponentKindSwitch />
    </template>
    <template v-if="pageMode" #actions>
      <ComponentKindSwitch />
    </template>
    <div ref="listRef">
      <p v-if="visiblePresets.length === 0" class="image-library__empty">
        没有匹配的图排版
      </p>
      <section v-for="group in groupedPresets" :key="group.id" class="image-library__group">
        <h3 v-if="group.label">
          {{ group.label }}
        </h3>
        <ImageLayoutCardList
          :presets="group.presets"
          :selected-id="selectedId"
          :favorite-ids="favoriteIds"
          show-favorite
          layout="stack"
          @select="onSelect"
          @favorite="onFavorite"
        />
      </section>
    </div>
  </LibraryColumn>
</template>

<style scoped lang="less">
.image-library__empty {
  margin: 24px 0;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  text-align: center;
}

.image-library__group + .image-library__group {
  margin-top: 14px;
}

.image-library__group h3 {
  margin: 0 0 4px;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  color: hsl(var(--muted-foreground));
}

.library-column--page .image-library__empty {
  margin: 48px 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  text-align: center;
}

.library-column--page .image-library__group + .image-library__group {
  margin-top: 28px;
}

.library-column--page .image-library__group h3 {
  margin: 0 0 12px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
}
</style>
