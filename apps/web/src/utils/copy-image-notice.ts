import { isAssetLibraryEnabled } from '@/services/api/feature'
import { collectUnsafeClipboardImagesFromHtml, formatPrivateClipboardImagesHint, isDirectWechatHostedImage, isMobiAssetLibraryUrl, isPrivateOrLoopbackOrigin } from '@/utils/clipboard-image-status'

const notifiedPosts = new Set<string>()

export function decideImageCopyNotice(html: string, postId: string) {
  const unsafe = collectUnsafeClipboardImagesFromHtml(html)
  const privateImages = unsafe.filter(item => isPrivateOrLoopbackOrigin(item.src))
  const privateHint = formatPrivateClipboardImagesHint(privateImages.length)
  if (!isAssetLibraryEnabled())
    return privateHint ? { level: `warning` as const, message: privateHint, duration: 10000 } : null
  const root = document.createElement(`div`)
  root.innerHTML = html
  const sources = Array.from(root.querySelectorAll(`img`), img => img.getAttribute(`src`)?.trim() ?? ``)
  if (!sources.length)
    return null
  if (!unsafe.length && sources.every(src => isMobiAssetLibraryUrl(src) || isDirectWechatHostedImage(src))) {
    if (notifiedPosts.has(postId))
      return { level: `silent` as const }
    notifiedPosts.add(postId)
    return { level: `info` as const, message: `图片在墨笔图片空间或公众号，已照常复制。`, duration: 4000 }
  }
  const otherImages = unsafe.filter(item => !privateImages.includes(item))
  const unusable = otherImages.filter(item => !item.src || (!item.isLocal && !/^https?:\/\//i.test(item.src)))
  const pending = otherImages.filter(item => item.isLocal)
  const failed = otherImages.filter(item => item.error && !unusable.includes(item) && !pending.includes(item))
  const external = otherImages.length - unusable.length - pending.length - failed.length
  const messages = privateHint ? [privateHint] : []
  if (unusable.length)
    messages.push(`有 ${unusable.length} 张图的地址用不了（相对地址或空地址），粘贴后会丢`)
  if (pending.length)
    messages.push(`有 ${pending.length} 张图还没上传完成`)
  if (failed.length)
    messages.push(`有 ${failed.length} 张图转存失败：${failed.map(item => item.error).join(`；`)}`)
  if (external)
    messages.push(`有 ${external} 张外链图片，粘贴后公众号通常会自动转存`)
  return { level: `warning` as const, message: messages.join(`；`), duration: 10000 }
}
