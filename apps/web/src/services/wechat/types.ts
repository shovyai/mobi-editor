import type {
  WechatStableTokenResult,
  WechatUploadEndpoint,
  WechatUploadImageResult,
} from '@mobi/shared/types/wechat'

export type WechatTransportKind = `browser`

export interface StableTokenInput {
  appID: string
  appsecret: string
  proxyOrigin: string
}

export interface UploadImageInput {
  accessToken: string
  proxyOrigin: string
  endpoint: WechatUploadEndpoint
  file: File
}

/**
 * 浏览器通过 mp-proxy 调用微信接口，上层代码只依赖这个接口。
 */
export interface WechatTransport {
  readonly kind: WechatTransportKind
  /** 发请求前拦截无法从当前页面访问的代理地址 */
  assertConfigUsable: (proxyOrigin: string) => void
  requestStableToken: (input: StableTokenInput) => Promise<WechatStableTokenResult>
  uploadImage: (input: UploadImageInput) => Promise<WechatUploadImageResult>
  /** 复制链路回源抓远程图片的地址前缀，空串表示只能直连 */
  resolveImageFetchOrigin: (proxyOrigin: string) => string
  /** mmbiz 有防盗链，返回 true 时要给上传结果套一层图片代理，预览才显示得出来 */
  needsImageDisplayProxy: (proxyOrigin: string) => boolean
}
