import type { DraftJobPayload, DraftJobResult } from '@/services/wechat-draft/api'
import { noteFirstPublishWithSpaceImages } from '@/composables/useNoteFirstPublish'
import { ApiError } from '@/services/api/client'
import { cancelJob, createJob, getJob, retryFailedImages, retryJob, skipFailedImages } from '@/services/wechat-draft/api'
import { captureClipboardHtml } from '@/services/wechat-draft/capture'
import { fitDraftPayload } from '@/services/wechat-draft/cover'
import { formatDraftClientError, visibleErrorText } from '@/services/wechat-draft/guard'
import { dropBlockedImages, inspectDraftImages } from '@/services/wechat-draft/preflight'
import { overallStatus, pollDraftJob, stepText } from '@/services/wechat-draft/progress'
import { draftTelemetry } from '@/services/wechat-draft/telemetry'
import { useOwnerStore } from '@/stores/owner'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useWechatDraftStore } from '@/stores/wechatDraft'
import { processClipboardContent } from '@/utils'
import { trackEvent } from '@/utils/telemetry'
import { buildWeChatClipboardPayload } from '@/utils/wechat-compat'

export async function readWechatDraftHtml() {
  const theme = useThemeStore()
  const render = useRenderStore()
  return captureClipboardHtml({
    processClipboardContent,
    primaryColor: theme.primaryColor,
    readPayload: output => buildWeChatClipboardPayload(output).html,
    restoreHtml: render.output,
  })
}

export function useWechatDraftPush() {
  const store = useWechatDraftStore()

  function applyJob(job: DraftJobResult) {
    // 失败或取消时留在最后走到的那一步，进度条不倒回 0
    if (job.status !== `failed` && job.status !== `canceled`)
      store.stage = job.status
    store.progress = job.progress
    if (job.images)
      store.images = job.images
    if (job.startedAt)
      store.startedAt = job.startedAt
    if (job.deadlineAt)
      store.deadlineAt = job.deadlineAt
    const started = store.startedAt || Date.now()
    if (job.status === `images` || job.status === `needs_attention`)
      store.statusText = overallStatus(job.progress, started, Date.now())
    else
      store.statusText = stepText(job.status, job.progress)
    if (job.status === `needs_attention`) {
      store.phase = `needs_attention`
      return
    }
    if (job.status === `done`) {
      store.phase = `done`
      noteFirstPublishWithSpaceImages()
      store.mediaId = job.result?.mediaId ?? ``
      for (const warning of job.result?.warnings ?? []) {
        if (!store.warnings.includes(warning))
          store.warnings.push(warning)
      }
      return
    }
    if (job.status === `canceled`) {
      store.phase = `form`
      store.jobId = ``
      store.statusText = `已取消`
      return
    }
    if (job.status === `failed`) {
      store.phase = `failed`
      store.errorMessage = visibleErrorText(job.error?.message) || `推送失败`
      store.errorCode = job.error?.code || ``
      store.errorAction = job.error?.action || ``
    }
  }

  async function follow(jobId: string) {
    store.jobId = jobId
    store.phase = `running`
    const result = await pollDraftJob(jobId, { getJob, onUpdate: applyJob })
    applyJob(result)
    return result
  }

  async function push(input: Omit<DraftJobPayload, `html`>, options?: { dropBlocked?: boolean, dropSrcs?: string[] }) {
    const preview = document.getElementById(`output`)?.innerHTML || useRenderStore().output || ``
    const previewCheck = inspectDraftImages(preview)
    if (!options?.dropBlocked && previewCheck.blockedCount)
      throw new Error(previewCheck.blockedMessage)
    await useOwnerStore().ensure()
    store.phase = `running`
    store.stage = `preparing`
    store.progress = { done: 0, total: 0 }
    store.images = []
    store.errorMessage = ``
    store.warnings = previewCheck.svgWarning ? [previewCheck.svgWarning] : []
    let images = previewCheck.imageCount
    try {
      let html = await readWechatDraftHtml()
      if (options?.dropBlocked) {
        const dropped = dropBlockedImages(html, options.dropSrcs ?? [])
        html = dropped.html
        if (dropped.dropped) {
          const warning = options.dropSrcs?.length
            ? `已去掉 ${dropped.dropped} 张图`
            : `已去掉 ${dropped.dropped} 张没上传的图`
          if (!store.warnings.includes(warning))
            store.warnings.push(warning)
        }
      }
      const captured = inspectDraftImages(html)
      images = captured.imageCount
      if (captured.blockedCount)
        throw new Error(captured.blockedMessage)
      if (captured.svgWarning && !store.warnings.includes(captured.svgWarning))
        store.warnings.push(captured.svgWarning)
      const created = await createJob(await fitDraftPayload({ ...input, html }))
      const result = await follow(created.jobId)
      trackEvent(`wechat_draft_push`, draftTelemetry({
        ok: result.status === `done`,
        images,
        ...(result.error?.wxErrcode == null ? {} : { wxErrcode: result.error.wxErrcode }),
      }))
      return result
    }
    catch (error) {
      if (error instanceof ApiError && error.code === `JOB_OPEN`) {
        store.errorCode = `JOB_OPEN`
        store.errorMessage = error.message
        if (!store.jobId)
          store.phase = `failed`
        throw error
      }
      store.phase = `failed`
      store.errorMessage = formatDraftClientError(error) || `推送失败`
      trackEvent(`wechat_draft_push`, draftTelemetry({ ok: false, images }))
      throw error
    }
  }

  async function resume(secret: string) {
    if (!store.jobId)
      throw new Error(`这次推送已经结束，请再点「推送到草稿箱」`)
    store.phase = `running`
    store.errorMessage = ``
    try {
      await retryJob(store.jobId, secret)
      const result = await follow(store.jobId)
      trackEvent(`wechat_draft_push`, draftTelemetry({
        ok: result.status === `done`,
        images: store.images.length,
        ...(result.error?.wxErrcode == null ? {} : { wxErrcode: result.error.wxErrcode }),
      }))
      return result
    }
    catch (error) {
      store.phase = `failed`
      store.errorMessage = formatDraftClientError(error) || `推送失败`
      throw error
    }
  }

  async function retry(secret: string) {
    if (!store.jobId)
      return
    store.phase = `running`
    store.errorMessage = ``
    try {
      await retryFailedImages(store.jobId, secret)
      const result = await follow(store.jobId)
      trackEvent(`wechat_draft_push`, draftTelemetry({
        ok: result.status === `done`,
        images: store.images.length,
        ...(result.error?.wxErrcode == null ? {} : { wxErrcode: result.error.wxErrcode }),
      }))
      return result
    }
    catch (error) {
      store.phase = `needs_attention`
      throw error
    }
  }

  async function skip(secret: string) {
    if (!store.jobId)
      return
    store.phase = `running`
    store.errorMessage = ``
    try {
      await skipFailedImages(store.jobId, secret)
      const result = await follow(store.jobId)
      trackEvent(`wechat_draft_push`, draftTelemetry({
        ok: result.status === `done`,
        images: store.images.length,
        ...(result.error?.wxErrcode == null ? {} : { wxErrcode: result.error.wxErrcode }),
      }))
      return result
    }
    catch (error) {
      store.phase = `needs_attention`
      throw error
    }
  }

  async function cancel() {
    if (!store.jobId)
      return
    const result = await cancelJob(store.jobId)
    applyJob({ ...result, status: `canceled` })
  }

  return { push, resume, retry, skip, cancel }
}
