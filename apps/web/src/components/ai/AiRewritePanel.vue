<script setup lang="ts">
import { Check, Loader2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { aiRewriteIntent, aiSettingsOpen, openAiSettings, providerDisplayName } from '@/composables/useAiGate'
import { useAiRewrite } from '@/composables/useAiRewrite'
import { vSlidingThumb } from '@/directives/sliding-thumb'
import { isAiConfigured, loadAiConfig } from '@/services/ai/config-store'
import { providerHost } from '@/services/ai/provider-presets'
import { INTENSITY_OPTIONS, LENGTH_OPTIONS, resolvePreset } from '@/services/ai/rewrite-presets'
import { resolveFadeOut, resolveProgressScale } from '@/utils/ai/ai-motion'
import { playPanelSwap, prefersReducedMotion } from '@/utils/motion'
import { resolvePanelMotion } from '@/utils/panel-motion'
import AiPresetManager from './AiPresetManager.vue'
import './ai-dialog.css'
import './ai-motion.css'
import './ai-panel.css'

const ai = useAiRewrite()
const open = computed(() => aiRewriteIntent.value !== null)
const intent = computed(() => aiRewriteIntent.value ?? `fresh`)
const managing = ref(false)
const scopeText = ref(``)
const preset = computed(() => resolvePreset(ai.settings.value.presetId, ai.presets.value))
// 继续、换一版沿用会话里记下的改写方式（useAiRewrite 的 wholeFor），设置里的 mode 不起作用，所以这两种意图下不让改
const modeLocked = computed(() => intent.value !== `fresh`)
// 「只纠错」只能逐段：界面显示逐段，但不改用户存下的 mode，换回别的预设后恢复原来的选择
// 继续、换一版沿用会话实际用的方式，不看设置里的开关
const effectiveMode = computed(() => {
  if (preset.value.proofreadOnly)
    return `segment`
  return (modeLocked.value && ai.sessionMode.value) || ai.settings.value.mode
})

const MODES = [
  { id: `whole`, label: `整篇重写`, hint: `把整篇当作一个整体重写：可以补标题、加段落、调结构，更像一次真正的改稿。` },
  { id: `segment`, label: `逐段优化`, hint: `只改措辞，段落一一对应，结构不动，更稳妥。` },
] as const

const TITLES = { fresh: `AI 改写`, regenerate: `换一版`, continue: `在此基础上继续` } as const
const ACTIONS = { fresh: `开始改写`, regenerate: `换一版`, continue: `继续改写` } as const

watch(open, (isOpen) => {
  if (isOpen) {
    scopeText.value = ai.describeScope(intent.value)
    managing.value = false
    ai.clearMessages()
  }
}, { immediate: true }) // 面板按需挂载：挂上时意图已经有值，要立刻算一次

const progressText = computed(() => {
  const { done, total } = ai.progress.value
  return total ? `已完成 ${done}/${total} 批` : `正在发送…`
})

const progressScale = computed(() => resolveProgressScale(ai.progress.value.done, ai.progress.value.total))

// 「允许补充细节」随整篇 / 逐段切换出现和收起：出现走面板切换的入场，收起用退出时长淡出
function detailEnter(el: Element, done: () => void) {
  playPanelSwap(el, resolvePanelMotion(0, 1, { reducedMotion: prefersReducedMotion() }))
  done()
}

function detailLeave(el: Element, done: () => void) {
  if (typeof el.animate !== `function`) {
    done()
    return
  }
  const { duration, easing } = resolveFadeOut({ reducedMotion: prefersReducedMotion() })
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing, fill: `forwards` }).finished.then(() => done(), () => done())
}

const target = computed(() => {
  // 设置弹窗关闭后要刷新「发送给谁」
  void aiSettingsOpen.value
  void open.value
  const config = loadAiConfig()
  return isAiConfigured(config) ? { host: providerHost(config.baseUrl) ?? ``, name: providerDisplayName(config) } : null
})
</script>

<template>
  <!-- 用户主动关闭（叉、Esc、点遮罩）才取消请求；改写成功后程序把意图设为 null 关闭面板，不走这里 -->
  <Dialog :open="open" @update:open="(value: boolean) => { if (!value) { ai.cancel(); aiRewriteIntent = null } }">
    <!-- 打开时焦点落在面板本身：第一个分段按钮自动聚焦会亮一圈朱砂描边，和「朱砂只给开始改写」冲突 -->
    <DialogContent class="ai-dialog ai-panel flex max-h-[min(88vh,720px)] max-w-xl flex-col" data-ai-rewrite @open-auto-focus.prevent="(event: Event) => (event.currentTarget as HTMLElement | null)?.focus()">
      <DialogHeader>
        <DialogTitle class="ai-dialog__title">
          {{ TITLES[intent] }}
        </DialogTitle>
        <DialogDescription class="ai-dialog__lead ai-panel__lead" :title="`范围：${scopeText}。AI 会直接改写正文，改过的句子会标出来；悬停（手机上点一下）能看到原句并还原。`">
          范围：{{ scopeText }}，改动处会标出来
        </DialogDescription>
      </DialogHeader>

      <div class="ai-panel__body">
        <section class="ai-group" data-ai-mode-section>
          <p class="ai-label">
            改写方式
          </p>
          <div v-sliding-thumb class="ai-seg" role="group" aria-label="改写方式">
            <button
              v-for="item in MODES"
              :key="item.id"
              type="button"
              :class="{ 'is-on': effectiveMode === item.id }"
              :aria-pressed="effectiveMode === item.id"
              :disabled="modeLocked || (item.id === 'whole' && preset.proofreadOnly)"
              :data-ai-mode="item.id"
              @click="ai.settings.value.mode = item.id"
            >
              {{ item.label }}
            </button>
          </div>
          <p class="ai-group__note" data-ai-mode-hint>
            {{ MODES.find(item => item.id === effectiveMode)?.hint }}
            <template v-if="modeLocked">
              这次沿用上一轮的改写方式。
            </template>
            <template v-if="preset.proofreadOnly">
              「只纠错」只能逐段优化。
            </template>
          </p>
          <Transition :css="false" @enter="detailEnter" @leave="detailLeave">
            <label v-if="effectiveMode === 'whole'" class="ai-check">
              <input v-model="ai.settings.value.allowDetail" type="checkbox" data-ai-allow-detail>
              <span>
                允许补充细节、例子（需要你审阅）
                <small>关掉后只重组结构和表达，不加新事实。</small>
              </span>
            </label>
          </Transition>
        </section>

        <section class="ai-group">
          <p class="ai-label">
            风格
          </p>
          <div class="ai-presets" role="group" aria-label="风格">
            <button
              v-for="item in ai.presets.value"
              :key="item.id"
              type="button"
              class="ai-preset"
              :class="{ 'is-on': ai.settings.value.presetId === item.id }"
              :aria-pressed="ai.settings.value.presetId === item.id"
              :title="item.prompt"
              :data-ai-preset="item.id"
              @click="ai.settings.value.presetId = item.id"
            >
              <span class="ai-preset__name">{{ item.name }}</span>
              <span class="ai-preset__sum">{{ item.prompt }}</span>
              <span class="ai-preset__badge" aria-hidden="true">
                <MobiIcon :icon="Check" :size="14" />
              </span>
            </button>
          </div>
          <button type="button" class="ai-link" data-ai-preset-manage @click="managing = !managing">
            {{ managing ? '收起' : '我的预设…' }}
          </button>
          <AiPresetManager v-if="managing" />
        </section>

        <div class="ai-pair">
          <section class="ai-group" :class="{ 'is-muted': preset.proofreadOnly }">
            <p class="ai-label">
              力度
            </p>
            <div v-sliding-thumb class="ai-seg" role="group" aria-label="力度">
              <button
                v-for="item in INTENSITY_OPTIONS"
                :key="item.id"
                type="button"
                :class="{ 'is-on': ai.settings.value.intensity === item.id }"
                :aria-pressed="ai.settings.value.intensity === item.id"
                :disabled="preset.proofreadOnly"
                :data-ai-intensity="item.id"
                @click="ai.settings.value.intensity = item.id"
              >
                {{ item.label }}
              </button>
            </div>
          </section>

          <section class="ai-group" :class="{ 'is-muted': preset.proofreadOnly }">
            <p class="ai-label">
              篇幅
            </p>
            <div v-sliding-thumb class="ai-seg" role="group" aria-label="篇幅">
              <button
                v-for="item in LENGTH_OPTIONS"
                :key="item.id"
                type="button"
                :class="{ 'is-on': ai.settings.value.length === item.id }"
                :aria-pressed="ai.settings.value.length === item.id"
                :disabled="preset.proofreadOnly"
                :data-ai-length="item.id"
                @click="ai.settings.value.length = item.id"
              >
                {{ item.label }}
              </button>
            </div>
          </section>
        </div>

        <section class="ai-group">
          <Label for="ai-rewrite-extra" class="ai-label">
            本次补充要求<small>可选，只对这一次有效</small>
          </Label>
          <Textarea
            id="ai-rewrite-extra"
            v-model="ai.settings.value.extra"
            maxlength="200"
            rows="2"
            placeholder="比如：保留所有数字；面向刚入行的读者"
            data-ai-rewrite-extra
          />
        </section>

        <Transition name="ai-swap">
          <p v-if="ai.errorText.value" class="ai-alert" role="alert" data-ai-error>
            {{ ai.errorText.value }}
          </p>
        </Transition>
        <Transition name="ai-swap">
          <p v-if="ai.notice.value" class="ai-notice" aria-live="polite" data-ai-notice>
            {{ ai.notice.value }}
          </p>
        </Transition>
      </div>

      <div v-if="ai.busy.value" class="ai-progress" aria-hidden="true" data-ai-progress-bar>
        <span :style="{ transform: `scaleX(${progressScale})` }" />
      </div>

      <DialogFooter class="items-center gap-2 sm:justify-between">
        <p class="ai-panel__send" data-ai-send-line>
          <template v-if="target">
            将发送 → {{ target.name === target.host ? target.host : `${target.name}（${target.host}）` }}
          </template>
          <template v-else>
            还没有配置 AI 服务商。
            <button type="button" @click="openAiSettings()">
              去设置
            </button>
          </template>
        </p>
        <div class="flex items-center gap-2">
          <template v-if="ai.busy.value">
            <span class="ai-panel__progress-text" aria-live="polite" data-ai-progress>{{ progressText }}</span>
            <Button type="button" variant="outline" class="rounded-full" @click="ai.cancel()">
              取消
            </Button>
          </template>
          <Button type="button" class="ai-btn-primary rounded-full px-5" :disabled="ai.busy.value" data-ai-rewrite-run @click="ai.start(intent)">
            <MobiIcon v-if="ai.busy.value" :icon="Loader2" class="mr-1 animate-spin" />
            {{ ACTIONS[intent] }}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
