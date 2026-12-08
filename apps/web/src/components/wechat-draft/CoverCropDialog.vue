<script setup lang="ts">
import type { CoverCrops, CoverRatioId, CropRect } from '@/utils/cover-crop'
import { COVER_RATIOS, initialCrop, moveCrop, zoomCrop, zoomLevel } from '@/utils/cover-crop'

// 和公众号后台一样的封面裁切：同一张图，分别框出 2.35:1（订阅号消息列表的大图）和 1:1（转发卡片和小图）
const props = defineProps<{ src: string, crops: CoverCrops }>()
const emit = defineEmits<{ apply: [crops: CoverCrops] }>()
const open = defineModel<boolean>(`open`, { default: false })

const ratioId = ref<CoverRatioId>(`c235`)
const natural = ref<{ width: number, height: number } | null>(null)
const loadError = ref(``)
const rects = ref<Record<CoverRatioId, CropRect | null>>({ c235: null, c11: null })
const imageEl = ref<HTMLImageElement | null>(null)

const ratio = computed(() => COVER_RATIOS[ratioId.value].ratio)
const current = computed(() => rects.value[ratioId.value])

function fillDefaults() {
  const size = natural.value
  if (!size)
    return
  rects.value = {
    c235: props.crops.c235 ?? initialCrop(size.width, size.height, COVER_RATIOS.c235.ratio),
    c11: props.crops.c11 ?? initialCrop(size.width, size.height, COVER_RATIOS.c11.ratio),
  }
}

function load() {
  natural.value = null
  loadError.value = ``
  if (!props.src)
    return
  const image = new Image()
  image.referrerPolicy = `no-referrer`
  image.onload = () => {
    natural.value = { width: image.naturalWidth, height: image.naturalHeight }
    fillDefaults()
  }
  image.onerror = () => {
    loadError.value = `这张图读不出来，换一张试试`
  }
  image.src = props.src
}

watch(open, (value) => {
  if (value) {
    ratioId.value = `c235`
    load()
  }
}, { immediate: true })

const level = computed(() => {
  const size = natural.value
  const rect = current.value
  return size && rect ? zoomLevel(rect, size.width, size.height, ratio.value) : 1
})

const minLevel = computed(() => {
  const size = natural.value
  if (!size)
    return 0.1
  const probe = zoomCrop(rects.value[ratioId.value] ?? initialCrop(size.width, size.height, ratio.value), 0.0001, size.width, size.height, ratio.value)
  return zoomLevel(probe, size.width, size.height, ratio.value)
})

function setLevel(next: number) {
  const size = natural.value
  const rect = current.value
  if (!size || !rect)
    return
  const factor = next / zoomLevel(rect, size.width, size.height, ratio.value)
  rects.value[ratioId.value] = zoomCrop(rect, factor, size.width, size.height, ratio.value)
}

function onSlider(event: Event) {
  setLevel(Number((event.target as HTMLInputElement).value) / 100)
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  setLevel(Math.min(1, Math.max(minLevel.value, level.value * (event.deltaY > 0 ? 1.06 : 0.94))))
}

let dragStart: { x: number, y: number, rect: CropRect } | null = null

function onPointerDown(event: PointerEvent) {
  const rect = current.value
  if (!rect) {
    return
  }(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  dragStart = { x: event.clientX, y: event.clientY, rect }
}

function onPointerMove(event: PointerEvent) {
  const box = imageEl.value?.getBoundingClientRect()
  if (!dragStart || !box || !box.width || !box.height)
    return
  rects.value[ratioId.value] = moveCrop(dragStart.rect, (event.clientX - dragStart.x) / box.width, (event.clientY - dragStart.y) / box.height)
}

function onPointerUp() {
  dragStart = null
}

function onKeydown(event: KeyboardEvent) {
  const rect = current.value
  const step = event.shiftKey ? 0.05 : 0.01
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const move = moves[event.key]
  if (!rect || !move)
    return
  event.preventDefault()
  rects.value[ratioId.value] = moveCrop(rect, move[0], move[1])
}

function reset() {
  const size = natural.value
  if (size)
    rects.value[ratioId.value] = initialCrop(size.width, size.height, ratio.value)
}

const boxStyle = computed(() => {
  const rect = current.value
  return rect
    ? { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }
    : { display: `none` }
})

function apply() {
  const next: CoverCrops = {}
  if (rects.value.c235)
    next.c235 = rects.value.c235
  if (rects.value.c11)
    next.c11 = rects.value.c11
  emit(`apply`, next)
  open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-w-xl">
      <DialogHeader>
        <DialogTitle>裁切封面</DialogTitle>
        <DialogDescription>
          和公众号后台一样，两种封面各框一次：{{ COVER_RATIOS[ratioId].hint }}。拖动框换位置，滑块或滚轮调大小。
        </DialogDescription>
      </DialogHeader>

      <div class="cover-tabs" role="tablist" aria-label="封面比例">
        <button
          v-for="(item, id) in COVER_RATIOS"
          :key="id"
          type="button"
          role="tab"
          :aria-selected="ratioId === id"
          :class="{ 'is-on': ratioId === id }"
          @click="ratioId = id as CoverRatioId"
        >
          {{ item.label }}
          <span>{{ id === 'c235' ? '大图' : '小图' }}</span>
        </button>
      </div>

      <p v-if="loadError" class="py-10 text-center text-sm text-mobi-danger">
        {{ loadError }}
      </p>
      <div v-else class="cover-stage" @wheel="onWheel">
        <div class="cover-stage__image">
          <img ref="imageEl" :src="src" alt="封面原图" referrerpolicy="no-referrer" draggable="false">
          <div
            class="cover-box"
            :style="boxStyle"
            tabindex="0"
            role="slider"
            :aria-label="`${COVER_RATIOS[ratioId].label} 裁切框，方向键移动`"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
            @keydown="onKeydown"
          />
        </div>
      </div>

      <div class="flex items-center gap-3">
        <span class="text-sm text-mobi-t2">框大小</span>
        <input
          type="range"
          class="flex-1 accent-mobi-ink"
          aria-label="裁切框大小"
          :min="Math.round(minLevel * 100)"
          max="100"
          :value="Math.round(level * 100)"
          :disabled="!natural"
          @input="onSlider"
        >
        <Button type="button" variant="ghost" size="sm" :disabled="!natural" @click="reset">
          恢复居中
        </Button>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" size="md" @click="open = false">
          取消
        </Button>
        <Button type="button" variant="ink" size="md" :disabled="!natural" @click="apply">
          完成
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.cover-tabs {
  display: inline-flex;
  justify-self: start;
  padding: 2px;
  border-radius: 8px;
  background: var(--mobi-fill-selected);
}

.cover-tabs button {
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.cover-tabs button span {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
}

.cover-tabs button.is-on {
  background: var(--mobi-surface-raised);
  color: var(--mobi-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.cover-stage {
  display: flex;
  justify-content: center;
  padding: 12px;
  border-radius: 12px;
  background: var(--mobi-desk);
}

.cover-stage__image {
  position: relative;
  display: inline-block;
  overflow: hidden;
  border-radius: 4px;
  line-height: 0;
  user-select: none;
}

.cover-stage__image img {
  display: block;
  max-width: 100%;
  max-height: 340px;
  border-radius: 4px;
}

.cover-box {
  position: absolute;
  border: 2px solid rgb(255 255 255);
  border-radius: 2px;
  box-shadow: 0 0 0 9999px rgb(0 0 0 / 52%);
  cursor: move;
  touch-action: none;
}

.cover-box:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}
</style>
