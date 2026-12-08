import { ApiError } from '@/services/api/client'

export function visibleErrorText(value: unknown) {
  if (typeof value !== `string`)
    return ``
  const trimmed = value.trim()
  if (!trimmed || trimmed === `null` || trimmed === `undefined`)
    return ``
  return trimmed
}

export function formatDraftClientError(error: unknown) {
  if (!(error instanceof Error))
    return ``
  const message = visibleErrorText(error.message)
  if (!(error instanceof ApiError))
    return message
  if (error.status === 0 || error.code === `NETWORK`)
    return message ? `${message}（无响应）` : `（无响应）`
  const code = error.code && error.code !== `HTTP` ? error.code : ``
  const suffix = `（HTTP ${error.status}${code ? ` · ${code}` : ``}）`
  return message ? `${message}${suffix}` : suffix
}

export function shouldKeepDraftJob(phase: string) {
  return phase === `running` || phase === `needs_attention`
}

export function createSubmitGate() {
  let pending = false
  return {
    enter() {
      if (pending)
        return false
      pending = true
      return true
    },
    leave() {
      pending = false
    },
  }
}

export async function userActionMessage(action: () => Promise<unknown>) {
  try {
    await action()
    return ``
  }
  catch (error) {
    return formatDraftClientError(error) || `操作失败`
  }
}
