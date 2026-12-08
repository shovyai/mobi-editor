import { getImageOrigin } from '@/config/runtime-config'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { matchMobiAssetUrl } from '@/services/api/image-file'

const WECHAT_IMAGE_HOST_PATTERN = /^(?:mmbiz\.q(?:pic|logo)\.cn|res\.wx\.qq\.com)$/i

export interface UnsafeClipboardImage {
  src: string
  isLocal: boolean
  error: string
}

export function isDirectWechatHostedImage(src: string) {
  try {
    return WECHAT_IMAGE_HOST_PATTERN.test(new URL(src).hostname)
  }
  catch {
    return false
  }
}

export function isLocalClipboardImageSrc(src: string) {
  return src.startsWith(`data:`) || src.startsWith(`blob:`)
}

export function isPrivateOrLoopbackOrigin(src: string) {
  if (!src || isLocalClipboardImageSrc(src))
    return false
  try {
    const host = new URL(src, typeof window === `undefined` ? undefined : window.location.href).hostname.replace(/\.$/, ``)
    return /^(?:localhost|\[::1\]|(?:127|10)\.\d+\.\d+\.\d+|(?:172\.(?:1[6-9]|2\d|3[01])|192\.168|169\.254)\.\d+\.\d+)$/.test(host)
      || host.endsWith(`.local`)
  }
  catch {
    return false
  }
}

export function formatPrivateClipboardImagesHint(count: number) {
  return count > 0 ? `有 ${count} 张内网图片，微信粘贴时无法访问。请用「推送到草稿箱」，或配置公网图床后重新上传` : ``
}

export function isUnsafeClipboardImage(src: string, uploadError = ``) {
  return Boolean(uploadError) || isPrivateOrLoopbackOrigin(src) || (!isDirectWechatHostedImage(src) && !isMobiAssetLibraryUrl(src))
}

export function isBlockingClipboardImageFailure(uploadError: string, hasUploadConfig: boolean) {
  return hasUploadConfig && Boolean(uploadError.trim())
}

export function collectUnsafeClipboardImages(root: ParentNode): UnsafeClipboardImage[] {
  return Array.from(root.querySelectorAll<HTMLImageElement>(`img`))
    .map((image) => {
      const src = image.getAttribute(`src`)?.trim() || ``
      const error = image.getAttribute(`data-mp-upload-error`) || ``
      return {
        src,
        isLocal: isLocalClipboardImageSrc(src),
        error,
      }
    })
    .filter(item => isUnsafeClipboardImage(item.src, item.error))
}

export function collectUnsafeClipboardImagesFromHtml(html: string): UnsafeClipboardImage[] {
  if (!html || typeof document === `undefined`) {
    return []
  }
  const root = document.createElement(`div`)
  root.innerHTML = html
  return collectUnsafeClipboardImages(root)
}

export function countUnsafeClipboardImagesFromHtml(html: string) {
  return collectUnsafeClipboardImagesFromHtml(html).length
}

export function formatLostWechatImageHint(count: number) {
  if (count <= 0) {
    return ``
  }
  return `还有 ${count} 张不是公众号地址，微信可能留下或丢掉`
}

export function isConfiguredImageHost(imgHost: unknown) {
  return typeof imgHost === `string` && imgHost.trim() !== `` && imgHost !== `default`
}

export function isMobiAssetLibraryUrl(src: string) {
  return matchMobiAssetUrl(src, isAssetLibraryEnabled(), getImageOrigin())
}

export function formatMissingImageHostHint(count: number) {
  if (count <= 0) {
    return ``
  }
  return `还没选图床。这 ${count} 张会以外链贴出去，微信可能留下或丢掉`
}

export function resolveLostImageHint(input: {
  outputMatchesCurrentPost: boolean
  count: number
  imgHost?: unknown
  assetLibraryEnabled?: boolean
  html?: string
}) {
  if (!input.outputMatchesCurrentPost) {
    return ``
  }
  const images = input.html === undefined ? [] : collectUnsafeClipboardImagesFromHtml(input.html)
  const privateImages = images.filter(item => isPrivateOrLoopbackOrigin(item.src) && !item.isLocal)
  const privateHint = formatPrivateClipboardImagesHint(privateImages.length)
  if (input.assetLibraryEnabled ?? isAssetLibraryEnabled()) {
    if (input.html === undefined)
      return formatLostWechatImageHint(input.count)
    const otherImages = images.filter(item => !privateImages.includes(item))
    const unusable = otherImages.filter(item => !item.src || (!item.src.startsWith(`data:`) && !item.src.startsWith(`blob:`) && !/^https?:\/\//i.test(item.src)))
    const pending = otherImages.filter(item => item.isLocal)
    const external = otherImages.filter(item => !unusable.includes(item) && !pending.includes(item))
    const hints = privateHint ? [privateHint] : []
    if (unusable.length)
      hints.push(`有 ${unusable.length} 张图的地址用不了（相对地址或空地址），粘贴后会丢`)
    if (pending.length)
      hints.push(`有 ${pending.length} 张图还没上传完成`)
    if (external.length)
      hints.push(`有 ${external.length} 张外链图片，粘贴后公众号通常会自动转存`)
    return hints.join(`；`)
  }
  if (privateHint)
    return privateHint
  if (!isConfiguredImageHost(input.imgHost)) {
    return formatMissingImageHostHint(input.count)
  }
  return formatLostWechatImageHint(input.count)
}
