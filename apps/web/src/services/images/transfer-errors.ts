const TEXT: Record<string, string> = {
  FETCH_FORBIDDEN: `对方网站拒绝下载（多半是防盗链），可以换一张本地图片`,
  FETCH_NOT_FOUND: `图片链接已经失效`,
  NOT_IMAGE: `这个链接不是图片`,
  TOO_LARGE: `图片超过 10MB`,
  FETCH_BLOCKED: `这个图片地址不允许下载`,
  TIMEOUT: `下载超时，可以重试`,
  FETCH_FAILED: `图片下载失败，可以重试`,
  QUOTA_DAILY: `今天的上传次数用完了，明天会自动继续`,
  QUOTA_DAILY_BYTES: `今天的上传容量用完了，明天会自动继续`,
  QUOTA_IP: `这台网络今天的上传额度用完了`,
  QUOTA_STORAGE: `图片空间已满，去「我的图片」删掉不用的图`,
  UPLOADS_PAUSED: `上传暂停中，稍后会重试`,
  NETWORK: `网络异常，可以重试`,
}

export function transferErrorText(code: string | undefined) {
  return (code && TEXT[code]) || `这张图没存好，可以重试`
}

/** 这些错误重试也没用，直接标红等用户处理 */
export const PERMANENT_TRANSFER_ERRORS = new Set([`FETCH_FORBIDDEN`, `FETCH_NOT_FOUND`, `NOT_IMAGE`, `TOO_LARGE`, `FETCH_BLOCKED`, `QUOTA_STORAGE`, `HEIC`, `UNSUPPORTED`])
