import { ref } from 'vue'

export type CopyButtonPhase = `idle` | `busy` | `done`

/** 「已复制」停留多久再回到「复制」（交互对照板 2A） */
export const COPY_DONE_MS = 2200
/** 失败原因在按钮下方留多久 */
export const COPY_REASON_MS = 10000

/**
 * 发布页「复制」按钮的状态：空闲 → 整理中 → 已复制 → 空闲。
 * 失败时按钮直接回到空闲，原因另存在 reason 里，由页面显示在按钮下方。
 * 整理中和已复制期间 start() 返回 false，页面据此禁用按钮、防连点。
 * 只有「先整理好、剪贴板写成功」才进已复制，不先报成功。
 */
export function createCopyButton() {
  const phase = ref<CopyButtonPhase>(`idle`)
  const reason = ref(``)
  let doneTimer = 0
  let reasonTimer = 0

  function start() {
    if (phase.value !== `idle`)
      return false
    window.clearTimeout(reasonTimer)
    reason.value = ``
    phase.value = `busy`
    return true
  }

  function succeed() {
    // 过期的回调（不在整理中）忽略
    if (phase.value !== `busy`)
      return
    phase.value = `done`
    window.clearTimeout(doneTimer)
    doneTimer = window.setTimeout(() => {
      phase.value = `idle`
    }, COPY_DONE_MS)
  }

  function fail(message: string) {
    if (phase.value !== `busy`)
      return
    phase.value = `idle`
    reason.value = message
    window.clearTimeout(reasonTimer)
    reasonTimer = window.setTimeout(() => {
      reason.value = ``
    }, COPY_REASON_MS)
  }

  /** 流程收尾：还停在整理中说明没人报结果（异常路径），回到空闲，免得一直转圈 */
  function end() {
    if (phase.value === `busy`)
      phase.value = `idle`
  }

  function dispose() {
    window.clearTimeout(doneTimer)
    window.clearTimeout(reasonTimer)
  }

  return { phase, reason, start, succeed, fail, end, dispose }
}
