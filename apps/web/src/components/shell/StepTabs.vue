<script setup lang="ts">
import type { AppStep } from '@/utils/route'
import { useResizeObserver } from '@vueuse/core'
import { useUIStore } from '@/stores/ui'
import { computeStepThumbRect } from '@/utils/step-tabs-thumb'

const uiStore = useUIStore()
const { step } = storeToRefs(uiStore)

const steps: Array<{ id: AppStep, index: string, label: string }> = [
  { id: `write`, index: `01`, label: `写` },
  { id: `layout`, index: `02`, label: `排版` },
  { id: `publish`, index: `03`, label: `发布` },
]

// 胶囊滑块：贴着当前标签的矩形滑过去，而不是在每个标签下各自出现（和手机端三步胶囊头同一手法）
const navRef = ref<HTMLElement | null>(null)
const tabRefs = ref<HTMLElement[]>([])
const thumb = reactive({ x: 0, width: 0, visible: false })
// 第一次量好位置之前不开过渡，免得打开页面时滑块从 0 滑进来
const ready = ref(false)

function measure() {
  const nav = navRef.value
  const index = steps.findIndex(item => item.id === step.value)
  const tab = tabRefs.value[index]
  // 稿子库页等不在三步之内：滑块淡出
  if (!nav || !tab || nav.offsetWidth === 0) {
    thumb.visible = false
    return
  }
  const navRect = nav.getBoundingClientRect()
  const tabRect = tab.getBoundingClientRect()
  const rect = computeStepThumbRect(navRect.left, tabRect.left, tabRect.width)
  thumb.x = rect.x
  thumb.width = rect.width
  thumb.visible = true
}

onMounted(() => {
  measure()
  requestAnimationFrame(() => {
    ready.value = true
  })
})
useResizeObserver(navRef, measure)
watch(step, () => nextTick(measure))
</script>

<template>
  <nav ref="navRef" class="steps-pill relative flex items-center" aria-label="步骤">
    <button
      v-for="(item, index) in steps"
      :key="item.id"
      :ref="(el) => { if (el) tabRefs[index] = el as HTMLElement }"
      type="button"
      class="step-tab relative z-10"
      :class="step === item.id ? 'is-current' : ''"
      :aria-current="step === item.id ? 'step' : undefined"
      @click="step = item.id"
    >
      <span class="step-tab__index">{{ item.index }}</span>
      {{ item.label }}
    </button>
    <span
      class="steps-thumb"
      :class="{ 'is-ready': ready }"
      :style="{ transform: `translateX(${thumb.x}px)`, width: `${thumb.width}px`, opacity: thumb.visible ? 1 : 0 }"
      aria-hidden="true"
    />
  </nav>
</template>

<style scoped>
/* 胶囊底 + 柔和阴影，和画布分层；滑块贴着当前标签滑过去 */
.steps-pill {
  gap: 2px;
  padding: 4px;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
}

.step-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.step-tab__index {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
  font-variant-numeric: tabular-nums;
  transition: color var(--mobi-dur-fast) var(--mobi-ease-standard);
}

.step-tab.is-current {
  color: var(--mobi-text-on-ink);
  font-weight: 600;
}

.step-tab.is-current .step-tab__index {
  color: var(--mobi-text-on-ink);
  opacity: .6;
}

.steps-thumb {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 0;
  z-index: 0;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-ink-solid);
  pointer-events: none;
}

/* 起笔利落、收笔略沉：用项目现成的强调缓动 */
.steps-thumb.is-ready {
  transition: transform var(--mobi-dur-emphasis) var(--mobi-ease-emphasis), width var(--mobi-dur-emphasis) var(--mobi-ease-emphasis), opacity var(--mobi-dur-fast) linear;
}

@media (prefers-reduced-motion: reduce) {
  .steps-thumb.is-ready {
    transition: none;
  }
}
</style>
