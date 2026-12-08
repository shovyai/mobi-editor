import { getRuntimeConfig } from '@/config/runtime-config'

export function isAssetLibraryEnabled() {
  return getRuntimeConfig().assetLibraryEnabled
}

export function thumbUrl(url: string) {
  if (!getRuntimeConfig().imgThumbs)
    return url
  return `${url}?x-oss-process=image/resize,m_lfit,w_320/quality,q_80/format,jpg`
}
