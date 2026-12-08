import { PERMANENT_TRANSFER_ERRORS } from './transfer-errors'

export type TransferStatus = `pending` | `running` | `done` | `failed`

export interface TransferEntry {
  status: TransferStatus
  next?: string
  code?: string
  message?: string
}

export interface TransferQueueOptions {
  store: (url: string) => Promise<string>
  onDone: (url: string, next: string) => void
  /** 自动重试之后仍然没存好时调用一次（手动重试再失败会再调一次）；只给错误码，不给错误信息 */
  onFailed?: (url: string, code: string) => void
  onChange?: () => void
  concurrency?: number
}

/** 永久错误之外，额度用完和用户主动跳过也不值得立刻再试一次 */
const NO_AUTO_RETRY = new Set([
  ...PERMANENT_TRANSFER_ERRORS,
  `QUOTA_DAILY`,
  `QUOTA_DAILY_BYTES`,
  `QUOTA_IP`,
  `UPLOADS_PAUSED`,
  `SKIPPED`,
])

const UNKNOWN_CODE = `UPLOAD_FAILED`

/** 每个地址一条记录；记录本身当作「这一轮」的凭证，forget 后重新入队会换一条新记录 */
interface Slot {
  state: TransferEntry
}

type Attempt = { ok: true, next: string } | { ok: false, code: string, message?: string }

function describeError(error: unknown): { code: string, message?: string } {
  const code = typeof error === `object` && error !== null ? (error as { code?: unknown }).code : undefined
  return {
    code: typeof code === `string` && code ? code : UNKNOWN_CODE,
    message: error instanceof Error ? error.message : undefined,
  }
}

export function createTransferQueue(options: TransferQueueOptions) {
  const concurrency = options.concurrency ?? 3
  const slots = new Map<string, Slot>()
  const waiting: string[] = []
  let active = 0
  let pumpScheduled = false
  let idleWaiters: Array<() => void> = []

  function changed() {
    options.onChange?.()
  }

  function settleIdle() {
    if (active === 0 && waiting.length === 0) {
      const waiters = idleWaiters
      idleWaiters = []
      waiters.forEach(resolve => resolve())
    }
  }

  async function attempt(url: string): Promise<Attempt> {
    try {
      return { ok: true, next: await options.store(url) }
    }
    catch (error) {
      return { ok: false, ...describeError(error) }
    }
  }

  async function run(url: string, slot: Slot) {
    const isCurrent = () => slots.get(url) === slot
    active += 1
    try {
      slot.state = { status: `running` }
      changed()
      let result = await attempt(url)
      if (!result.ok && !NO_AUTO_RETRY.has(result.code) && isCurrent())
        result = await attempt(url)
      // 期间被 forget（或 forget 后重新入队）：这一轮的结果作废
      if (!isCurrent())
        return
      if (result.ok) {
        slot.state = { status: `done`, next: result.next }
        try {
          options.onDone(url, result.next)
        }
        catch (error) {
          if (isCurrent())
            slot.state = { status: `failed`, ...describeError(error) }
        }
      }
      else {
        slot.state = { status: `failed`, code: result.code, message: result.message }
        try {
          options.onFailed?.(url, result.code)
        }
        catch {}
      }
      changed()
    }
    finally {
      active -= 1
      pump()
    }
  }

  function pump() {
    while (active < concurrency && waiting.length) {
      const url = waiting.shift()!
      const slot = slots.get(url)
      if (slot?.state.status === `pending`)
        void run(url, slot)
    }
    settleIdle()
  }

  /** 延到微任务里再开工：同一轮同步操作里先入队又删掉的图不会白下载，入队后立刻读到的也还是 pending */
  function schedulePump() {
    if (pumpScheduled)
      return
    pumpScheduled = true
    queueMicrotask(() => {
      pumpScheduled = false
      pump()
    })
  }

  function enqueue(url: string) {
    if (slots.has(url))
      return
    slots.set(url, { state: { status: `pending` } })
    waiting.push(url)
    changed()
    schedulePump()
  }

  function retry(url: string) {
    if (slots.get(url)?.state.status !== `failed`)
      return
    slots.delete(url)
    enqueue(url)
  }

  function forget(url: string) {
    slots.delete(url)
    const index = waiting.indexOf(url)
    if (index >= 0)
      waiting.splice(index, 1)
    changed()
    settleIdle()
  }

  function summary() {
    const counts = { pending: 0, failed: 0, done: 0 }
    for (const { state } of slots.values()) {
      if (state.status === `failed`)
        counts.failed += 1
      else if (state.status === `done`)
        counts.done += 1
      else
        counts.pending += 1
    }
    return counts
  }

  function idle() {
    if (active === 0 && waiting.length === 0)
      return Promise.resolve()
    return new Promise<void>(resolve => idleWaiters.push(resolve))
  }

  return {
    enqueue,
    retry,
    forget,
    get: (url: string): TransferEntry | undefined => slots.get(url)?.state,
    entries: (): Array<[string, TransferEntry]> => [...slots.entries()].map(([url, slot]) => [url, slot.state]),
    summary,
    idle,
  }
}

export type TransferQueue = ReturnType<typeof createTransferQueue>
