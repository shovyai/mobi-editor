<script setup lang="ts">
import type { CardPlacementInput, CardSide } from '@/utils/ai/card-placement'
import type { PreviewEntry } from '@/utils/ai/preview-highlight'
import { useEventListener } from '@vueuse/core'
import { useAiInlineDiff } from '@/composables/useAiInlineDiff'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useUIStore } from '@/stores/ui'
import { placeRevisionCard } from '@/utils/ai/card-placement'
import { hitTest, locatePreviewRanges, paintHighlights } from '@/utils/ai/preview-highlight'
import { buildRevisionCard } from '@/utils/ai/revision-card'
import { setRevisionCardFactory } from '@/utils/ai/revision-field'
import './ai-revision.css'

const ai = useAiRewrite()
// 行内对照的标注（桌面、整篇会话、对照栏收起时）
useAiInlineDiff()
const postStore = usePostStore()
const renderStore = useRenderStore()
const uiStore = useUIStore()

// 编辑器里的悬停卡片
setRevisionCardFactory((id) => {
  const card = ai.cardFor(id)
  return card ? buildRevisionCard({ original: card.original, onRevert: () => ai.revertHunk(id) }) : null
})

// 修订记录只属于原来那篇稿子
watch(() => postStore.currentPostId, () => {
  if (ai.active.value)
    ai.finish()
})

// 桌面端整篇重写一开始就自动展开对照栏（并排）；手机没有对照栏，用底部审阅卡（AiReviewCard）
watch(() => ai.active.value && ai.sessionMode.value === `whole`, (now, before) => {
  if (!now || before || uiStore.isMobile)
    return
  // 并排时预览收起、编辑区撑开，由写页的 resolveReviewViewMode 负责
  ai.setCompareOpen(true)
})

// 预览高亮：预览每次重新渲染、换步骤、处变化后重新定位
let entries: PreviewEntry[] = []
let paintFrame = 0
const previewCard = ref<{ id: number, original: string, top: number, left: number, side: CardSide } | null>(null)

// 卡片渲染前量不到尺寸：先用上一次量到的，没有就用默认值（宽度同 .ai-revision-card 的 max-width），渲染后再量一次
let cardSize = { width: 320, height: 120 }
let anchor: Omit<CardPlacementInput, 'cardWidth' | 'cardHeight' | 'viewportWidth' | 'viewportHeight'> | null = null
let measureFrame = 0
const cardEl = ref<HTMLElement | null>(null)

function repaint() {
  cancelAnimationFrame(paintFrame)
  paintFrame = requestAnimationFrame(() => {
    const items = ai.liveHunks.value.flatMap((hunk) => {
      const text = ai.hunkTextFor(hunk.id)
      return text === null ? [] : [{ id: hunk.id, text }]
    })
    const roots = Array.from(document.querySelectorAll<HTMLElement>(`.plain-preview, #output`)).filter(root => root.getClientRects().length > 0)
    entries = items.length ? roots.flatMap(root => locatePreviewRanges(root, items)) : []
    // 浏览器不支持 CSS.highlights：看不到标记，也就不在这些文字上弹原句卡片
    if (!paintHighlights(entries.map(entry => entry.range)))
      entries = []
    previewCard.value = null
  })
}

// viewMode：手机 / 窄屏在纯编辑模式下预览是 v-show 隐藏的，切回预览后要重新定位
watch([ai.liveHunks, () => renderStore.output, () => uiStore.step, () => uiStore.viewMode, () => uiStore.isMobile], () => nextTick(repaint))

// 窗口尺寸变化会让预览从隐藏变成显示（或换行位置），repaint 自带 rAF 合并
useEventListener(window, `resize`, repaint, { passive: true })

// 预览里的原句卡片
let hideTimer = 0
let moveFrame = 0

function clearHide() {
  window.clearTimeout(hideTimer)
}

function scheduleHide() {
  clearHide()
  hideTimer = window.setTimeout(() => {
    previewCard.value = null
  }, 200)
}

/** 按当前锚点和卡片尺寸算位置，写进 previewCard */
function placeCard() {
  const current = previewCard.value
  if (!current || !anchor)
    return
  const { left, top, side } = placeRevisionCard({
    ...anchor,
    cardWidth: cardSize.width,
    cardHeight: cardSize.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  })
  previewCard.value = { ...current, left, top, side }
}

/** 卡片渲染出来后量实际宽高，和算位置时用的不同就重算一次（只重算一次，不循环） */
function remeasureCard() {
  cancelAnimationFrame(measureFrame)
  measureFrame = requestAnimationFrame(() => {
    const el = cardEl.value
    if (!el || !previewCard.value)
      return
    const { width, height } = el.getBoundingClientRect()
    if (Math.abs(width - cardSize.width) < 1 && Math.abs(height - cardSize.height) < 1)
      return
    cardSize = { width, height }
    placeCard()
  })
}

function showCardAt(x: number, y: number) {
  // 预览滚动后被裁掉的文字，矩形会落在页眉、工具栏、底部 dock 上：这一点上方不是预览就不弹
  const under = document.elementFromPoint(x, y)?.closest<HTMLElement>(`.plain-preview, #output`)
  if (!under)
    return false
  const hit = hitTest(entries, x, y)
  const card = hit ? ai.cardFor(hit.id) : null
  if (!hit || !card)
    return false
  clearHide()
  // 同一处内移动指针：卡片不动
  if (previewCard.value?.id === hit.id)
    return true
  // 锚点取这一处的第一行（卡片顶部和它对齐）；第一行已经滚出视口时退回指针所在的那一行
  const first = entries.find(entry => entry.id === hit.id)?.range.getClientRects()[0]
  const line = first && first.bottom > 0 && first.top < window.innerHeight ? first : hit.rect
  const stage = (under.closest<HTMLElement>(`.preview-stage`) ?? under).getBoundingClientRect()
  anchor = { anchorTop: line.top, anchorBottom: line.bottom, anchorLeft: line.left, stageLeft: stage.left, stageRight: stage.right }
  previewCard.value = { id: hit.id, original: card.original, top: 0, left: 0, side: `above` }
  placeCard()
  remeasureCard()
  return true
}

useEventListener(document, `pointermove`, (event: PointerEvent) => {
  if (!entries.length || event.pointerType === `touch`)
    return
  if (cardEl.value?.contains(event.target as Node)) {
    clearHide()
    return
  }
  const { clientX, clientY } = event
  cancelAnimationFrame(moveFrame)
  moveFrame = requestAnimationFrame(() => {
    if (!showCardAt(clientX, clientY))
      scheduleHide()
  })
}, { passive: true })

useEventListener(document, `pointerup`, (event: PointerEvent) => {
  if (!entries.length || event.pointerType !== `touch` || cardEl.value?.contains(event.target as Node))
    return
  if (!showCardAt(event.clientX, event.clientY))
    previewCard.value = null
}, { passive: true })

useEventListener(window, `scroll`, () => {
  previewCard.value = null
}, { capture: true, passive: true })

function revertFromPreview() {
  if (previewCard.value)
    ai.revertHunk(previewCard.value.id)
  previewCard.value = null
}

onBeforeUnmount(() => {
  setRevisionCardFactory(null)
  cancelAnimationFrame(paintFrame)
  cancelAnimationFrame(moveFrame)
  cancelAnimationFrame(measureFrame)
  clearHide()
  paintHighlights([])
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="previewCard"
      ref="cardEl"
      class="ai-revision-card ai-revision-card--float"
      :class="{ 'ai-revision-card--above': previewCard.side === 'above', 'ai-revision-card--below': previewCard.side === 'below' }"
      :style="{ top: `${previewCard.top}px`, left: `${previewCard.left}px` }"
      data-ai-revision-card
      @pointerenter="clearHide"
      @pointerleave="scheduleHide"
    >
      <p class="ai-revision-card__label">
        原文
      </p>
      <p class="ai-revision-card__text">
        {{ previewCard.original }}
      </p>
      <button type="button" class="ai-revision-card__revert" @click="revertFromPreview">
        还原这一句
      </button>
    </div>
  </Teleport>
</template>
