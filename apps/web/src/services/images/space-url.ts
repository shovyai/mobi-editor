/** 地址是否已经在当前用户的图片空间里（`<IMG_ORIGIN>/u/<slug>/...`） */
export function isSpaceUrl(url: string, imgOrigin: string, slug: string | null | undefined) {
  if (!slug || !imgOrigin)
    return false
  const base = imgOrigin.replace(/\/$/, ``)
  return url.startsWith(`${base}/u/${slug}/`)
}

/** 地址是否位于图片空间域名的 `/u/` 路径下（不区分是谁的空间） */
function isUnderSpaceOrigin(url: string, imgOrigin: string) {
  if (!imgOrigin)
    return false
  return url.startsWith(`${imgOrigin.replace(/\/$/, ``)}/u/`)
}

/**
 * 需要自动转存的图：http(s) 外链和 data 图。
 * 公众号自己的图（mmbiz）推送时本来就能用，不转；相对路径没法取，不转。
 * slug 未知（owner 还没从服务器恢复）时无法判断是不是「我的」空间，
 * 但图片空间域名 `/u/` 下的地址一定是我们自己存的，当外链入队只会被代取接口拒绝，所以也不转。
 */
export function needsTransfer(url: string, imgOrigin: string, slug: string | null | undefined) {
  if (/^data:image\//i.test(url))
    return true
  if (!/^https?:\/\//i.test(url))
    return false
  if (/^https?:\/\/mmbiz\.(?:qpic|qlogo)\.cn\//i.test(url))
    return false
  if (!slug && isUnderSpaceOrigin(url, imgOrigin))
    return false
  return !isSpaceUrl(url, imgOrigin, slug)
}
