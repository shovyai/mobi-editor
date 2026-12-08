interface MobiRuntimeConfig {
  assetLibraryEnabled?: boolean
  apiOrigin?: string
  imgOrigin?: string
  mpProxyOrigin?: string
  wechatDraftEnabled?: boolean
  imgThumbs?: boolean
}

declare global {
  interface Window {
    __MOBI_CONFIG__?: MobiRuntimeConfig
  }
}

export function getRuntimeConfig() {
  const runtime = typeof window === `undefined` ? undefined : window.__MOBI_CONFIG__
  return {
    assetLibraryEnabled: runtime?.assetLibraryEnabled ?? (import.meta.env.VITE_ASSET_LIBRARY_ENABLED === `true`),
    apiOrigin: runtime?.apiOrigin ?? import.meta.env.VITE_API_ORIGIN ?? ``,
    imgOrigin: runtime?.imgOrigin ?? import.meta.env.VITE_IMG_ORIGIN ?? ``,
    mpProxyOrigin: runtime?.mpProxyOrigin ?? import.meta.env.VITE_MP_PROXY_ORIGIN,
    wechatDraftEnabled: runtime?.wechatDraftEnabled ?? (import.meta.env.VITE_WECHAT_DRAFT_ENABLED === `true`),
    imgThumbs: runtime?.imgThumbs ?? (import.meta.env.VITE_IMG_THUMBS === `true`),
  }
}

export function getImageOrigin() {
  const config = getRuntimeConfig()
  return config.imgOrigin || (config.assetLibraryEnabled && typeof window !== `undefined` ? window.location.origin : ``)
}
