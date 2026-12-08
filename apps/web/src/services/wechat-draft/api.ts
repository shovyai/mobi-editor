import { ApiError, apiRequest } from '@/services/api/client'

export interface DraftJobPayload {
  appid: string
  secret: string
  title: string
  author?: string
  digest?: string
  contentSourceUrl?: string
  html: string
  cover: { src: string } | { upload: string }
  /** 封面的 2.35:1 和 1:1 裁剪范围（X1_Y1_X2_Y2），没动过就不传 */
  coverCrop?: { c235?: string, c11?: string }
  needOpenComment?: 0 | 1
  onlyFansCanComment?: 0 | 1
}

export interface DraftJobImage {
  index: number
  kind?: string
  label?: string
  status: string
  sizeIn?: number
  sizeOut?: number
  error?: { code?: string, message?: string, ossStatus?: number, ossCode?: string, wxErrcode?: number }
}

export interface DraftJobResult {
  status: string
  progress: { done: number, total: number }
  startedAt?: number
  deadlineAt?: number
  images?: DraftJobImage[]
  result?: { mediaId?: string, warnings?: string[] }
  error?: { code?: string, wxErrcode?: number, message?: string, action?: string }
}

export interface DraftAccountSummary {
  appid: string
  lastPushedAt: string | null
  pushCount: number
}

export async function createJob(body: DraftJobPayload) {
  try {
    return await apiRequest<{ jobId: string }>(`/v1/wechat/draft-jobs`, {
      method: `POST`,
      body: JSON.stringify(body),
    })
  }
  catch (error) {
    if (error instanceof ApiError && error.status === 413)
      throw new ApiError(`推送内容超过 3MB（正文 + 封面）`, 413, error.code)
    throw error
  }
}

export function getJob(jobId: string) {
  return apiRequest<DraftJobResult>(`/v1/wechat/draft-jobs/${jobId}`)
}

export function listAccounts() {
  return apiRequest<{ accounts: DraftAccountSummary[], egressIp: string, egressHint?: string }>(`/v1/wechat/accounts`)
}

export function retryJob(jobId: string, secret: string) {
  return apiRequest<{ ok: boolean }>(`/v1/wechat/draft-jobs/${jobId}/retry`, {
    method: `POST`,
    body: JSON.stringify({ secret }),
  })
}

export function retryFailedImages(jobId: string, secret: string) {
  return apiRequest<{ ok: boolean }>(`/v1/wechat/draft-jobs/${jobId}/retry-images`, {
    method: `POST`,
    body: JSON.stringify({ secret }),
  })
}

export function skipFailedImages(jobId: string, secret: string) {
  return apiRequest<{ ok: boolean }>(`/v1/wechat/draft-jobs/${jobId}/skip-failed`, {
    method: `POST`,
    body: JSON.stringify({ secret }),
  })
}

export function cancelJob(jobId: string) {
  return apiRequest<DraftJobResult>(`/v1/wechat/draft-jobs/${jobId}`, { method: `DELETE` })
}

export function checkAccount(body: { appid: string, secret: string }) {
  return apiRequest<{ ok: boolean, message?: string, code?: string, action?: string }>(`/v1/wechat/check`, {
    method: `POST`,
    body: JSON.stringify(body),
  })
}

export function deleteAccount(appid: string) {
  return apiRequest<{ ok: boolean }>(`/v1/wechat/accounts/${encodeURIComponent(appid)}`, {
    method: `DELETE`,
  })
}
