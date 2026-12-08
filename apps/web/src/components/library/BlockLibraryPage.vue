<script setup lang="ts">
import type { BlockCategoryId, BlockPreset } from '@/utils/blocks/types'
import type { LibrarySubFilter } from '@/utils/library'
import { useLibraryPageMode } from '@/composables/useLibraryPageMode'
import { isFeatureRetired, librarySearchPlaceholder } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'
import { attachBlockSourceKind } from '@/utils/blocks/floating-bar'
import { buildBlockMarkup, getBlockCategory } from '@/utils/blocks/registry'
import {
  bucketSearchLength,
  countBlocksByCategory,
  filterBlockLibrary,
  readLibraryActivity,
  rememberLibraryActivity,
  writeLibraryActivity,
} from '@/utils/library'
import { trackEvent } from '@/utils/telemetry'
import BlockPresetCardList from './BlockPresetCardList.vue'
import ComponentKindSwitch from './ComponentKindSwitch.vue'
import LayoutLeftSwitch from './LayoutLeftSwitch.vue'
import LibraryColumn from './LibraryColumn.vue'

const uiStore = useUIStore()
const { step } = storeToRefs(uiStore)
const { pageMode } = useLibraryPageMode()
const profileStore = useAccountProfileStore()
const blockSelectionStore = useBlockSelectionStore()
const blockTrialStore = useBlockTrialStore()
const editorStore = useEditorStore()
const postStore = usePostStore()
const renderStore = useRenderStore()
const { selection } = storeToRefs(blockSelectionStore)
const { blockLibraryCategoryRequest } = storeToRefs(uiStore)

const searchQuery = ref(``)
// 搜索框退场（config/retired-features.ts）后输入框不画，残留的词也不参与过滤
const effectiveQuery = computed(() => isFeatureRetired(`librarySearch`) ? `` : searchQuery.value)
const category = ref<Exclude<BlockCategoryId, `image`>>(selection.value?.category ?? `heading`)
const sub = ref<LibrarySubFilter>(`recommended`)
const listRef = ref<HTMLElement | null>(null)
const requestedPresetId = ref(``)

const recentIds = computed(() => profileStore.currentProfile?.recentBlockPresets ?? [])
const favoriteIds = computed(() => profileStore.currentProfile?.favoriteBlockPresets ?? [])
// 退场的预设不进板块库；正在编辑的那块自己的预设留着，分类计数也按可见的算
const keepIds = computed(() => [selection.value?.presetId])
const categories = computed(() => countBlocksByCategory(keepIds.value))
const subFilters = computed(() => [
  { id: `recommended`, label: `推荐` },
  { id: `recent`, label: `最近`, count: recentIds.value.length || undefined },
  { id: `favorite`, label: `收藏`, count: favoriteIds.value.length },
  { id: `all`, label: `全部` },
])
const visiblePresets = computed(() => filterBlockLibrary({
  category: category.value,
  sub: sub.value,
  query: effectiveQuery.value,
  recent: recentIds.value,
  favorites: favoriteIds.value,
  keepIds: keepIds.value,
}))
const selectedId = computed(() => requestedPresetId.value || selection.value?.presetId || ``)
const totalCount = computed(() => categories.value.reduce((sum, item) => sum + item.count, 0))

watch(category, (value) => {
  trackEvent(`library_filter`, { kind: `category`, value, page: `block` })
})

watch(sub, (value) => {
  trackEvent(`library_filter`, { kind: `sub`, value, page: `block` })
})

watch(searchQuery, (value) => {
  const trimmed = value.trim()
  if (trimmed.length < 1)
    return
  const hits = filterBlockLibrary({
    category: category.value,
    sub: sub.value,
    query: trimmed,
    recent: recentIds.value,
    favorites: favoriteIds.value,
    keepIds: keepIds.value,
  })
  trackEvent(`library_search`, {
    length: bucketSearchLength(trimmed.length),
    hits: hits.length > 0 ? `some` : `none`,
  })
})

watch(blockLibraryCategoryRequest, (request) => {
  if (!request || request.category === `image`)
    return
  category.value = request.category as Exclude<BlockCategoryId, `image`>
  requestedPresetId.value = request.presetId ?? ``
  if (request.presetId) {
    searchQuery.value = ``
    sub.value = `all`
  }
  nextTick(scrollCurrentIntoView)
}, { immediate: true })

watch(() => selection.value?.category, (value) => {
  if (value && !searchQuery.value)
    category.value = value
})

function scrollCurrentIntoView() {
  const currentId = selectedId.value
  if (!currentId)
    return
  listRef.value?.querySelector<HTMLElement>(`[data-library-block="${currentId}"]`)
    ?.scrollIntoView({ block: `nearest` })
}

watch([selectedId, visiblePresets], () => {
  nextTick(scrollCurrentIntoView)
})

function recordActivity(id: string, via: `recent` | `favorite`) {
  writeLibraryActivity(rememberLibraryActivity(readLibraryActivity(), {
    kind: `block`,
    id,
    via,
  }))
}

function onSelect(preset: BlockPreset) {
  requestedPresetId.value = ``
  if (selection.value && selection.value.category === preset.category) {
    blockTrialStore.applyPreset(preset, { source: `library` })
    recordActivity(preset.id, `recent`)
    return
  }

  const definition = getBlockCategory(preset.category)
  if (!definition)
    return
  const state = definition.createDefaultState(preset)
  const markup = attachBlockSourceKind(buildBlockMarkup(preset, state))
  editorStore.insertBlockAtEnd(markup, { preserveBlockSelection: true })
  const nextContent = editorStore.getContent()
  if (postStore.currentPost)
    postStore.updatePostContent(postStore.currentPost.id, nextContent)
  renderStore.render(nextContent)
  profileStore.rememberBlockPreset(preset.id)
  recordActivity(preset.id, `recent`)
  trackEvent(`block_apply`, { category: preset.category, preset: preset.id, source: `library` })
  toast.success(`已插入「${preset.name}」，可继续修改内容`)
}

function onFavorite(preset: BlockPreset) {
  const before = favoriteIds.value.includes(preset.id)
  profileStore.toggleBlockPresetFavorite(preset.id)
  trackEvent(`library_favorite`, { type: `block`, on: !before })
  if (!before)
    recordActivity(preset.id, `favorite`)
}

function onEdit(preset: BlockPreset) {
  if (!selection.value || selection.value.presetId !== preset.id)
    onSelect(preset)
  uiStore.openBlockInspector()
}
</script>

<template>
  <LibraryColumn
    v-model:search="searchQuery"
    v-model:category="category"
    v-model:sub="sub"
    title="组件库"
    :meta="`${totalCount} 种板块`"
    :search-placeholder="librarySearchPlaceholder('搜名称、用途或提示')"
    :categories="categories"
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
      <p v-if="visiblePresets.length === 0" class="block-library__empty">
        没有匹配的板块
      </p>
      <BlockPresetCardList
        v-else
        :presets="visiblePresets"
        :selected-id="selectedId"
        :recent-ids="recentIds"
        :favorite-ids="favoriteIds"
        show-favorite
        show-edit-content
        @select="onSelect"
        @favorite="onFavorite"
        @edit="onEdit"
      />
    </div>
  </LibraryColumn>
</template>

<style scoped lang="less">
.block-library__empty {
  margin: 24px 0;
  color: hsl(var(--muted-foreground));
  font-size: var(--mobi-fs-sm);
  text-align: center;
}

.library-column--page .block-library__empty {
  margin: 48px 0;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  text-align: center;
}
</style>
