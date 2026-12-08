export interface DraftImageSnapshot {
  index: number
  kind?: string
  label?: string
  status: string
  sizeIn?: number
  sizeOut?: number
  error?: { code?: string, message?: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }
}

export interface DraftJobSnapshot {
  status: string
  progress: { done: number, total: number }
  startedAt?: number
  deadlineAt?: number
  images?: DraftImageSnapshot[]
  result?: { mediaId?: string, warnings?: string[] }
  error?: { code?: string, wxErrcode?: number, message?: string, action?: string }
}

export function stepText(status: string, progress: { done: number, total: number }) {
  if (status === `queued` || status === `token`)
    return `正在获取接口凭证`
  if (status === `images`)
    return `图片 ${progress.done}/${progress.total}`
  if (status === `cover`)
    return `正在上传封面`
  if (status === `draft`)
    return `正在写入草稿`
  if (status === `needs_attention`)
    return `有图片没有传完`
  if (status === `done`)
    return `已放入草稿箱`
  if (status === `canceled`)
    return `已取消`
  return `推送失败`
}

export function errorActionLabel(action?: string) {
  if (action === `copy-ip`)
    return `复制 IP`
  if (action === `copy-wechat`)
    return `复制到公众号`
  if (action === `open-help`)
    return `查看设置帮助`
  if (action === `retry`)
    return `重试`
  return ``
}

const BACKOFF_MS = [1_500, 3_000, 6_000, 6_000, 6_000]
const TERMINAL = new Set([`done`, `failed`, `canceled`, `needs_attention`])

export function overallStatus(progress: { done: number, total: number }, startedAt: number, nowMs: number) {
  const elapsed = Math.max(0, Math.round((nowMs - startedAt) / 1000))
  return `第 ${progress.done}/${progress.total} 张 · 已用 ${elapsed} 秒`
}

export function imageErrorDetail(error?: { code?: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }) {
  if (!error)
    return ``
  const parts: string[] = []
  if (error.code)
    parts.push(error.code)
  if (typeof error.ossStatus === `number`)
    parts.push(`HTTP ${error.ossStatus}`)
  if (error.ossCode)
    parts.push(error.ossCode)
  if (typeof error.wxErrcode === `number`)
    parts.push(String(error.wxErrcode))
  return parts.join(` · `)
}

export function imageStatusLabel(status: string) {
  const labels: Record<string, string> = {
    waiting: `等待`,
    reading: `读取`,
    compressing: `压缩`,
    uploading: `上传`,
    done: `完成`,
    failed: `失败`,
    skipped: `已跳过`,
  }
  return labels[status] ?? status
}

function lostJob(progress: { done: number, total: number }): DraftJobSnapshot {
  return {
    status: `failed`,
    progress,
    error: { code: `JOB_LOST`, message: `任务丢失（服务重启过），可以重新推送` },
  }
}

function isJobLost(error: unknown) {
  return !!error && typeof error === `object` && `status` in error && `code` in error
    && (error as { status?: number, code?: string }).status === 404
    && (error as { code?: string }).code === `JOB_LOST`
}

function isTransient(error: unknown) {
  if (isJobLost(error))
    return false
  if (!error || typeof error !== `object` || !(`status` in error))
    return true
  const status = Number((error as { status?: number }).status ?? 0)
  return status === 0 || status >= 500
}

export async function pollDraftJob(jobId: string, hooks: {
  getJob: (id: string) => Promise<DraftJobSnapshot>
  onUpdate: (job: DraftJobSnapshot) => void
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  timeoutMs?: number
  intervalMs?: number
}) {
  const sleep = hooks.sleep ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)))
  const now = hooks.now ?? Date.now
  const intervalMs = hooks.intervalMs ?? 1_500
  let failures = 0
  let latest: DraftJobSnapshot = { status: `queued`, progress: { done: 0, total: 0 } }
  while (true) {
    try {
      latest = await hooks.getJob(jobId)
      failures = 0
      hooks.onUpdate(latest)
      if (TERMINAL.has(latest.status))
        return latest
      const deadlineAt = typeof latest.deadlineAt === `number` ? latest.deadlineAt : null
      if (deadlineAt != null && now() > deadlineAt + 30_000) {
        return {
          ...latest,
          status: `failed`,
          error: { code: `JOB_TIMEOUT`, message: `推送超时，请重试` },
        }
      }
      await sleep(intervalMs)
    }
    catch (error) {
      if (isJobLost(error))
        return lostJob(latest.progress)
      const message = error instanceof Error && error.message ? error.message : `推送失败`
      if (!isTransient(error) || failures >= 5)
        return { status: `failed`, progress: latest.progress, error: { message } }
      const wait = BACKOFF_MS[failures] ?? 6_000
      failures += 1
      await sleep(wait)
    }
  }
}

export interface PushStageItem {
  id: `token` | `images` | `cover` | `draft`
  label: string
  state: `todo` | `active` | `done` | `skipped`
  detail?: string
}

const IMAGE_WEIGHT: Record<string, number> = { done: 1, skipped: 1, uploading: 0.7, compressing: 0.4, reading: 0.2 }

/** 推送进度的百分比：没有图片时图片那一段不占位；有图片时按每张图走到哪一步折算 */
export function pushPercent(stage: string, progress: { done: number, total: number }, images: ReadonlyArray<{ status: string }> = []) {
  if (stage === `done`)
    return 100
  if (stage === `preparing`)
    return 3
  const hasImages = progress.total > 0 || images.length > 0
  if (stage === `queued` || stage === `token`)
    return 8
  if (stage === `images` || stage === `needs_attention`) {
    const total = Math.max(progress.total, images.length, 1)
    const finished = images.length
      ? images.reduce((sum, image) => sum + (IMAGE_WEIGHT[image.status] ?? 0), 0)
      : progress.done
    return Math.round(10 + 60 * Math.min(1, finished / total))
  }
  if (stage === `cover`)
    return hasImages ? 78 : 45
  if (stage === `draft`)
    return hasImages ? 92 : 80
  return 0
}

/** 四步：连接公众号 → 上传图片 → 上传封面 → 写入草稿。没有图片时第二步标为跳过 */
export function pushStages(stage: string, progress: { done: number, total: number }, images: ReadonlyArray<unknown> = []): PushStageItem[] {
  const hasImages = progress.total > 0 || images.length > 0
  const order = [`token`, `images`, `cover`, `draft`] as const
  const currentIndex = stage === `done`
    ? order.length
    : stage === `images` || stage === `needs_attention`
      ? 1
      : stage === `cover`
        ? 2
        : stage === `draft`
          ? 3
          : 0
  const labels: Record<(typeof order)[number], string> = { token: `连接公众号`, images: `上传图片`, cover: `上传封面`, draft: `写入草稿箱` }
  return order.map((id, index) => {
    if (id === `images` && !hasImages && stage !== `queued` && stage !== `token` && stage !== `preparing`)
      return { id, label: labels[id], state: `skipped` as const, detail: `没有图片` }
    const state = index < currentIndex ? `done` : index === currentIndex ? `active` : `todo`
    const detail = id === `images` && hasImages && (state === `active` || state === `done`)
      ? `${Math.min(progress.done, progress.total || progress.done)}/${progress.total || images.length}`
      : undefined
    return { id, label: labels[id], state, ...(detail ? { detail } : {}) }
  })
}
