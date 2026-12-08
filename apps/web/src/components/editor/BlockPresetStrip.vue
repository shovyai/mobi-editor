<script setup lang="ts">
import type { BlockPreset } from '@/utils/blocks/types'
import { FOLLOW_THEME_PRESET_NAME } from '@/utils/blocks/floating-bar'
import { buildPresetThumbnailHtml } from '@/utils/blocks/preset-thumbnail'
import { getBlockPreset } from '@/utils/blocks/registry'

const props = defineProps<{
  slots: Array<string | null>
  selectedId: string | null
}>()

const emit = defineEmits<{
  select: [preset: BlockPreset]
  selectNative: []
}>()

const stripRef = ref<HTMLElement | null>(null)

const items = computed(() => props.slots.slice(0, 5).map((id) => {
  if (id === null) {
    return { id: null, preset: undefined as BlockPreset | undefined, html: `` }
  }
  const preset = getBlockPreset(id)
  return {
    id,
    preset,
    html: preset ? buildPresetThumbnailHtml(preset) : ``,
  }
}))

function onClick(item: { id: string | null, preset?: BlockPreset }) {
  if (item.id === null) {
    emit(`selectNative`)
    return
  }
  if (item.preset)
    emit(`select`, item.preset)
}

function scrollSelectedIntoView() {
  const selected = stripRef.value?.querySelector<HTMLElement>(`[data-selected="true"]`)
  selected?.scrollIntoView({ inline: `nearest`, block: `nearest` })
}

watch(() => [props.selectedId, items.value.map(item => item.id).join(`|`)], () => {
  nextTick(scrollSelectedIntoView)
})
</script>

<template>
  <div
    ref="stripRef"
    class="block-preset-strip"
    role="group"
    aria-label="样式缩略图"
  >
    <button
      v-for="item in items"
      :key="item.id ?? `native`"
      type="button"
      class="block-preset-strip__card"
      :data-selected="item.id === props.selectedId"
      :data-native="item.id === null"
      :title="item.preset?.name ?? FOLLOW_THEME_PRESET_NAME"
      @click="onClick(item)"
    >
      <span v-if="item.id === null" class="block-preset-strip__native">
        {{ FOLLOW_THEME_PRESET_NAME }}
      </span>
      <span v-else class="block-preset-strip__thumb">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <span class="block-preset-strip__canvas" v-html="item.html" />
      </span>
    </button>
  </div>
</template>

<style scoped lang="less">
.block-preset-strip {
  display: flex;
  width: max-content;
  min-width: 100%;
  max-width: 100%;
  gap: 0.2rem;
  overflow-x: auto;
  overscroll-behavior: contain;
  padding: 0.28rem 0.12rem 0.08rem;
  scrollbar-width: thin;
}

.block-preset-strip__card {
  display: block;
  flex: 1 0 56px;
  min-width: 56px;
  max-width: 72px;
  padding: 2px;
  border: 1px solid hsl(24 10% 18% / 0.12);
  border-radius: 8px;
  background: hsl(40 30% 100% / 0.9);
  color: inherit;
  cursor: pointer;
}

.block-preset-strip__card:hover,
.block-preset-strip__card[data-selected='true'] {
  border-color: hsl(24 9% 18% / 0.42);
  box-shadow: 0 0 0 1px hsl(24 9% 18% / 0.16);
}

.block-preset-strip__thumb {
  display: block;
  height: 64px;
  overflow: hidden;
  border-radius: 6px;
  background: #ffffff;
  pointer-events: none;
}

.block-preset-strip__canvas {
  display: block;
  width: 375px;
  zoom: 0.17;
  pointer-events: none;
}

.block-preset-strip__canvas :deep(.md-block) {
  margin: 0 !important;
}

.block-preset-strip__native {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 64px;
  padding: 0.2rem;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  line-height: 1.25;
  text-align: center;
  white-space: normal;
}
</style>
