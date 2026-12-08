<script setup lang="ts">
import type { BlockPreset } from '@/utils/blocks/types'
import { ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal, Star, Undo2 } from 'lucide-vue-next'
import BlockPresetStrip from '@/components/editor/BlockPresetStrip.vue'
import { MobiIcon } from '@/components/ui/icon'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { useUIStore } from '@/stores/ui'
import {
  floatBarLabel,
  inferSourceKind,
  PASTE_CAVEAT_BADGE,
  sameKindActionLabel,
  supportsSameKind,
  visiblePresetWindow,
} from '@/utils/blocks/floating-bar'

const props = defineProps<{
  top: number
  left: number
}>()

const emit = defineEmits<{
  close: []
}>()

const barRef = ref<HTMLElement | null>(null)
const sameKindOpen = ref(false)
const caveatOpen = ref(false)
const stripOpen = ref(false)

const uiStore = useUIStore()
const profileStore = useAccountProfileStore()
const blockSelectionStore = useBlockSelectionStore()
const trialStore = useBlockTrialStore()
const { selection } = storeToRefs(blockSelectionStore)
const { mediaTarget } = storeToRefs(trialStore)

const isImageBar = computed(() => Boolean(mediaTarget.value) && !selection.value)
const currentPreset = computed(() => trialStore.currentPreset())
const sourceKind = computed(() => selection.value ? inferSourceKind(selection.value) : undefined)
const label = computed(() => {
  if (!selection.value)
    return ``
  return floatBarLabel({
    category: selection.value.category,
    sourceKind: sourceKind.value,
    presetId: selection.value.presetId ?? trialStore.session?.currentPresetId ?? undefined,
    presetName: currentPreset.value?.name,
  })
})
const showSameKind = computed(() => supportsSameKind(selection.value?.category ?? ``, sourceKind.value))
const showRestore = computed(() => Boolean(selection.value?.presetId || trialStore.session?.currentPresetId))
const showStar = computed(() => !isImageBar.value)
const favoriteIds = computed(() => profileStore.currentProfile?.favoriteBlockPresets ?? [])
const isFavorite = computed(() => {
  const id = currentPreset.value?.id
  return Boolean(id && favoriteIds.value.includes(id))
})
const pasteCaveat = computed(() => currentPreset.value?.pasteCaveat)
const sameKindLabel = computed(() => sameKindActionLabel(sourceKind.value, selection.value?.category ?? ``))
const currentPresetId = computed(() => trialStore.session?.currentPresetId ?? selection.value?.presetId ?? null)
const includeNative = computed(() => trialStore.session?.includeNative ?? !selection.value?.presetId)
const presetWindow = computed(() => visiblePresetWindow(
  trialStore.currentRankedPresets().map(item => item.id),
  currentPresetId.value,
  5,
  includeNative.value,
))
const barStyle = computed(() => ({
  top: `${props.top}px`,
  left: `${props.left}px`,
  maxWidth: `calc(100% - ${Math.max(props.left, 0)}px - 8px)`,
}))

function markFocused() {
  trialStore.setFloatFocus(true)
}

function handleFocusOut(event: FocusEvent) {
  const next = event.relatedTarget
  if (next instanceof Node && barRef.value?.contains(next))
    return
  trialStore.setFloatFocus(false)
}

function step(direction: -1 | 1) {
  sameKindOpen.value = false
  trialStore.step(direction)
}

function toggleFavorite() {
  const id = currentPreset.value?.id
  if (!id)
    return
  profileStore.toggleBlockPresetFavorite(id)
}

function openInspector() {
  const category = selection.value?.category
  uiStore.openLibraryPage(`block`, category)
}

function applySameKind() {
  sameKindOpen.value = false
  trialStore.applyPresetToAllSameKind()
}

function keepThisOnly() {
  sameKindOpen.value = false
}

function restore() {
  trialStore.restoreToPlainMarkdown()
  emit(`close`)
}

function applyFromStrip(preset: BlockPreset) {
  trialStore.applyPreset(preset, { source: `float` })
}

function applyNativeFromStrip() {
  trialStore.selectNativeTrial()
}

function toggleStrip() {
  stripOpen.value = !stripOpen.value
}

function changeImageLayout() {
  const target = mediaTarget.value
  uiStore.openLibraryPage(`image`, `image`, target?.index)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === `ArrowLeft`) {
    event.preventDefault()
    step(-1)
  }
  else if (event.key === `ArrowRight`) {
    event.preventDefault()
    step(1)
  }
  else if (event.key === `Enter`) {
    event.preventDefault()
    trialStore.commit()
    emit(`close`)
  }
  else if (event.key === `Escape`) {
    event.preventDefault()
    trialStore.cancel()
    emit(`close`)
  }
}
</script>

<template>
  <div
    ref="barRef"
    class="floating-block-bar"
    :class="{ 'is-expanded': stripOpen && !isImageBar }"
    role="toolbar"
    tabindex="-1"
    :style="barStyle"
    @click.stop
    @keydown="onKeydown"
    @focusin="markFocused"
    @focusout="handleFocusOut"
  >
    <template v-if="isImageBar">
      <button type="button" class="floating-block-bar__text-btn" @click="changeImageLayout">
        换排版 ···
      </button>
    </template>
    <template v-else>
      <div class="floating-block-bar__row">
        <button
          type="button"
          class="floating-block-bar__label"
          title="展开样式缩略图"
          :aria-expanded="stripOpen"
          @click="toggleStrip"
        >
          <span class="floating-block-bar__label-text">{{ label || `二级标题 · 跟随主题` }}</span>
          <MobiIcon :icon="ChevronDown" class="floating-block-bar__chevron" :class="{ 'is-open': stripOpen }" />
        </button>
        <button
          v-if="pasteCaveat"
          type="button"
          class="paste-caveat-badge"
          :title="pasteCaveat"
          :aria-expanded="caveatOpen"
          @click="caveatOpen = !caveatOpen"
        >
          {{ PASTE_CAVEAT_BADGE }}
        </button>
        <span v-if="caveatOpen && pasteCaveat" class="floating-block-bar__caveat">{{ pasteCaveat }}</span>
        <button type="button" class="floating-block-bar__icon" title="上一个样式" @click="step(-1)">
          <MobiIcon :icon="ChevronLeft" :size="14" />
        </button>
        <button type="button" class="floating-block-bar__icon" title="下一个样式" @click="step(1)">
          <MobiIcon :icon="ChevronRight" :size="14" />
        </button>
        <button
          v-if="showStar"
          type="button"
          class="floating-block-bar__icon"
          :class="{ 'is-active': isFavorite }"
          :title="isFavorite ? '取消收藏' : '收藏'"
          :disabled="!currentPreset"
          @click="toggleFavorite"
        >
          <MobiIcon :icon="Star" :size="14" :fill="isFavorite ? 'currentColor' : 'none'" />
        </button>
        <div v-if="showSameKind" class="floating-block-bar__same">
          <button type="button" class="floating-block-bar__text-btn" @click="sameKindOpen = !sameKindOpen">
            同款
          </button>
          <div v-if="sameKindOpen" class="floating-block-bar__menu">
            <button type="button" @click="applySameKind">
              {{ sameKindLabel }}
            </button>
            <button type="button" @click="keepThisOnly">
              只这一处
            </button>
          </div>
        </div>
        <button type="button" class="floating-block-bar__icon" title="在库列里看这一类" @click="openInspector">
          <MobiIcon :icon="MoreHorizontal" :size="14" />
        </button>
        <button
          v-if="showRestore"
          type="button"
          class="floating-block-bar__text-btn"
          title="还原为普通文本"
          @click="restore"
        >
          <MobiIcon :icon="Undo2" :size="14" />
          还原
        </button>
      </div>
      <BlockPresetStrip
        v-if="stripOpen"
        :slots="presetWindow"
        :selected-id="currentPresetId"
        @select="applyFromStrip"
        @select-native="applyNativeFromStrip"
      />
    </template>
  </div>
</template>

<style scoped lang="less">
.floating-block-bar {
  position: absolute;
  z-index: 21;
  display: flex;
  max-width: calc(100% - 16px);
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  padding: 4px 6px 4px 12px;
  border: 1px solid var(--mobi-line);
  border-radius: 12px;
  background: var(--mobi-surface-raised);
  box-shadow: var(--mobi-elev-3);
  color: var(--mobi-text);
  font-family: inherit;
  font-size: var(--mobi-fs-sm);
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: auto;
}

.floating-block-bar.is-expanded {
  width: max-content;
  min-width: 0;
  padding-right: 8px;
  padding-bottom: 8px;
  white-space: normal;
}

.floating-block-bar__row {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  white-space: nowrap;
}

.floating-block-bar:focus,
.floating-block-bar:focus-visible,
.floating-block-bar button:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.floating-block-bar__label {
  display: inline-flex;
  max-width: 208px;
  min-width: 0;
  height: 32px;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.floating-block-bar__label-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.floating-block-bar__chevron {
  flex-shrink: 0;
  transition: transform var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.floating-block-bar__chevron.is-open {
  transform: rotate(180deg);
}

.floating-block-bar__icon,
.floating-block-bar__text-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.floating-block-bar__icon:hover,
.floating-block-bar__text-btn:hover,
.floating-block-bar__label:hover,
.floating-block-bar__icon.is-active {
  background: var(--mobi-fill-press);
}

.floating-block-bar__same {
  position: relative;
}

.floating-block-bar__menu {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 22;
  display: grid;
  min-width: 184px;
  padding: 6px;
  border: 1px solid var(--mobi-line);
  border-radius: 12px;
  background: var(--mobi-surface-raised);
  box-shadow: var(--mobi-elev-3);
}

.floating-block-bar__menu button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-size: var(--mobi-fs-sm);
  text-align: left;
  cursor: pointer;
}

.floating-block-bar__menu button:hover {
  background: var(--mobi-fill-press);
}

.paste-caveat-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border: 0;
  border-radius: 999px;
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
  font-size: var(--mobi-fs-xs);
  line-height: 1.4;
  cursor: pointer;
}

.floating-block-bar__caveat {
  max-width: 192px;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--mobi-ink-solid);
  color: var(--mobi-text-on-ink);
  font-size: var(--mobi-fs-xs);
  line-height: 1.4;
  white-space: normal;
}
</style>
