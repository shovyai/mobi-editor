import type { RequestOptions } from './client'
import type { AiConfig } from './config-store'
import type { RewriteIntensity, RewriteLength, RewritePreset } from './rewrite-presets'
import { acceptWholeChunk } from '@/utils/ai/whole-accept'
import { chunkMasked, unmaskArticle, WHOLE_CHUNK_CHARS } from '@/utils/ai/whole-mask'
import { AiRequestError, chatCompletion } from './client'
import { buildWholeMessages } from './whole-prompts'

const WHOLE_CONCURRENCY = 2
/** 整篇块的输出可达几千字，非流式请求默认的 90 秒可能不够 */
export const WHOLE_TIMEOUT_MS = 180_000

export interface WholeRequest {
  preset: RewritePreset
  intensity: RewriteIntensity
  length: RewriteLength
  allowDetail: boolean
  extra: string
  title: string
  /** maskArticle 返回的遮罩文本、被遮住的原文和占位符前缀 */
  masked: string
  blocks: string[]
  prefix: string
  /** 必须补出一级标题；只对第一块生效 */
  requireTitle: boolean
}

export interface WholeRequestOptions extends RequestOptions {
  maxChunkChars?: number
  /** 单个请求的超时，默认 180 秒 */
  timeoutMs?: number
  onProgress?: (done: number, total: number) => void
}

export interface WholeOutcome {
  /** 拼好的整体新文本（已还原遮罩）；致命错误且一块都没成功时为 null */
  text: string | null
  /** 两次都被拒收、用原样代替的块数 */
  failedChunks: number
  doneBatches: number
  totalBatches: number
  fatal: AiRequestError | null
}

/**
 * 整篇重写：遮罩文本分块，每块请求一次（并发 2），校验后拼回整体并还原遮罩。
 * 某块第一次被拒收会用同一请求再试一次；再被拒收就用这一块的输入原样代替。
 * 除 bad-output 以外的错误是致命的：中止后面的块，已完成的块保留，没完成的用原样。
 */
export async function requestWhole(config: AiConfig, request: WholeRequest, options: WholeRequestOptions = {}): Promise<WholeOutcome> {
  const chunks = chunkMasked(request.masked, options.maxChunkChars ?? WHOLE_CHUNK_CHARS)
  if (!chunks.length)
    return { text: null, failedChunks: 0, doneBatches: 0, totalBatches: 0, fatal: null }

  /** 通过校验的块输出；没有通过的（被拒收、没完成）保持 null，拼接时用输入代替 */
  const accepted: Array<string | null> = chunks.map(() => null)
  let failedChunks = 0
  let doneBatches = 0
  let fatal: AiRequestError | null = null
  const controller = new AbortController()
  const onExternalAbort = () => controller.abort()
  options.signal?.addEventListener(`abort`, onExternalAbort, { once: true })
  if (options.signal?.aborted)
    controller.abort()

  let next = 0
  const worker = async () => {
    while (next < chunks.length && !fatal) {
      if (controller.signal.aborted) {
        fatal = new AiRequestError(`aborted`)
        break
      }
      const index = next
      next += 1
      const first = index === 0
      const requireTitle = first && request.requireTitle
      const messages = buildWholeMessages({
        preset: request.preset,
        intensity: request.intensity,
        length: request.length,
        allowDetail: request.allowDetail,
        extra: request.extra,
        title: request.title,
        chunk: chunks[index],
        first,
        last: index === chunks.length - 1,
        requireTitle,
        prefix: request.prefix,
      })

      let result: string | null = null
      let stopped = false
      // 第一次被拒收就用同一请求再试一次
      for (let attempt = 0; attempt < 2 && result === null && !stopped; attempt += 1) {
        let raw: string | null = null
        try {
          raw = await chatCompletion({ config, messages, signal: controller.signal, fetchImpl: options.fetchImpl, timeoutMs: options.timeoutMs ?? WHOLE_TIMEOUT_MS })
        }
        catch (error) {
          // 内容不可用只算这一次被拒收；鉴权、额度、网络、取消这类问题记录下来并停下
          if (!(error instanceof AiRequestError && error.kind === `bad-output`)) {
            fatal ??= error instanceof AiRequestError ? error : new AiRequestError(`network`)
            controller.abort()
            stopped = true
          }
        }
        // 校验放在 try 外面：它自己抛的普通异常不是网络错误，不该被吞掉
        if (raw !== null) {
          const verdict = acceptWholeChunk(chunks[index], raw, { first, requireTitle, prefix: request.prefix })
          if (verdict.ok)
            result = verdict.text
        }
      }
      if (stopped)
        continue
      if (result === null)
        failedChunks += 1
      accepted[index] = result
      doneBatches += 1
      options.onProgress?.(doneBatches, chunks.length)
    }
  }

  try {
    options.onProgress?.(0, chunks.length)
    await Promise.all(Array.from({ length: Math.min(WHOLE_CONCURRENCY, chunks.length) }, worker))
  }
  catch (error) {
    // 校验函数之类抛了意外的异常：别让另一条通道继续发请求
    controller.abort()
    throw error
  }
  finally {
    options.signal?.removeEventListener(`abort`, onExternalAbort)
  }

  const anyAccepted = accepted.some(item => item !== null)
  const text = fatal && !anyAccepted
    ? null
    : unmaskArticle(chunks.map((chunk, index) => accepted[index] ?? chunk).join(`\n\n`), request.blocks, request.prefix)
  return { text, failedChunks, doneBatches, totalBatches: chunks.length, fatal }
}
