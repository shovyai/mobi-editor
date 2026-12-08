/** 微信原样返回的 JSON，字段名保持下划线风格 */
export interface WechatStableTokenResult {
  access_token?: string
  expires_in?: number
  errcode?: number
  errmsg?: string
}

/** 小于 1MB 的 jpeg/png 走 uploadimg，其余走 add_material */
export type WechatUploadEndpoint = `uploadimg` | `add_material`

export interface WechatUploadImageResult {
  url?: string
  media_id?: string
  errcode?: number
  errmsg?: string
}
