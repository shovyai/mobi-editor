import type { AiConfig } from './config-store'
import { chatCompletionsUrl, parseBaseUrl } from './provider-presets'

export interface ChatMessage {
  role: `system` | `user` | `assistant`
  content: string
}

export type AiErrorKind
  = | `not-configured` | `auth` | `quota` | `not-found` | `bad-request`
    | `server` | `timeout` | `network` | `bad-output` | `aborted`

export const AI_ERROR_TEXT: Record<AiErrorKind, string> = {
  'not-configured': `还没有配置好 AI 服务商。`,
  'auth': `Key 无效或没有权限，请检查 API Key 和所选服务商是否对应。`,
  'quota': `额度不足或请求太频繁，请稍后再试，或到服务商控制台查看余额。`,
  'not-found': `找不到接口，请检查 Base URL 和模型名是否写对。`,
  'bad-request': `服务商拒绝了这次请求，可能是模型名不对，或内容太长。`,
  'server': `服务商暂时出错，请稍后再试。`,
  'timeout': `等待太久没有响应，请重试，或换一个更快的模型。`,
  'network': `连不上服务商。可能是网络问题、地址写错，或该服务商不允许浏览器直接访问。`,
  'bad-output': `服务商返回的内容无法使用，请重试。`,
  'aborted': `已取消。`,
}

export const AI_TIMEOUT_MS = 90_000

/** AI 排版一次请求最多发出的正文字数，超过就让用户缩小范围，不做自动分批。AI 改写不受它限制：改写按批发送，总量另有 REWRITE_TOTAL_LIMIT */
export const AI_MAX_INPUT_CHARS = 15000

export class AiRequestError extends Error {
  readonly kind: AiErrorKind
  readonly status?: number

  constructor(kind: AiErrorKind, status?: number) {
    super(AI_ERROR_TEXT[kind])
    this.name = `AiRequestError`
    this.kind = kind
    this.status = status
  }
}

export function classifyStatus(status: number): AiErrorKind {
  if (status === 401 || status === 403)
    return `auth`
  if (status === 402 || status === 429)
    return `quota`
  if (status === 404)
    return `not-found`
  if (status >= 500)
    return `server`
  return `bad-request`
}

export interface RequestOptions {
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}

export interface ChatCompletionOptions extends RequestOptions {
  config: AiConfig
  messages: ChatMessage[]
  timeoutMs?: number
}

/**
 * 非流式 chat/completions。错误一律包成 AiRequestError，
 * 错误信息只用固定文案，不带服务商返回的正文，也不带 key。
 */
export async function chatCompletion(options: ChatCompletionOptions): Promise<string> {
  const { config, messages } = options
  if (!config.apiKey.trim() || !config.model.trim() || !parseBaseUrl(config.baseUrl))
    throw new AiRequestError(`not-configured`)

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs ?? AI_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener(`abort`, onAbort, { once: true })
  if (options.signal?.aborted)
    controller.abort()

  const abortKind = (): AiErrorKind | null => {
    if (timedOut)
      return `timeout`
    if (controller.signal.aborted)
      return `aborted`
    return null
  }

  try {
    const response = await (options.fetchImpl ?? fetch)(chatCompletionsUrl(config.baseUrl), {
      method: `POST`,
      headers: {
        'content-type': `application/json`,
        'authorization': `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({ model: config.model.trim(), messages }),
      signal: controller.signal,
      credentials: `omit`,
      referrerPolicy: `no-referrer`,
    })
    if (!response.ok)
      throw new AiRequestError(classifyStatus(response.status), response.status)
    let body: unknown
    try {
      body = await response.json()
    }
    catch {
      throw new AiRequestError(abortKind() ?? `bad-output`)
    }
    const content = (body as { choices?: Array<{ message?: { content?: unknown } }> } | null)?.choices?.[0]?.message?.content
    if (typeof content !== `string` || !content.trim())
      throw new AiRequestError(`bad-output`)
    return content
  }
  catch (error) {
    if (error instanceof AiRequestError)
      throw error
    throw new AiRequestError(abortKind() ?? `network`)
  }
  finally {
    clearTimeout(timer)
    options.signal?.removeEventListener(`abort`, onAbort)
  }
}
