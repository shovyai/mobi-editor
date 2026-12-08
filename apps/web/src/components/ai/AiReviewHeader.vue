<script setup lang="ts">
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MobiIcon } from '@/components/ui/icon'
import { openAiRewrite } from '@/composables/useAiGate'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { useUIStore } from '@/stores/ui'
import { resolveBarMotion, resolveKeepHold } from '@/utils/ai/ai-motion'
import { countRows, formatReviewStats, reviewPosition } from '@/utils/ai/review-rows'
import { playSavePulse, prefersReducedMotion } from '@/utils/motion'
import './ai-review-header.css'

/*
 * AI 改写期间编辑区顶部的头部（桌面）：并排 / 行内切换、「AI 改了 N 处」和分类统计、只看改动、
 * 上一处 / 下一处、「⋯」（换一版、继续）、全部还原、全部保留。它取代了桌面上浮在页面顶部的修订栏；
 * 手机仍然是修订栏（第 6 批再改）。预览高亮和原句卡片的逻辑还留在 AiRevisionBar 里。
 */
const ai = useAiRewrite()
const uiStore = useUIStore()

const whole = computed(() => ai.sessionMode.value === `whole`)
const side = computed(() => ai.compareOpen.value)
const stats = computed(() => {
  if (!whole.value)
    return { headline: `AI 改了 ${ai.liveHunks.value.length} 处`, detail: `` }
  return formatReviewStats(countRows(ai.compareRows.value))
})
const position = computed(() => reviewPosition(ai.compareRows.value, ai.selectedRowId.value))

// 点「全部保留」：会话立刻结束（标记马上消失），头部多留一个强调时长，让计数处的涟漪播完再收起
const finishing = ref(false)
const frozen = ref({ headline: ``, detail: `` })
const countEl = ref<HTMLElement | null>(null)
const shown = computed(() => !uiStore.isMobile && (ai.active.value || finishing.value))
const shownStats = computed(() => finishing.value ? frozen.value : stats.value)
let holdTimer = 0

function keepAll() {
  if (finishing.value)
    return
  const hold = resolveKeepHold({ reducedMotion: prefersReducedMotion() })
  if (hold) {
    frozen.value = stats.value
    finishing.value = true
    playSavePulse(countEl.value)
    holdTimer = window.setTimeout(() => {
      finishing.value = false
    }, hold)
  }
  ai.finish()
}

// 出现：从上方 8px 落下并淡入；收起：退出时长和退出曲线
function animate(el: Element, phase: `enter` | `exit`, done: () => void) {
  if (typeof el.animate !== `function`) {
    done()
    return
  }
  const motion = resolveBarMotion(phase, { reducedMotion: prefersReducedMotion() })
  const frame = (state: { y: number, opacity: number }) => ({ opacity: state.opacity, transform: `translateY(${state.y}px)` })
  el.animate([frame(motion.from), frame(motion.to)], { duration: motion.duration, easing: motion.easing, fill: phase === `exit` ? `forwards` : `none` })
    .finished
    .then(() => done(), () => done())
}

onBeforeUnmount(() => window.clearTimeout(holdTimer))
</script>

<template>
  <Transition :css="false" @enter="(el, done) => animate(el, 'enter', done)" @leave="(el, done) => animate(el, 'exit', done)">
    <div v-if="shown" class="ai-review" role="toolbar" aria-label="AI 改写" :inert="finishing" data-ai-review-header>
      <div v-if="whole" v-sliding-thumb class="ai-review__seg" role="group" aria-label="对照方式">
        <button type="button" :class="{ 'is-on': side }" :aria-pressed="side" data-ai-mode-side @click="ai.setCompareOpen(true)">
          并排
        </button>
        <button type="button" :class="{ 'is-on': !side }" :aria-pressed="!side" data-ai-mode-inline @click="ai.setCompareOpen(false)">
          行内
        </button>
      </div>
      <p class="ai-review__stat">
        <b ref="countEl" data-ai-revision-count>{{ shownStats.headline }}</b>
        <span v-if="shownStats.detail" class="ai-review__detail" data-ai-review-detail>{{ shownStats.detail }}</span>
      </p>
      <button
        v-if="whole && side"
        type="button"
        class="ai-review__only"
        role="switch"
        :aria-checked="ai.onlyChanged.value"
        data-ai-only-changed
        @click="ai.onlyChanged.value = !ai.onlyChanged.value"
      >
        <span class="ai-review__track" aria-hidden="true" />
        只看改动
      </button>
      <div class="ai-review__nav">
        <button type="button" class="ai-review__icon" aria-label="上一处" title="上一处" data-ai-prev @click="ai.stepReview(-1)">
          <MobiIcon :icon="ChevronLeft" />
        </button>
        <span v-if="whole" class="ai-review__pos" data-ai-position>{{ position.index ? `${position.index} / ${position.total}` : `共 ${position.total} 处` }}</span>
        <button type="button" class="ai-review__icon" aria-label="下一处" title="下一处" data-ai-next @click="ai.stepReview(1)">
          <MobiIcon :icon="ChevronRight" />
        </button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button type="button" class="ai-review__icon ai-review__more" aria-label="更多" title="更多" data-ai-more>
            <MobiIcon :icon="MoreHorizontal" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-40">
          <DropdownMenuItem :disabled="ai.busy.value" data-ai-regenerate @select="openAiRewrite('regenerate')">
            换一版
          </DropdownMenuItem>
          <DropdownMenuItem :disabled="ai.busy.value" data-ai-continue @select="openAiRewrite('continue')">
            在此基础上继续
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" class="ai-review__btn" :disabled="ai.busy.value" title="把所有改动还原成最初原文" data-ai-revert-all @click="ai.revertAll()">
        全部还原
      </button>
      <button type="button" class="ai-review__btn ai-review__primary" title="接受所有改动，收起标记" data-ai-finish @click="keepAll">
        全部保留
      </button>
    </div>
  </Transition>
</template>
