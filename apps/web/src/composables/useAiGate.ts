import type { AiConfig } from '@/services/ai/config-store'
import { ref, shallowRef } from 'vue'
import { hasConsent, isAiConfigured, loadAiConfig, rememberConsent } from '@/services/ai/config-store'
import { getProviderPreset, providerHost } from '@/services/ai/provider-presets'
import { toast } from '@/utils/toast'

/** 设置弹窗是否打开 */
export const aiSettingsOpen = ref(false)
/** 首次使用确认：有值时弹窗打开 */
export const aiConsentRequest = shallowRef<{ host: string, name: string } | null>(null)
/** 排版弹窗是否打开 */
export const aiLayoutOpen = ref(false)

export type AiRewriteIntent = `fresh` | `regenerate` | `continue`
/** 改写面板：有值时打开；值决定确认按钮做什么（开始改写 / 换一版 / 在此基础上继续） */
export const aiRewriteIntent = ref<AiRewriteIntent | null>(null)

let resolveConsent: ((ok: boolean) => void) | null = null

export function providerDisplayName(config: AiConfig) {
  return getProviderPreset(config.providerId)?.name ?? providerHost(config.baseUrl) ?? `自定义服务商`
}

export function settleAiConsent(ok: boolean) {
  const resolve = resolveConsent
  resolveConsent = null
  aiConsentRequest.value = null
  resolve?.(ok)
}

function requestConsent(host: string, name: string) {
  settleAiConsent(false)
  aiConsentRequest.value = { host, name }
  return new Promise<boolean>((resolve) => {
    resolveConsent = resolve
  })
}

/** 这个域名没确认过就弹首次提示；同意后记住。设置弹窗的「测试连接」也走这里 */
export async function ensureAiConsent(host: string, name: string): Promise<boolean> {
  if (hasConsent(host))
    return true
  if (!await requestConsent(host, name))
    return false
  rememberConsent(host)
  return true
}

/** 每次发请求前调用：没配好就打开设置，没确认过就弹首次提示；返回可用的配置，否则返回 null */
export async function ensureAiReady(): Promise<AiConfig | null> {
  const config = loadAiConfig()
  if (!isAiConfigured(config)) {
    aiSettingsOpen.value = true
    toast.info(`先在「AI 设置」里填好服务商、Key 和模型名。`)
    return null
  }
  const host = providerHost(config.baseUrl)!
  if (!await ensureAiConsent(host, providerDisplayName(config)))
    return null
  return config
}

export function openAiRewrite(intent: AiRewriteIntent = `fresh`) {
  aiRewriteIntent.value = intent
}

/**
 * AI 排版的入口开关。用户实测（真实 DeepSeek，2026-10-12）两轮改进后仍认为排版效果太差，
 * 先下线入口，对话框、选择逻辑和测试都保留；效果验证过再把它改回 true
 */
export const AI_LAYOUT_ENABLED = false

export function openAiLayout() {
  aiLayoutOpen.value = true
}

export function openAiSettings() {
  aiSettingsOpen.value = true
}
