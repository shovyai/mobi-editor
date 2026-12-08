import { AI_PROVIDER_PRESETS, parseBaseUrl } from './provider-presets'

export const AI_CONFIG_KEY = `MOBI__ai_config`
export const AI_CONSENT_KEY = `MOBI__ai_consented_hosts`

export interface AiConfig {
  providerId: string
  baseUrl: string
  apiKey: string
  model: string
}

function emptyConfig(): AiConfig {
  return { providerId: AI_PROVIDER_PRESETS[0].id, baseUrl: AI_PROVIDER_PRESETS[0].baseUrl, apiKey: ``, model: `` }
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  }
  catch {
    return null
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  }
  catch {
    return false
  }
}

export function loadAiConfig(): AiConfig {
  const base = emptyConfig()
  const stored = readJson(AI_CONFIG_KEY)
  if (!stored || typeof stored !== `object`)
    return base
  const record = stored as Record<string, unknown>
  const pick = (key: keyof AiConfig) => (typeof record[key] === `string` ? (record[key] as string) : base[key])
  return { providerId: pick(`providerId`), baseUrl: pick(`baseUrl`), apiKey: pick(`apiKey`), model: pick(`model`) }
}

export function saveAiConfig(config: AiConfig) {
  return writeJson(AI_CONFIG_KEY, config)
}

export function clearAiKey() {
  return saveAiConfig({ ...loadAiConfig(), apiKey: `` })
}

export function isAiConfigured(config: AiConfig) {
  return config.apiKey.trim().length > 0 && config.model.trim().length > 0 && parseBaseUrl(config.baseUrl) !== null
}

function consentedHosts(): string[] {
  const stored = readJson(AI_CONSENT_KEY)
  return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === `string`) : []
}

export function hasConsent(host: string) {
  return consentedHosts().includes(host)
}

export function rememberConsent(host: string) {
  const hosts = consentedHosts()
  if (!hosts.includes(host))
    writeJson(AI_CONSENT_KEY, [...hosts, host])
}

export const AI_PRESETS_KEY = `MOBI__ai_presets`
export const PRESET_NAME_MAX = 12
export const PRESET_PROMPT_MAX = 500

export interface CustomPreset {
  id: string
  name: string
  prompt: string
}

function cleanPreset(item: unknown): CustomPreset | null {
  if (!item || typeof item !== `object`)
    return null
  const record = item as Record<string, unknown>
  const id = typeof record.id === `string` ? record.id : ``
  const name = typeof record.name === `string` ? record.name.trim().slice(0, PRESET_NAME_MAX) : ``
  const prompt = typeof record.prompt === `string` ? record.prompt.trim().slice(0, PRESET_PROMPT_MAX) : ``
  return id.startsWith(`custom-`) && name && prompt ? { id, name, prompt } : null
}

export function loadCustomPresets(): CustomPreset[] {
  const stored = readJson(AI_PRESETS_KEY)
  if (!Array.isArray(stored))
    return []
  const seen = new Set<string>()
  const result: CustomPreset[] = []
  for (const item of stored) {
    const preset = cleanPreset(item)
    if (preset && !seen.has(preset.id)) {
      seen.add(preset.id)
      result.push(preset)
    }
  }
  return result
}

export function saveCustomPresets(presets: CustomPreset[]) {
  return writeJson(AI_PRESETS_KEY, presets.map(cleanPreset).filter(Boolean))
}
