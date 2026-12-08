import type { TelemetryProps } from './telemetry'
import { bucketSeconds } from './telemetry'

/**
 * v4 新界面的埋点属性。只放枚举和分桶，不带正文、提示词、服务商、模型名。
 * Worker 的 sanitizeTrackedProps 用同一份枚举做白名单。
 */

export type AiRewriteOutcome = 'ok' | 'error' | 'cancel'
export type AiRewriteTelemetryIntent = 'fresh' | 'regenerate' | 'continue'
export type AiReviewAction = 'keep' | 'restore' | 'keep_all' | 'restore_all'
export type DraftsTelemetrySection = 'all' | 'favorite' | 'images' | 'components' | 'themes' | 'trash'

export function aiRewriteProps(intent: AiRewriteTelemetryIntent, outcome: AiRewriteOutcome, elapsedMs: number): TelemetryProps {
  return { intent, outcome, seconds: bucketSeconds(Math.max(0, Math.round(elapsedMs / 1000))) }
}

export function aiReviewProps(action: AiReviewAction): TelemetryProps {
  return { action }
}

export function draftsSectionProps(section: DraftsTelemetrySection): TelemetryProps {
  return { section }
}

export type ImageTransferSource = 'paste' | 'drop' | 'link' | 'html-paste' | 'ai' | 'scan'

/** 转存失败时上报的错误码；不在这份里的一律记为 other，错误信息和地址从不上报 */
export const IMAGE_TRANSFER_CODES = [`FETCH_FORBIDDEN`, `FETCH_NOT_FOUND`, `NOT_IMAGE`, `TOO_LARGE`, `FETCH_BLOCKED`, `TIMEOUT`, `FETCH_FAILED`, `QUOTA_DAILY`, `QUOTA_DAILY_BYTES`, `QUOTA_IP`, `QUOTA_STORAGE`, `UPLOADS_PAUSED`, `NETWORK`, `HEIC`, `UNSUPPORTED`] as const

export function imageTransferProps(source: ImageTransferSource, ok: boolean, code?: string): TelemetryProps {
  if (ok)
    return { source, outcome: `ok` }
  return { source, outcome: `error`, code: (IMAGE_TRANSFER_CODES as readonly string[]).includes(code ?? ``) ? code! : `other` }
}
