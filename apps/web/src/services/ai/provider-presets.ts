export interface AiProviderPreset {
  id: string
  name: string
  baseUrl: string
  /** 输入框里的灰色示例。模型名更新很快，不做默认值，以服务商控制台为准 */
  modelExample: string
  note?: string
}

export const CUSTOM_PROVIDER_ID = `custom`

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  { id: `deepseek`, name: `DeepSeek`, baseUrl: `https://api.deepseek.com`, modelExample: `deepseek-flash` },
  { id: `kimi`, name: `Kimi（月之暗面）`, baseUrl: `https://api.moonshot.cn/v1`, modelExample: `kimi-k3` },
  {
    id: `qwen`,
    name: `通义千问（百炼）`,
    baseUrl: `https://dashscope.aliyuncs.com/compatible-mode/v1`,
    modelExample: `qwen-plus`,
    note: `百炼推荐改用业务空间专属地址（https://业务空间ID.cn-beijing.maas.aliyuncs.com/compatible-mode/v1）。专属地址没有测过浏览器直连，要用请选「自定义」后自己填写。`,
  },
  { id: `zhipu`, name: `智谱 GLM`, baseUrl: `https://open.bigmodel.cn/api/paas/v4`, modelExample: `glm-5.3` },
  {
    id: `openai`,
    name: `OpenAI`,
    baseUrl: `https://api.openai.com/v1`,
    modelExample: `gpt-6-luna`,
    note: `国内网络可能需要自备可用的访问环境。`,
  },
]

export function getProviderPreset(id: string) {
  return AI_PROVIDER_PRESETS.find(item => item.id === id)
}

export function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/u, ``)
}

/** 只接受 https，或本机的 http（本地模型服务）；带账号密码的地址一律拒绝 */
export function parseBaseUrl(value: string): URL | null {
  let url: URL
  try {
    url = new URL(normalizeBaseUrl(value))
  }
  catch {
    return null
  }
  if (url.username || url.password)
    return null
  const local = [`localhost`, `127.0.0.1`, `[::1]`].includes(url.hostname)
  if (url.protocol === `https:` || (url.protocol === `http:` && local))
    return url
  return null
}

export function providerHost(baseUrl: string) {
  return parseBaseUrl(baseUrl)?.host ?? null
}

export function chatCompletionsUrl(baseUrl: string) {
  return `${normalizeBaseUrl(baseUrl)}/chat/completions`
}
