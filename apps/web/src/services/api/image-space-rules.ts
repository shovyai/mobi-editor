import { HEIC_MESSAGE, normalizeKind, UNSUPPORTED_MESSAGE } from '@/services/images/normalize'

export const CONSENT_KEY = `mobi_image_space_consent_v1`

export function readImageSpaceConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY) === `1`
  }
  catch {
    return false
  }
}

export function writeImageSpaceConsent() {
  try {
    localStorage.setItem(CONSENT_KEY, `1`)
  }
  catch {
    // 隐私模式写不进 localStorage 时，这次仍然继续
  }
}

export function unsupportedImageMessage(file: File) {
  const kind = normalizeKind(file)
  if (kind === `heic`)
    return HEIC_MESSAGE
  if (kind === `unsupported`)
    return UNSUPPORTED_MESSAGE
  return ``
}

const SPACE_MAX_BYTES = 10 * 1024 * 1024

/**
 * 图片空间模式下本地文件的前置检查：格式交给 unsupportedImageMessage（WebP / SVG 放行，入库前统一规范化），
 * 只补一道 10MB 大小检查。自定义图床仍用 shared 的 checkImage。
 */
export function checkImageForSpace(file: File) {
  const blocked = unsupportedImageMessage(file)
  if (blocked)
    return { ok: false, msg: blocked }
  if (file.size > SPACE_MAX_BYTES)
    return { ok: false, msg: `图片大小不能超过 10M` }
  return { ok: true, msg: `` }
}
