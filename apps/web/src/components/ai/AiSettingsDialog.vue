<script setup lang="ts">
import { ChevronDown, Eye, EyeOff } from 'lucide-vue-next'
import { MobiIcon } from '@/components/ui/icon'
import { aiSettingsOpen, ensureAiConsent } from '@/composables/useAiGate'
import { AI_ERROR_TEXT, AiRequestError, chatCompletion } from '@/services/ai/client'
import { clearAiKey, isAiConfigured, loadAiConfig, saveAiConfig } from '@/services/ai/config-store'
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_PROVIDER_ID,
  getProviderPreset,
  normalizeBaseUrl,
  parseBaseUrl,
} from '@/services/ai/provider-presets'
import { toast } from '@/utils/toast'
import './ai-dialog.css'
import './ai-motion.css'

const form = reactive({ ...loadAiConfig() })
const showKey = ref(false)
const testing = ref(false)
const testResult = ref<{ ok: boolean, text: string } | null>(null)

watch(aiSettingsOpen, (open) => {
  if (!open)
    return
  Object.assign(form, loadAiConfig())
  showKey.value = false
  testResult.value = null
}, { immediate: true }) // 对话框按需挂载：挂上时开关已经是 true，要立刻重读一次

const preset = computed(() => getProviderPreset(form.providerId))
const modelPlaceholder = computed(() => preset.value
  ? `例如 ${preset.value.modelExample}（以服务商控制台为准）`
  : `填写服务商提供的模型名`)
const urlProblem = computed(() => form.baseUrl.trim() && !parseBaseUrl(form.baseUrl)
  ? `地址要以 https:// 开头（本机的服务可以用 http://localhost）`
  : ``)

function onProviderChange() {
  const next = getProviderPreset(form.providerId)
  if (next)
    form.baseUrl = next.baseUrl
  testResult.value = null
}

function resolvedProviderId() {
  const matched = AI_PROVIDER_PRESETS.find(item => item.baseUrl === normalizeBaseUrl(form.baseUrl))
  return matched?.id ?? CUSTOM_PROVIDER_ID
}

function currentConfig() {
  return {
    providerId: resolvedProviderId(),
    baseUrl: normalizeBaseUrl(form.baseUrl),
    apiKey: form.apiKey.trim(),
    model: form.model.trim(),
  }
}

function save() {
  const config = currentConfig()
  if (!saveAiConfig(config)) {
    toast.error(`没能保存：浏览器不允许写入本地存储。`)
    return
  }
  toast.success(isAiConfigured(config) ? `AI 设置已保存。` : `已保存，但还缺地址、Key 或模型名，用到 AI 时会再提示。`)
  aiSettingsOpen.value = false
}

function removeKey() {
  form.apiKey = ``
  clearAiKey()
  testResult.value = null
  toast.success(`已清除这台电脑上保存的 Key。`)
}

async function testConnection() {
  const config = currentConfig()
  if (!isAiConfigured(config)) {
    testResult.value = { ok: false, text: `请先把地址、Key 和模型名填完整。` }
    return
  }
  const host = parseBaseUrl(config.baseUrl)!.host
  testing.value = true
  testResult.value = null
  try {
    if (!await ensureAiConsent(host, preset.value?.name ?? host))
      return
    await chatCompletion({ config, messages: [{ role: `user`, content: `只回复两个字母：ok` }], timeoutMs: 30_000 })
    testResult.value = { ok: true, text: `连接成功，浏览器可以直接访问这个服务商。` }
  }
  catch (error) {
    testResult.value = { ok: false, text: error instanceof AiRequestError ? error.message : AI_ERROR_TEXT.network }
  }
  finally {
    testing.value = false
  }
}
</script>

<template>
  <Dialog :open="aiSettingsOpen" @update:open="(open: boolean) => (aiSettingsOpen = open)">
    <!-- 设置和首次确认常从改写面板里打开：Teleport 的内容按各自第一次挂载的先后落在 body 里，同为 z-200 时可能被面板盖住，所以这两个弹窗整体高一档 -->
    <DialogContent class="ai-dialog z-210 max-w-lg" overlay-class="z-210" data-ai-settings>
      <DialogHeader>
        <DialogTitle class="ai-dialog__title">
          AI 设置
        </DialogTitle>
        <DialogDescription class="ai-dialog__lead">
          自带 Key：请求由你的浏览器直接发给服务商，不经过墨笔的服务器；Key 只保存在这台电脑的浏览器里。
        </DialogDescription>
      </DialogHeader>

      <div class="grid gap-4">
        <div class="grid gap-1.5">
          <Label for="ai-provider" class="ai-label">服务商</Label>
          <div class="ai-select">
            <select
              id="ai-provider"
              v-model="form.providerId"
              data-ai-provider
              @change="onProviderChange"
            >
              <option v-for="item in AI_PROVIDER_PRESETS" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
              <option :value="CUSTOM_PROVIDER_ID">
                自定义（OpenAI 兼容）
              </option>
            </select>
            <MobiIcon :icon="ChevronDown" :size="16" />
          </div>
          <p v-if="preset?.note" class="text-sm leading-relaxed text-mobi-t2">
            {{ preset.note }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="ai-base-url" class="ai-label">Base URL</Label>
          <Input id="ai-base-url" v-model="form.baseUrl" placeholder="https://api.example.com/v1" data-ai-base-url />
          <p v-if="urlProblem" class="ai-status" data-ok="false">
            {{ urlProblem }}
          </p>
        </div>

        <div class="grid gap-1.5">
          <Label for="ai-api-key" class="ai-label">API Key</Label>
          <div class="flex gap-2">
            <Input
              id="ai-api-key"
              v-model="form.apiKey"
              :type="showKey ? 'text' : 'password'"
              autocomplete="off"
              spellcheck="false"
              placeholder="sk-…"
              data-ai-api-key
            />
            <Button type="button" variant="ghost" size="icon" class="ai-icon-btn" :aria-label="showKey ? '隐藏 Key' : '显示 Key'" @click="showKey = !showKey">
              <MobiIcon v-if="showKey" :icon="EyeOff" />
              <MobiIcon v-else :icon="Eye" />
            </Button>
          </div>
        </div>

        <div class="grid gap-1.5">
          <Label for="ai-model" class="ai-label">模型名</Label>
          <Input id="ai-model" v-model="form.model" :placeholder="modelPlaceholder" data-ai-model />
        </div>

        <div class="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" class="shrink-0 rounded-full" :disabled="testing" data-ai-test @click="testConnection">
            {{ testing ? '测试中…' : '测试连接' }}
          </Button>
          <Transition name="ai-swap" mode="out-in">
            <p
              v-if="testResult"
              :key="testResult.text"
              class="ai-status"
              :data-ok="testResult.ok"
              data-ai-test-result
            >
              {{ testResult.text }}
            </p>
          </Transition>
        </div>
      </div>

      <DialogFooter class="gap-2 sm:justify-between">
        <Button type="button" variant="ghost" class="rounded-full text-mobi-t2" @click="removeKey">
          清除 Key
        </Button>
        <div class="flex gap-2">
          <Button type="button" variant="outline" class="rounded-full" @click="aiSettingsOpen = false">
            取消
          </Button>
          <Button type="button" class="ai-btn-primary rounded-full px-5" data-ai-save @click="save">
            保存
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
