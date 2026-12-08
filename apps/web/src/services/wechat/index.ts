import type { WechatTransport } from './types'
import { createBrowserWechatTransport } from './browserTransport'

export {
  DEFAULT_MP_PROXY_ORIGIN,
  normalizeMpProxyOrigin,
  selectMpProxyOrigin,
} from './proxyOrigin'
export type { StableTokenInput, UploadImageInput, WechatTransport, WechatTransportKind } from './types'

let transport: WechatTransport | null = null

export function getWechatTransport(): WechatTransport {
  if (!transport) {
    transport = createBrowserWechatTransport()
  }

  return transport
}
