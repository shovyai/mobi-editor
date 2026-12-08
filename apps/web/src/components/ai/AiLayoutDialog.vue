<script setup lang="ts">
import { Loader2 } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { aiLayoutOpen, aiSettingsOpen, openAiSettings, providerDisplayName } from '@/composables/useAiGate'
import { LAYOUT_STAGE_TEXT, profileChips as toProfileChips, useAiLayout } from '@/composables/useAiLayout'
import { isAiConfigured, loadAiConfig } from '@/services/ai/config-store'
import { providerHost } from '@/services/ai/provider-presets'
import { vListEnter } from './list-enter'
import './ai-motion.css'

const ai = useAiLayout()

watch(aiLayoutOpen, (open) => {
  if (open)
    ai.refreshOnOpen()
  else
    ai.cancel()
}, { immediate: true }) // 对话框按需挂载：挂上时开关已经是 true；cancel 只是 abort，空闲时调用无副作用

const PROFILE_HINT = `AI 识别出的文章风格，用来筛选主题和板块`

// 画像只读：文章类型、话题、气质、情绪、密度，有倾向时再加冷暖、鲜明度、明暗偏好
const profileChips = computed(() => {
  const profile = ai.profile.value
  return profile ? toProfileChips(profile) : []
})

// 刚进入加载、阶段还没回调的一瞬，按第一步显示
const stageText = computed(() => LAYOUT_STAGE_TEXT[ai.stage.value === `idle` ? `profile` : ai.stage.value])

const target = computed(() => {
  void aiSettingsOpen.value
  void aiLayoutOpen.value
  const config = loadAiConfig()
  return isAiConfigured(config) ? { host: providerHost(config.baseUrl) ?? ``, name: providerDisplayName(config) } : null
})

async function onApply() {
  if (await ai.apply())
    aiLayoutOpen.value = false
}
</script>

<template>
  <Dialog :open="aiLayoutOpen" @update:open="(value: boolean) => (aiLayoutOpen = value)">
    <DialogContent class="flex h-[min(88vh,760px)] max-w-4xl flex-col gap-3 sm:max-w-4xl" data-ai-layout>
      <DialogHeader>
        <DialogTitle>AI 排版</DialogTitle>
        <DialogDescription class="leading-relaxed">
          AI 通读全文，按文章风格选定主题，再挑出值得突出的标题、引用、列表和卡片，套用墨笔现有的板块。它只做版式，不会改你的文字；先预览，确认后才写入正文。
        </DialogDescription>
      </DialogHeader>

      <div class="min-h-0 flex-1 overflow-auto">
        <Transition name="ai-swap" mode="out-in">
          <div v-if="ai.phase.value === 'idle'" key="idle" class="grid gap-3 py-2">
            <p class="text-sm text-muted-foreground">
              一级标题、代码块、表格、图片、含链接的段落和已有的板块不会被改动。
            </p>
            <div>
              <Button type="button" data-ai-layout-generate @click="ai.generate()">
                生成排版方案
              </Button>
            </div>
          </div>

          <div v-else-if="ai.phase.value === 'loading'" key="loading" class="flex items-center gap-2 py-6 text-sm" data-ai-layout-loading>
            <MobiIcon :icon="Loader2" class="animate-spin" />
            <span data-ai-layout-stage>{{ stageText }}</span>
            <Button type="button" size="sm" variant="outline" class="ml-2" @click="ai.cancel()">
              取消
            </Button>
          </div>

          <div v-else-if="ai.phase.value === 'error'" key="error" class="grid gap-3 py-2">
            <p class="rounded-md bg-mobi-danger-soft p-2 text-sm text-mobi-danger" data-ai-error>
              {{ ai.errorText.value }}
            </p>
            <div>
              <Button type="button" variant="outline" @click="ai.generate()">
                重试
              </Button>
            </div>
          </div>

          <div v-else-if="ai.plan.value" :key="`plan${ai.resultVersion.value}`" v-list-enter class="grid gap-3 py-2">
            <div
              v-if="profileChips.length"
              class="flex flex-wrap items-center gap-1.5"
              role="group"
              :aria-label="`文章画像：${PROFILE_HINT}`"
              data-ai-layout-profile
            >
              <span class="text-sm text-muted-foreground" :title="PROFILE_HINT">文章画像</span>
              <span
                v-for="chip in profileChips"
                :key="chip.key"
                class="rounded-full bg-mobi-press px-2 py-0.5 text-xs"
                :title="PROFILE_HINT"
                data-ai-layout-chip
              >{{ chip.text }}</span>
            </div>

            <label v-if="ai.plan.value.theme" class="flex items-start gap-2 rounded-lg border border-mobi-line p-3" data-ai-layout-theme>
              <input v-model="ai.themeOn.value" type="checkbox" class="mt-1">
              <span class="text-sm leading-relaxed">
                主题：{{ ai.themeLabel.value }}（代码按标签选定）
                <span
                  v-if="ai.themeColor.value"
                  class="ml-1 inline-block size-2.5 rounded-full align-baseline ring-1 ring-mobi-line"
                  :style="{ backgroundColor: ai.themeColor.value }"
                  aria-hidden="true"
                  data-ai-layout-theme-dot
                />
                <span v-if="ai.plan.value.theme.reason" class="block text-sm text-muted-foreground" data-ai-layout-theme-reason>{{ ai.plan.value.theme.reason }}</span>
                <span class="block text-sm text-muted-foreground">勾选后写入正文时同时把主题换成它；撤销只还原正文，主题要到主题库里换回去。</span>
              </span>
            </label>

            <p v-if="!ai.rows.value.length" class="text-sm text-muted-foreground">
              AI 这次没有给出可用的板块。
            </p>

            <div
              v-for="row in ai.rows.value"
              :key="row.key"
              class="ai-row grid gap-2 rounded-lg border border-mobi-line p-3"
              :data-status="ai.chosen.value.includes(row.key) ? 'accepted' : 'rejected'"
              data-ai-layout-row
            >
              <label class="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" :checked="ai.chosen.value.includes(row.key)" @change="ai.toggle(row.key)">
                {{ row.block.type === 'divider' ? '插入分隔线' : '套用' }}「{{ row.presetName }}」
              </label>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <p class="mb-1 text-sm text-muted-foreground">
                    原文
                  </p>
                  <p class="whitespace-pre-wrap text-sm leading-relaxed">
                    {{ row.before }}
                  </p>
                </div>
                <div>
                  <p class="mb-1 text-sm text-muted-foreground">
                    效果
                  </p>
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <div class="ai-layout-preview" v-html="row.previewHtml" />
                </div>
              </div>
            </div>

            <details v-if="ai.rejectedRows.value.length" class="text-sm text-muted-foreground" data-ai-layout-rejected>
              <summary class="cursor-pointer">
                未采用 {{ ai.rejectedRows.value.length }} 条建议
              </summary>
              <ul class="mt-1 list-disc pl-5 text-sm leading-relaxed">
                <li v-for="(item, index) in ai.rejectedRows.value" :key="index">
                  {{ item.label }}：{{ item.reason }}
                </li>
              </ul>
            </details>
            <p class="text-sm text-muted-foreground">
              单元里的 **加粗**、*斜体* 这类标记进了板块会变成纯文字。
            </p>
          </div>
        </Transition>
      </div>

      <DialogFooter class="items-center gap-2 border-t border-mobi-line pt-2 sm:justify-between">
        <p class="text-sm text-muted-foreground" data-ai-send-line>
          <template v-if="target">
            将发送：{{ ai.phase.value === 'idle' ? '全文' : `全文 ${ai.sentChars.value} 字` }} → {{ target.name === target.host ? target.host : `${target.name}（${target.host}）` }}
          </template>
          <template v-else>
            还没有配置 AI 服务商。
            <button type="button" class="underline" @click="openAiSettings()">
              去设置
            </button>
          </template>
        </p>
        <div class="flex gap-2">
          <Button type="button" variant="outline" @click="aiLayoutOpen = false">
            取消
          </Button>
          <Button type="button" :disabled="!ai.canApply.value" data-ai-layout-apply @click="onApply">
            写入正文
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.ai-layout-preview {
  max-width: 100%;
  overflow-x: auto;
  padding: 8px;
  border-radius: 8px;
  background: #fff;
  color: #111;
}
</style>
