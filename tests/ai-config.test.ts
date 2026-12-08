import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AI_CONFIG_KEY,
  clearAiKey,
  hasConsent,
  isAiConfigured,
  loadAiConfig,
  rememberConsent,
  saveAiConfig,
} from '@/services/ai/config-store'
import {
  AI_PROVIDER_PRESETS,
  chatCompletionsUrl,
  getProviderPreset,
  parseBaseUrl,
  providerHost,
} from '@/services/ai/provider-presets'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe(`服务商预设`, () => {
  it(`五家预设，id 唯一，地址合法且没有结尾斜杠`, () => {
    expect(AI_PROVIDER_PRESETS.map(item => item.id)).toEqual([`deepseek`, `kimi`, `qwen`, `zhipu`, `openai`])
    for (const preset of AI_PROVIDER_PRESETS) {
      expect(parseBaseUrl(preset.baseUrl)).not.toBeNull()
      expect(preset.baseUrl.endsWith(`/`)).toBe(false)
      expect(preset.modelExample.length).toBeGreaterThan(0)
    }
    expect(getProviderPreset(`kimi`)?.baseUrl).toBe(`https://api.moonshot.cn/v1`)
    expect(getProviderPreset(`nope`)).toBeUndefined()
  })

  it(`只接受 https，或本机的 http`, () => {
    expect(parseBaseUrl(`https://api.deepseek.com`)).not.toBeNull()
    expect(parseBaseUrl(`  https://api.deepseek.com/  `)).not.toBeNull()
    expect(parseBaseUrl(`http://localhost:11434/v1`)).not.toBeNull()
    expect(parseBaseUrl(`http://127.0.0.1:8080/v1`)).not.toBeNull()
    expect(parseBaseUrl(`http://example.com/v1`)).toBeNull()
    expect(parseBaseUrl(`ftp://example.com`)).toBeNull()
    expect(parseBaseUrl(`不是网址`)).toBeNull()
    expect(parseBaseUrl(`https://user:pw@example.com`)).toBeNull()
  })

  it(`请求地址和域名`, () => {
    expect(chatCompletionsUrl(`https://api.deepseek.com/`)).toBe(`https://api.deepseek.com/chat/completions`)
    expect(chatCompletionsUrl(`https://api.moonshot.cn/v1`)).toBe(`https://api.moonshot.cn/v1/chat/completions`)
    expect(providerHost(`https://api.moonshot.cn/v1`)).toBe(`api.moonshot.cn`)
    expect(providerHost(`坏地址`)).toBeNull()
  })
})

describe(`本机配置`, () => {
  it(`没存过时给出 DeepSeek 的空配置`, () => {
    expect(loadAiConfig()).toEqual({ providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: ``, model: `` })
  })

  it(`存取一圈，只写在一个键里`, () => {
    const config = { providerId: `kimi`, baseUrl: `https://api.moonshot.cn/v1`, apiKey: `sk-test`, model: `m1` }
    expect(saveAiConfig(config)).toBe(true)
    expect(loadAiConfig()).toEqual(config)
    expect(Object.keys(localStorage).filter(key => localStorage.getItem(key)?.includes(`sk-test`))).toEqual([AI_CONFIG_KEY])
  })

  it(`存的内容损坏时回到空配置`, () => {
    localStorage.setItem(AI_CONFIG_KEY, `{坏的`)
    expect(loadAiConfig().apiKey).toBe(``)
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify({ apiKey: 123, model: null }))
    expect(loadAiConfig().apiKey).toBe(``)
  })

  it(`localStorage 写失败时返回 false，读失败时回到空配置`, () => {
    vi.spyOn(Storage.prototype, `setItem`).mockImplementation(() => { throw new Error(`full`) })
    expect(saveAiConfig({ providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `k`, model: `m` })).toBe(false)
    vi.restoreAllMocks()
    vi.spyOn(Storage.prototype, `getItem`).mockImplementation(() => { throw new Error(`blocked`) })
    expect(loadAiConfig().apiKey).toBe(``)
  })

  it(`清除 key 只清 key`, () => {
    saveAiConfig({ providerId: `kimi`, baseUrl: `https://api.moonshot.cn/v1`, apiKey: `sk-test`, model: `m1` })
    clearAiKey()
    expect(loadAiConfig()).toEqual({ providerId: `kimi`, baseUrl: `https://api.moonshot.cn/v1`, apiKey: ``, model: `m1` })
  })

  it(`是否配置齐全：Key、模型名、合法地址缺一不可`, () => {
    const base = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `k`, model: `m` }
    expect(isAiConfigured(base)).toBe(true)
    expect(isAiConfigured({ ...base, apiKey: `  ` })).toBe(false)
    expect(isAiConfigured({ ...base, model: `` })).toBe(false)
    expect(isAiConfigured({ ...base, baseUrl: `坏地址` })).toBe(false)
  })

  it(`首次使用确认按域名记，不重复`, () => {
    expect(hasConsent(`api.deepseek.com`)).toBe(false)
    rememberConsent(`api.deepseek.com`)
    rememberConsent(`api.deepseek.com`)
    expect(hasConsent(`api.deepseek.com`)).toBe(true)
    expect(hasConsent(`api.moonshot.cn`)).toBe(false)
    expect(JSON.parse(localStorage.getItem(`MOBI__ai_consented_hosts`) ?? `[]`)).toEqual([`api.deepseek.com`])
  })
})
