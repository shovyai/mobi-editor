<script setup lang="ts">
import type { FeedbackType } from '@/utils/feedback'
import { fontFamilyOptions } from '@mobi/shared/configs'
import { Check, Loader2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { copyPlain } from '@/utils/clipboard'
import {
  buildFeedbackText,
  collectFeedbackContext,
  FEEDBACK_MAX_LENGTH,
  FEEDBACK_TYPES,
  isFeedbackChannelAvailable,
  submitFeedback,
  validateFeedbackDraft,
} from '@/utils/feedback'
import { store } from '@/utils/storage'
import { getTelemetryAnonId } from '@/utils/telemetry'

const themeStore = useThemeStore()
const uiStore = useUIStore()
const { theme, fontFamily, fontSize } = storeToRefs(themeStore)
const { isMobile, isShowFeedbackDialog, feedbackPreset } = storeToRefs(uiStore)
const imgHost = store.reactive(`imgHost`, `default`)

const channelAvailable = isFeedbackChannelAvailable()

type Step = `write` | `done`

const step = ref<Step>(`write`)
const types = ref<FeedbackType[]>([])
const message = ref(``)
const submitting = ref(false)
const errorText = ref(``)
const messageField = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)

const context = computed(() => collectFeedbackContext({
  theme: theme.value,
  mode: isMobile.value ? `mobile` : `desktop`,
  imgHost: imgHost.value,
  source: feedbackPreset.value.source,
  font: fontFamilyOptions.find(option => option.value === fontFamily.value)?.label ?? `自定义`,
  fontSize: fontSize.value,
}))

const draft = computed(() => ({ types: types.value, message: message.value }))
const remaining = computed(() => FEEDBACK_MAX_LENGTH - message.value.length)
const canSubmit = computed(() => !submitting.value && validateFeedbackDraft(draft.value) === ``)

const placeholder = computed(() => {
  if (types.value.includes(`suggestion`))
    return `想要什么功能，它帮你解决什么问题？`
  if (types.value.length)
    return `发生了什么、用的哪套主题、贴到哪一步不对。不写也能发。`
  return `发生了什么、你期望是什么样。`
})

function focusMessage() {
  nextTick(() => {
    const node = messageField.value
    const el: HTMLElement | undefined = node instanceof HTMLElement ? node : node?.$el
    const textarea = el instanceof HTMLTextAreaElement ? el : el?.querySelector<HTMLTextAreaElement>(`textarea`)
    textarea?.focus()
  })
}

function toggle(type: FeedbackType) {
  types.value = types.value.includes(type)
    ? types.value.filter(item => item !== type)
    : [...types.value, type]
  errorText.value = ``
}

function reset() {
  step.value = `write`
  types.value = []
  message.value = ``
  errorText.value = ``
  submitting.value = false
}

function close() {
  isShowFeedbackDialog.value = false
}

function onUpdate(open: boolean) {
  if (!open) {
    close()
    // 关闭动画结束后再清空，避免内容闪一下
    window.setTimeout(reset, 250)
  }
}

async function submit() {
  errorText.value = validateFeedbackDraft(draft.value)
  if (errorText.value)
    return

  if (!channelAvailable) {
    if (await copyFeedbackFallback())
      step.value = `done`
    return
  }

  submitting.value = true
  const result = await submitFeedback(draft.value, context.value, getTelemetryAnonId())
  submitting.value = false

  if (!result.ok) {
    errorText.value = ({
      too_many: `一小时内提交太多次了，稍后再试。`,
      rejected: `提交被拒绝。`,
      no_channel: `当前构建没有配置反馈通道。`,
    } as Record<string, string>)[result.error ?? ``] ?? `没发出去（${result.error ?? `网络问题`}）。可以复制反馈内容稍后重试。`
    return
  }

  step.value = `done`
}

async function copyFeedbackFallback() {
  try {
    await copyPlain(buildFeedbackText(draft.value, context.value))
    toast.success(`反馈内容已复制`)
    return true
  }
  catch {
    errorText.value = `复制失败，请选中正文手动复制后再试。`
    return false
  }
}

// 从复制后提示 / 出错提示进来的，先把标签勾上、把出错信息填进去
// immediate：弹窗第一次被打开时才挂载，挂载时开关已经是 true，不补一次就收不到这次打开
watch(isShowFeedbackDialog, (visible) => {
  if (!visible)
    return
  errorText.value = ``
  const preset = feedbackPreset.value
  if (preset.types?.length)
    types.value = [...new Set([...types.value, ...preset.types])]
  if (preset.seed && !message.value)
    message.value = `${preset.seed}\n\n`
  focusMessage()
}, { immediate: true })
</script>

<template>
  <Dialog :open="isShowFeedbackDialog" @update:open="onUpdate">
    <DialogContent class="feedback-dialog sm:max-w-lg" :data-step="step">
      <DialogHeader class="text-left">
        <DialogTitle>{{ step === 'done' ? (channelAvailable ? '收到了' : '反馈内容已复制') : '反馈' }}</DialogTitle>
        <DialogDescription>
          <template v-if="step === 'done'">
            {{ channelAvailable ? '改了会写在更新日志里。' : '反馈内容已复制，请保留后稍后重试。' }}
          </template>
          <template v-else>
            勾几个标签就能发；愿意多说两句更好。
          </template>
        </DialogDescription>
      </DialogHeader>

      <div v-if="step === 'write'" class="space-y-5 py-1">
        <!-- 第一段：哪里不对，多选 -->
        <section class="space-y-2">
          <h3 class="feedback-section__title">
            哪里不对
            <span v-if="types.length" class="feedback-section__count">已选 {{ types.length }}</span>
          </h3>
          <div class="feedback-tags" role="group" aria-label="哪里不对">
            <button
              v-for="item in FEEDBACK_TYPES"
              :key="item.value"
              type="button"
              class="feedback-tag"
              :class="{ 'feedback-tag--on': types.includes(item.value) }"
              :aria-pressed="types.includes(item.value)"
              :title="item.hint"
              @click="toggle(item.value)"
            >
              <MobiIcon v-if="types.includes(item.value)" :icon="Check" :size="14" />
              {{ item.label }}
            </button>
          </div>
        </section>

        <!-- 第二段：写两句，非必填 -->
        <section class="space-y-1.5">
          <h3 class="feedback-section__title">
            多说两句 <span class="feedback-section__optional">选填</span>
          </h3>
          <Textarea
            ref="messageField"
            v-model="message"
            class="min-h-24 resize-y"
            :maxlength="FEEDBACK_MAX_LENGTH"
            :placeholder="placeholder"
            :aria-invalid="Boolean(errorText)"
            @keydown.meta.enter.prevent="canSubmit && submit()"
            @keydown.ctrl.enter.prevent="canSubmit && submit()"
          />
          <div v-if="errorText || message.length" class="flex items-center justify-between text-sm">
            <p v-if="errorText" role="alert" class="text-mobi-danger">
              {{ errorText }}
            </p>
            <span v-else />
            <span v-if="message.length" class="text-muted-foreground tabular-nums" :class="{ 'text-mobi-danger': remaining < 0 }">{{ remaining }}</span>
          </div>
        </section>

        <p v-if="!channelAvailable" class="text-sm leading-5 text-muted-foreground">
          当前反馈通道未配置，点「提交」会复制反馈内容，方便保留后稍后重试。
        </p>
      </div>

      <!-- 回执 -->
      <div v-else class="feedback-receipt">
        <span class="feedback-receipt__mark"><MobiIcon :icon="Check" :size="20" /></span>
        <div class="space-y-2">
          <p class="text-sm leading-6">
            <template v-if="channelAvailable">
              已经进到我们的反馈列表了，会尽快看。
            </template>
            <template v-else>
              反馈内容已复制到剪贴板，请保留内容，在反馈通道可用时提交。
            </template>
          </p>
          <div class="flex flex-wrap gap-3 text-sm">
            <button v-if="!channelAvailable" type="button" class="text-primary underline-offset-4 hover:underline" @click="copyFeedbackFallback">
              再次复制反馈
            </button>
            <button type="button" class="text-muted-foreground underline-offset-4 hover:underline" @click="reset">
              再提一条
            </button>
          </div>
        </div>
      </div>

      <DialogFooter class="gap-2 sm:justify-between">
        <Button
          v-if="step === 'write' && channelAvailable"
          variant="ghost"
          size="md"
          class="text-sm text-muted-foreground"
          @click="copyFeedbackFallback"
        >
          复制反馈内容
        </Button>
        <span v-else />
        <div class="flex gap-2">
          <Button variant="outline" @click="onUpdate(false)">
            {{ step === 'done' ? '关闭' : '取消' }}
          </Button>
          <Button v-if="step === 'write'" :disabled="!canSubmit" @click="submit">
            <MobiIcon v-if="submitting" :icon="Loader2" class="mr-2 animate-spin" />
            {{ channelAvailable ? '发送' : '复制反馈' }}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<style lang="less" scoped>
.feedback-section__title {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  color: hsl(var(--foreground));
}

.feedback-section__count,
.feedback-section__optional {
  font-size: var(--mobi-fs-xs);
  font-weight: 400;
  color: hsl(var(--muted-foreground));
}

.feedback-section__count {
  color: hsl(var(--primary));
}

.feedback-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.feedback-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 2rem;
  padding: 0 0.75rem;
  border: 1px solid hsl(var(--border));
  border-radius: 999px;
  background: hsl(var(--background));
  font-size: var(--mobi-fs-sm);
  line-height: 1;
  color: hsl(var(--foreground));
  cursor: pointer;
  transition: border-color var(--mobi-dur-fast) var(--mobi-ease-standard), background-color var(--mobi-dur-fast) var(--mobi-ease-standard), color var(--mobi-dur-fast) var(--mobi-ease-standard), transform var(--mobi-dur-fast) var(--mobi-ease-standard);

  &:hover,
  &:focus-visible {
    border-color: hsl(var(--foreground) / 0.6);
    outline: none;
  }

  &:active {
    transform: scale(0.97);
  }

  &--on {
    border-color: hsl(var(--primary));
    background: hsl(var(--primary) / 0.1);
    color: hsl(var(--primary));
    font-weight: 600;

    &:hover,
    &:focus-visible {
      border-color: hsl(var(--primary));
    }
  }
}

.feedback-receipt {
  display: flex;
  gap: 0.875rem;
  padding: 0.5rem 0 0.25rem;

  &__mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 999px;
    background: hsl(var(--primary));
    color: hsl(var(--primary-foreground));
    animation: pop var(--mobi-dur-emphasis) var(--mobi-ease-seal) both;
  }
}

@keyframes pop {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .feedback-tag,
  .feedback-receipt__mark {
    transition: none;
    animation: none;
  }
}
</style>
