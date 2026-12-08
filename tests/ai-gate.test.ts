import { beforeEach, describe, expect, it, vi } from 'vitest'

const toastInfo = vi.hoisted(() => vi.fn())
vi.mock(`@/utils/toast`, () => ({ toast: { info: toastInfo, error: vi.fn(), success: vi.fn() } }))

const { aiConsentRequest, aiSettingsOpen, ensureAiReady, settleAiConsent } = await import(`@/composables/useAiGate`)
const { hasConsent, saveAiConfig } = await import(`@/services/ai/config-store`)

const ready = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }

beforeEach(() => {
  localStorage.clear()
  aiSettingsOpen.value = false
  settleAiConsent(false)
  toastInfo.mockClear()
})

describe(`ensureAiReady`, () => {
  it(`没配好：打开设置、提示一句，返回 null`, async () => {
    expect(await ensureAiReady()).toBeNull()
    expect(aiSettingsOpen.value).toBe(true)
    expect(toastInfo).toHaveBeenCalledOnce()
  })

  it(`配好但没确认过：弹首次提示；同意后返回配置并记住域名，下次不再弹`, async () => {
    saveAiConfig(ready)
    const pending = ensureAiReady()
    expect(aiConsentRequest.value).toMatchObject({ host: `api.deepseek.com`, name: `DeepSeek` })
    settleAiConsent(true)
    expect(await pending).toEqual(ready)
    expect(hasConsent(`api.deepseek.com`)).toBe(true)
    expect(aiConsentRequest.value).toBeNull()
    expect(await ensureAiReady()).toEqual(ready)
    expect(aiConsentRequest.value).toBeNull()
  })

  it(`拒绝后返回 null，不记住`, async () => {
    saveAiConfig(ready)
    const pending = ensureAiReady()
    settleAiConsent(false)
    expect(await pending).toBeNull()
    expect(hasConsent(`api.deepseek.com`)).toBe(false)
  })

  it(`换到新域名要重新确认`, async () => {
    saveAiConfig(ready)
    const first = ensureAiReady()
    settleAiConsent(true)
    await first
    saveAiConfig({ ...ready, providerId: `kimi`, baseUrl: `https://api.moonshot.cn/v1` })
    const second = ensureAiReady()
    expect(aiConsentRequest.value).toMatchObject({ host: `api.moonshot.cn` })
    settleAiConsent(true)
    await second
    expect(hasConsent(`api.moonshot.cn`)).toBe(true)
  })
})
