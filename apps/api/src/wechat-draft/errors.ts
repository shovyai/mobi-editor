export type DraftAction = `open-settings` | `open-help` | `copy-wechat` | `retry`

export interface DraftErrorBody {
  code: string
  wxErrcode?: number
  message: string
  action?: DraftAction
  ip?: string
}

const IP_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$|^[0-9a-f:]+$/i

export function copyableEgressIp(value?: string) {
  const text = value?.trim() ?? ``
  return IP_RE.test(text) ? text : ``
}

const ADMIN_CONFIRM = new Set([89501, 89502, 89503, 89504, 89505])

export function mapWechatError(wxErrcode: number, options: {
  egressIp?: string
  imageIndex?: number
} = {}): DraftErrorBody {
  const imageIndex = options.imageIndex

  if (wxErrcode === 40013 || wxErrcode === 40125) {
    return {
      code: `INVALID_CREDENTIALS`,
      wxErrcode,
      message: `AppID 或 AppSecret 不对，请到微信开发者平台核对`,
    }
  }
  if (wxErrcode === 40243) {
    return {
      code: `SECRET_FROZEN`,
      wxErrcode,
      message: `AppSecret 已冻结，请在微信开发者平台解冻（约 10 分钟生效）`,
    }
  }
  if (wxErrcode === 40164 || wxErrcode === 61004) {
    const ip = copyableEgressIp(options.egressIp)
    return {
      code: `IP_WHITELIST`,
      wxErrcode,
      message: `这个公众号的 IP 白名单没配好`,
      action: `open-settings`,
      ...(ip ? { ip } : {}),
    }
  }
  if (ADMIN_CONFIRM.has(wxErrcode)) {
    return {
      code: `ADMIN_CONFIRM`,
      wxErrcode,
      message: `公众号管理员会收到一条确认消息，确认后再点一次推送`,
      action: `retry`,
    }
  }
  if (wxErrcode === 89506 || wxErrcode === 89507) {
    return {
      code: `ADMIN_DENIED`,
      wxErrcode,
      message: `管理员拒绝了这次调用，24/1 小时后再试，或把 IP 加入白名单`,
    }
  }
  if (wxErrcode === 48001) {
    return {
      code: `API_UNAUTHORIZED`,
      wxErrcode,
      message: `这个公众号没有草稿箱接口权限（常见于未认证的个人号）。可以继续用「复制到公众号」`,
      action: `copy-wechat`,
    }
  }
  if (wxErrcode === 40001 || wxErrcode === 42001) {
    return {
      code: `TOKEN`,
      wxErrcode,
      message: `接口凭证失效，请重试`,
      action: `retry`,
    }
  }
  if (wxErrcode === 45009) {
    return {
      code: `QUOTA`,
      wxErrcode,
      message: `微信接口今天的次数用完了，请稍后`,
    }
  }
  if (wxErrcode === 45011) {
    return {
      code: `QUOTA`,
      wxErrcode,
      message: `微信接口调用太频繁，请稍后`,
    }
  }
  if (wxErrcode === 40005 || wxErrcode === 40009) {
    const which = imageIndex ? `第 ${imageIndex} 张图` : `图片`
    return {
      code: `BAD_IMAGE`,
      wxErrcode,
      message: `${which}格式或尺寸不被微信接受`,
    }
  }
  if (wxErrcode === 45002) {
    return {
      code: `CONTENT_TOO_LONG`,
      wxErrcode,
      message: `正文超过微信草稿上限，请把文章拆成几篇再推送`,
    }
  }
  if (wxErrcode === 45003) {
    return {
      code: `TITLE_TOO_LONG`,
      wxErrcode,
      message: `标题超过 32 个字`,
    }
  }
  if (wxErrcode === 45004) {
    return {
      code: `DIGEST_TOO_LONG`,
      wxErrcode,
      message: `摘要超过 120 个字`,
    }
  }
  if (wxErrcode === 45166) {
    return {
      code: `INVALID_CONTENT`,
      wxErrcode,
      message: `正文内容无效，请检查后再推送`,
    }
  }
  if (wxErrcode === 40007) {
    return {
      code: `BAD_COVER`,
      wxErrcode,
      message: `封面没有被微信接受，请另选一张图片`,
      action: `retry`,
    }
  }
  if (wxErrcode === -1) {
    return {
      code: `WX_BUSY`,
      wxErrcode,
      message: `微信接口暂时不可用，请稍后再试`,
      action: `retry`,
    }
  }
  return {
    code: `WX_UNKNOWN`,
    wxErrcode,
    message: `微信返回 ${wxErrcode}`,
  }
}

export function localError(code: string, message: string, action?: DraftAction, wxErrcode?: number): DraftErrorBody {
  return { code, message, action, ...(wxErrcode == null ? {} : { wxErrcode }) }
}
