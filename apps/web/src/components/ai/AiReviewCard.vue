<script setup lang="ts">
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import BottomSheet from '@/components/drawers/BottomSheet.vue'
import { MobiIcon } from '@/components/ui/icon'
import { openAiRewrite } from '@/composables/useAiGate'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { useUIStore } from '@/stores/ui'
import { swipeDirection } from '@/utils/touch-swipe'
import '@/components/ui/menubar/flat-menu.css'
import './ai-review-card.css'

/*
 * 手机的 AI 改写审阅：一次看一处。底部卡片说明这一处改了什么，「看原文」展开原文，
 * 「还原 / 保留」之后自动滑到下一处，左右滑也能翻。不做改动清单（设计说明）。
 * 正文里的改动标注用桌面行内模式同一套（useAiInlineDiff），这里只管卡片。
 */
const ai = useAiRewrite()
const uiStore = useUIStore()

const KIND_LABEL = { changed: `改写`, added: `新增`, removed: `删除` } as const

const items = computed(() => ai.reviewItems.value)
const index = computed(() => items.value.findIndex(item => item.id === ai.selectedRowId.value))
const current = computed(() => (index.value >= 0 ? items.value[index.value] : null))
const shown = computed(() => uiStore.isMobile && ai.active.value && items.value.length > 0)

const showOriginal = ref(false)
const moreOpen = ref(false)
// 处理一处之后要选哪一处由 advance 决定，期间不让「没选中就选第一处」抢先
let advancing = false

watch(() => current.value?.id, () => {
  showOriginal.value = false
})

watch([items, () => ai.selectedRowId.value], () => {
  if (advancing || !uiStore.isMobile || !ai.active.value)
    return
  if (items.value.length && index.value < 0)
    ai.selectReviewItem(items.value[0].id)
}, { immediate: true })

async function act(action: (id: string) => void) {
  const item = current.value
  if (!item)
    return
  const at = index.value
  advancing = true
  try {
    action(item.id)
    await nextTick()
    const list = items.value
    if (!list.length) {
      // 全部处理完：整篇会话里都「保留」了，会话还在，这里收尾
      if (ai.active.value)
        ai.finish()
      return
    }
    ai.selectReviewItem(list[Math.min(at, list.length - 1)].id)
  }
  finally {
    advancing = false
  }
}

function restore() {
  void act(id => ai.restoreReviewItem(id))
}

function keep() {
  void act(id => ai.keepReviewItem(id))
}

let startX = 0
let startY = 0

function swipeStart(event: PointerEvent) {
  startX = event.clientX
  startY = event.clientY
}

function swipeEnd(event: PointerEvent) {
  const direction = swipeDirection(event.clientX - startX, event.clientY - startY)
  if (direction)
    ai.stepReviewItem(direction)
}

function fromMenu(run: () => void) {
  moreOpen.value = false
  run()
}
</script>

<template>
  <div v-if="shown && current" class="ai-card" role="region" aria-label="审阅这一处改动" data-ai-review-card>
    <div class="ai-card__grab" aria-hidden="true" />
    <div class="ai-card__head">
      <span class="ai-card__kind" :data-kind="current.kind" data-ai-card-kind><i aria-hidden="true" />{{ KIND_LABEL[current.kind] }} · 第 {{ index + 1 }} 处</span>
      <span class="ai-card__nav">
        <button type="button" class="ai-card__icon" aria-label="上一处" data-ai-card-prev @click="ai.stepReviewItem(-1)">
          <MobiIcon :icon="ChevronLeft" />
        </button>
        <span class="ai-card__pos" data-ai-card-position>{{ index + 1 }} / {{ items.length }}</span>
        <button type="button" class="ai-card__icon" aria-label="下一处" data-ai-card-next @click="ai.stepReviewItem(1)">
          <MobiIcon :icon="ChevronRight" />
        </button>
        <button type="button" class="ai-card__icon" aria-label="更多" data-ai-card-more @click="moreOpen = true">
          <MobiIcon :icon="MoreHorizontal" />
        </button>
      </span>
    </div>
    <div class="ai-card__body" data-ai-card-body @pointerdown="swipeStart" @pointerup="swipeEnd">
      <p class="ai-card__summary" data-ai-card-summary>
        {{ current.summary }}
      </p>
      <p v-if="showOriginal || current.kind === 'removed'" class="ai-card__original" data-ai-card-original>
        {{ current.original }}
      </p>
      <button
        v-if="current.kind === 'changed'"
        type="button"
        class="ai-card__toggle"
        :aria-pressed="showOriginal"
        data-ai-card-toggle
        @click="showOriginal = !showOriginal"
      >
        <i aria-hidden="true" />{{ showOriginal ? '收起原文' : '看原文' }}
      </button>
    </div>
    <div class="ai-card__actions">
      <button type="button" class="ai-card__btn" :disabled="ai.busy.value" data-ai-card-restore @click="restore">
        还原
      </button>
      <button type="button" class="ai-card__btn ai-card__keep" :disabled="ai.busy.value" data-ai-card-keep @click="keep">
        保留
      </button>
    </div>
  </div>
  <BottomSheet v-model:open="moreOpen" title="更多" size="auto">
    <div class="ai-card__more">
      <button type="button" class="flat-menu__item" :disabled="ai.busy.value" data-ai-card-revert-all @click="fromMenu(() => ai.revertAll())">
        全部还原
      </button>
      <button type="button" class="flat-menu__item" :disabled="ai.busy.value" data-ai-card-regenerate @click="fromMenu(() => openAiRewrite('regenerate'))">
        换一版
      </button>
      <button type="button" class="flat-menu__item" :disabled="ai.busy.value" data-ai-card-continue @click="fromMenu(() => openAiRewrite('continue'))">
        在此基础上继续
      </button>
    </div>
  </BottomSheet>
</template>
