import type { FetchedImage } from './wechat-draft/ssrf'
import { ApiError } from './accounts'
import { fetchPublicImage, SsrfError } from './wechat-draft/ssrf'

/** 地址类、协议类拒绝原因：和 ssrf.ts 的 ipv4Rejection / rejectionReason / fetchPublicImage 返回值逐个对齐。 */
const BLOCKED = new Set([
  `protocol`,
  `auth`,
  `loopback`,
  `private`,
  `link-local`,
  `cgnat`,
  `multicast`,
  `reserved`,
  `mapped`,
  `ula`,
  `metadata`,
])

/** 外链取图失败时给前端的错误码。文案在前端按码写，这里只给兜底文字。 */
export function remoteImageError(error: unknown): ApiError {
  if (!(error instanceof SsrfError))
    throw error
  const { reason, httpStatus } = error
  if (BLOCKED.has(reason))
    return new ApiError(400, `FETCH_BLOCKED`, `这个图片地址不允许下载`)
  if (reason === `status` && (httpStatus === 401 || httpStatus === 403))
    return new ApiError(422, `FETCH_FORBIDDEN`, `对方网站拒绝了下载，多半是防盗链`)
  if (reason === `status` && (httpStatus === 404 || httpStatus === 410))
    return new ApiError(422, `FETCH_NOT_FOUND`, `图片链接已经失效`)
  if (reason === `type` || reason === `magic`)
    return new ApiError(422, `NOT_IMAGE`, `这个链接不是图片`)
  if (reason === `size`)
    return new ApiError(413, `TOO_LARGE`, `图片超过 10MB`)
  if (reason === `timeout`)
    return new ApiError(504, `TIMEOUT`, `下载超时`)
  return new ApiError(502, `FETCH_FAILED`, `图片下载失败`)
}

export async function fetchRemoteImage(url: string): Promise<FetchedImage> {
  try {
    return await fetchPublicImage(url)
  }
  catch (error) {
    throw remoteImageError(error)
  }
}
