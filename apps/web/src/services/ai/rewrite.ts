import type { RequestOptions } from './client'
import type { AiConfig } from './config-store'
import type { RewriteRequest } from './rewrite-presets'
import { AiRequestError, chatCompletion } from './client'
import { parseRewriteResult } from './rewrite-parse'
import { buildRewriteMessages } from './rewrite-presets'

export const REWRITE_BATCH_CHARS = 2000
const REWRITE_CONCURRENCY = 2
/** 一次改写最多处理的字数 */
export const REWRITE_TOTAL_LIMIT = 40000

/** 按字数把单元分批，返回每批里的序号；单个超长的独占一批 */
export function batchByChars(texts: string[], maxChars: number): number[][] {
  const batches: number[][] = []
  let current: number[] = []
  let size = 0
  texts.forEach((text, index) => {
    if (current.length && size + text.length > maxChars) {
      batches.push(current)
      current = []
      size = 0
    }
    current.push(index)
    size += text.length
  })
  if (current.length)
    batches.push(current)
  return batches
}

export interface RewriteOutcome {
  /** 与输入单元一一对应；该批输出不可用时为 null */
  results: Array<string | null>
  failedBatches: number
  doneBatches: number
  totalBatches: number
  fatal: AiRequestError | null
}

export interface RewriteRequestOptions extends RequestOptions {
  maxBatchChars?: number
  onProgress?: (done: number, total: number) => void
}

export async function requestRewrite(
  config: AiConfig,
  request: Omit<RewriteRequest, `units`> & { units: string[] },
  options: RewriteRequestOptions = {},
): Promise<RewriteOutcome> {
  const batches = batchByChars(request.units, options.maxBatchChars ?? REWRITE_BATCH_CHARS)
  const results: Array<string | null> = request.units.map(() => null)
  let failedBatches = 0
  let doneBatches = 0
  let fatal: AiRequestError | null = null
  const controller = new AbortController()
  const onExternalAbort = () => controller.abort()
  options.signal?.addEventListener(`abort`, onExternalAbort, { once: true })
  if (options.signal?.aborted)
    controller.abort()

  let next = 0
  const worker = async () => {
    while (next < batches.length && !fatal) {
      if (controller.signal.aborted) {
        fatal = new AiRequestError(`aborted`)
        break
      }
      const batch = batches[next]
      next += 1
      const messages = buildRewriteMessages({ ...request, units: batch.map(index => request.units[index]) })
      let raw: string | null = null
      try {
        raw = await chatCompletion({
          config,
          messages,
          signal: controller.signal,
          fetchImpl: options.fetchImpl,
        })
      }
      catch (error) {
        // 内容不可用只算这一批失败；鉴权、额度、网络、取消这类问题记录下来并停下
        if (!(error instanceof AiRequestError && error.kind === `bad-output`)) {
          fatal ??= error instanceof AiRequestError ? error : new AiRequestError(`network`)
          controller.abort()
          continue
        }
        failedBatches += 1
      }
      if (raw !== null) {
        const parsed = parseRewriteResult(raw, batch.length)
        if (parsed)
          batch.forEach((index, position) => { results[index] = parsed[position] })
        else
          failedBatches += 1
      }
      doneBatches += 1
      options.onProgress?.(doneBatches, batches.length)
    }
  }

  try {
    options.onProgress?.(0, batches.length)
    await Promise.all(Array.from({ length: Math.min(REWRITE_CONCURRENCY, batches.length) }, worker))
  }
  finally {
    options.signal?.removeEventListener(`abort`, onExternalAbort)
  }
  return { results, failedBatches, doneBatches, totalBatches: batches.length, fatal }
}
