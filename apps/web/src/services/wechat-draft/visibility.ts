import { getRuntimeConfig } from '@/config/runtime-config'

export function shouldShowWechatDraftButton(draftFlag: string | boolean = getRuntimeConfig().wechatDraftEnabled, assetLibraryEnabled = getRuntimeConfig().assetLibraryEnabled) {
  return (draftFlag === true || draftFlag === `true`) && assetLibraryEnabled
}

export const PUSH_LABEL = `推送到草稿箱`
export const CONSENT_TEXT = `推送时 AppSecret 会经墨笔服务器转给微信换取接口凭证，服务器不保存它；文章和图片会上传到你的公众号素材。`
export const SUCCESS_TEXT = `已放进公众号草稿箱：到 mp.weixin.qq.com 打开草稿箱查看，发表前先在手机上预览`
export const DEVICE_WARNING = `保存在这台电脑的浏览器里，用这台电脑的人能看到；可随时删除`
export const HELP_STEPS = [
  `微信开发者平台 → 扫码登录 → 我的业务 → 公众号 → 开发密钥（AppID/AppSecret）和 API IP 白名单`,
  `把下面的出口 IP 加入白名单`,
  `首次使用可能触发一条管理员确认消息，管理员确认后再点一次推送`,
]
