import { getRuntimeConfig } from '@/config/runtime-config'

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
    this.name = `ApiError`
  }
}

interface ErrorBody {
  error?: { code?: string, message?: string }
}

function origin() {
  const value = getRuntimeConfig().apiOrigin
  if (value && !/^https?:\/\//.test(value))
    throw new ApiError(`没有配置图片空间接口`, 0, `CONFIG`)
  return value.replace(/\/$/, ``)
}

function messageFor(status: number, body: ErrorBody | null) {
  if (body?.error?.message)
    return body.error.message
  if (status === 401)
    return `还没有图片空间`
  if (status === 403)
    return `请求被拒绝`
  if (status === 413)
    return `图片空间已满`
  if (status === 429)
    return `操作太频繁，请稍后再试`
  if (status === 503)
    return `上传已暂停，请稍后再试`
  return `网络异常，请稍后再试`
}

function jsonBody(init: RequestInit) {
  if (init.body != null)
    return init.body
  const method = (init.method ?? `GET`).toUpperCase()
  if (method === `POST` || method === `PUT` || method === `PATCH`)
    return `{}`
  return undefined
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const body = jsonBody(init)
  let response: Response
  try {
    response = await fetch(`${origin()}${path}`, {
      ...init,
      body,
      credentials: `include`,
      headers: {
        'X-Mobi-Request': `1`,
        ...(body ? { 'Content-Type': `application/json` } : {}),
        ...init.headers,
      },
    })
  }
  catch {
    throw new ApiError(`网络异常，请稍后再试`, 0, `NETWORK`)
  }
  if (response.status === 204)
    return undefined as T
  const payload = await response.json().catch(() => null) as (T & ErrorBody) | null
  if (!response.ok)
    throw new ApiError(messageFor(response.status, payload), response.status, payload?.error?.code || `HTTP`)
  return payload as T
}

export interface Owner {
  publicSlug: string
  storageBytes: number
  quotaBytes: number
  hasRecoveryCode: boolean
  createdAt: string
}

export interface AssetItem {
  id: string
  url: string
  fileName: string
  mime: string
  sizeBytes: number
  width: number | null
  height: number | null
  createdAt: string
  lastUsedAt: string | null
}

export interface UploadForm {
  url: string
  fields: Record<string, string>
}

export const api = {
  status: () => apiRequest<{ uploadsOpen: boolean, reason?: string }>(`/v1/status`),
  owner: () => apiRequest<{ owner: Owner | null }>(`/v1/owner`),
  ensureOwner: () => apiRequest<{ owner: Owner }>(`/v1/owner`, { method: `POST` }),
  recoveryCode: () => apiRequest<{ code: string }>(`/v1/owner/recovery-code`, { method: `POST` }),
  restore: (code: string, mode?: `switch` | `merge`) => apiRequest<{
    owner?: Owner
    needsChoice?: boolean
    currentAssets?: number
    currentHasRecoveryCode?: boolean
  }>(`/v1/owner/restore`, {
    method: `POST`,
    body: JSON.stringify(mode ? { code, mode } : { code }),
  }),
  deleteOwner: () => apiRequest<{ ok: boolean }>(`/v1/owner`, {
    method: `DELETE`,
    body: JSON.stringify({ confirm: `删除` }),
  }),
  forgetBrowser: () => apiRequest<{ ok: boolean }>(`/v1/owner/forget-this-browser`, { method: `POST` }),
  createUpload: (body: { fileName: string, mime: string, size: number, sha256: string, width: number, height: number }) => apiRequest<{
    duplicate?: boolean
    assetId?: string
    asset?: AssetItem
    upload?: UploadForm
  }>(`/v1/assets/uploads`, { method: `POST`, body: JSON.stringify(body) }),
  completeUpload: (id: string) => apiRequest<AssetItem>(`/v1/assets/${encodeURIComponent(id)}/complete`, { method: `POST` }),
  listAssets: (cursor?: string | null) => {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}&limit=40` : `?limit=40`
    return apiRequest<{ assets: AssetItem[], nextCursor: string | null }>(`/v1/assets${query}`)
  },
  markUsed: (id: string) => apiRequest<{ ok: boolean }>(`/v1/assets/${encodeURIComponent(id)}/used`, { method: `POST` }),
  deleteAsset: (id: string) => apiRequest<{ ok: boolean }>(`/v1/assets/${encodeURIComponent(id)}`, { method: `DELETE` }),
  fetchRemote: async (url: string): Promise<File> => {
    let response: Response
    try {
      response = await fetch(`${origin()}/v1/assets/fetch-remote`, {
        method: `POST`,
        credentials: `include`,
        headers: { 'X-Mobi-Request': `1`, 'Content-Type': `application/json` },
        body: JSON.stringify({ url }),
      })
    }
    catch {
      throw new ApiError(`网络异常，请稍后再试`, 0, `NETWORK`)
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as ErrorBody | null
      throw new ApiError(messageFor(response.status, payload), response.status, payload?.error?.code || `HTTP`)
    }
    const blob = await response.blob()
    const type = response.headers.get(`Content-Type`) || blob.type
    const last = new URL(url).pathname.split(`/`).pop() || ``
    let name = last
    try {
      name = decodeURIComponent(last)
    }
    catch {}
    name ||= `image`
    return new File([blob], name, { type })
  },
}
