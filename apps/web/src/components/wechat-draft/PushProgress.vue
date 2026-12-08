<script setup lang="ts">
import { AlertTriangle, Check, Circle, Loader2, Minus } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { imageErrorDetail, imageStatusLabel, pushPercent, pushStages, stepText } from '@/services/wechat-draft/progress'
import { useWechatDraftStore } from '@/stores/wechatDraft'

// 推送到草稿箱的进度：一条总进度条 + 四个步骤 + 每张图各自走到哪一步，
// 有转圈、有百分比、有已用时间，用户不用猜它到底在不在动。
defineProps<{ kindLabel: (kind: string) => string, sizeText: (image: { sizeIn?: number, sizeOut?: number }) => string }>()

const store = useWechatDraftStore()
const now = useNow({ interval: 1000 })

const running = computed(() => store.phase === `running`)
const stage = computed(() => store.phase === `done` ? `done` : store.phase === `needs_attention` ? `needs_attention` : store.stage)
const percent = computed(() => pushPercent(stage.value, store.progress, store.images))
const stages = computed(() => pushStages(stage.value, store.progress, store.images))
const elapsed = computed(() => {
  if (!store.startedAt)
    return 0
  return Math.max(0, Math.round((now.value.getTime() - store.startedAt) / 1000))
})
const headline = computed(() => {
  if (store.phase === `done`)
    return `已放入草稿箱`
  if (store.phase === `needs_attention`)
    return `有图片没有传完`
  if (store.phase === `failed`)
    return `推送没有完成`
  return store.stage === `preparing` ? `正在准备…` : stepText(store.stage, store.progress)
})
const barState = computed(() => store.phase === `failed` ? `failed` : store.phase === `needs_attention` ? `attention` : store.phase === `done` ? `done` : `running`)

function imageIcon(status: string) {
  if (status === `done`)
    return `done`
  if (status === `failed`)
    return `failed`
  if (status === `waiting` || status === `skipped`)
    return `idle`
  return `busy`
}
</script>

<template>
  <div class="push-progress" aria-live="polite">
    <div class="push-progress__head">
      <MobiIcon v-if="running" :icon="Loader2" :size="20" class="push-progress__spin" />
      <MobiIcon v-else-if="store.phase === 'done'" :icon="Check" :size="20" class="text-mobi-ok" />
      <MobiIcon v-else :icon="AlertTriangle" :size="20" class="text-mobi-caution" />
      <span class="push-progress__title">{{ headline }}</span>
      <span class="push-progress__meta">{{ percent }}%<template v-if="running && elapsed"> · 已用 {{ elapsed }} 秒</template></span>
    </div>

    <div
      class="push-progress__bar"
      :class="`is-${barState}`"
      role="progressbar"
      aria-label="推送进度"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
    >
      <span :style="{ width: `${percent}%` }" />
    </div>

    <ol class="push-progress__steps">
      <li v-for="item in stages" :key="item.id" :class="`is-${item.state}`">
        <MobiIcon v-if="item.state === 'active' && running" :icon="Loader2" :size="14" class="push-progress__spin" />
        <MobiIcon v-else-if="item.state === 'done'" :icon="Check" :size="14" />
        <MobiIcon v-else-if="item.state === 'skipped'" :icon="Minus" :size="14" />
        <MobiIcon v-else :icon="Circle" :size="14" />
        <span>{{ item.label }}</span>
        <span v-if="item.detail" class="push-progress__detail">{{ item.detail }}</span>
      </li>
    </ol>

    <ul v-if="store.images.length" class="push-progress__images">
      <li v-for="image in store.images" :key="image.index" :class="`is-${imageIcon(image.status)}`">
        <MobiIcon v-if="imageIcon(image.status) === 'busy'" :icon="Loader2" :size="14" class="push-progress__spin" />
        <MobiIcon v-else-if="imageIcon(image.status) === 'done'" :icon="Check" :size="14" />
        <MobiIcon v-else-if="imageIcon(image.status) === 'failed'" :icon="AlertTriangle" :size="14" />
        <MobiIcon v-else :icon="Circle" :size="14" />
        <span class="min-w-0 flex-1">
          第 {{ image.index }} 张 · {{ image.label || kindLabel(image.kind || '') }} · {{ imageStatusLabel(image.status) }}
          <span v-if="sizeText(image)"> {{ sizeText(image) }}</span>
          <span v-if="image.error?.message"> {{ image.error.message }}</span>
          <span v-if="imageErrorDetail(image.error)" class="text-mobi-t2"> {{ imageErrorDetail(image.error) }}</span>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.push-progress {
  display: grid;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid var(--mobi-line);
  border-radius: 12px;
  background: var(--mobi-bg);
}

.push-progress__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.push-progress__title {
  flex: 1;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-md);
  font-weight: 600;
}

.push-progress__meta {
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  font-variant-numeric: tabular-nums;
}

.push-progress__bar {
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--mobi-fill-selected);
}

.push-progress__bar span {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: var(--mobi-ink-solid);
  transition: width var(--mobi-dur-base) var(--mobi-ease-standard);
}

.push-progress__bar.is-done span {
  background: var(--mobi-ok);
}

.push-progress__bar.is-attention span,
.push-progress__bar.is-failed span {
  background: var(--mobi-caution);
}

.push-progress__steps {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.push-progress__steps li,
.push-progress__images li {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-sm);
}

.push-progress__steps li.is-active {
  color: var(--mobi-text);
  font-weight: 600;
}

.push-progress__steps li.is-done {
  color: var(--mobi-ok);
}

.push-progress__detail {
  color: var(--mobi-text-secondary);
  font-variant-numeric: tabular-nums;
}

.push-progress__images {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 8px 0 0;
  border-top: 1px solid var(--mobi-line);
  list-style: none;
}

.push-progress__images li {
  align-items: flex-start;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
}

.push-progress__images li.is-done {
  color: var(--mobi-ok);
}

.push-progress__images li.is-failed {
  color: var(--mobi-danger);
}

.push-progress__spin {
  animation: push-spin var(--mobi-dur-spin) linear infinite;
}

@keyframes push-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .push-progress__spin {
    animation-duration: var(--mobi-dur-loop);
  }

  .push-progress__bar span {
    transition: none;
  }
}
</style>
