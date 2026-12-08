import { errorActionLabel } from '@/services/wechat-draft/progress'

export const IP_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$|^[0-9a-f:]+$/i

export const IP_WHITELIST_HINT = `这个公众号的 IP 白名单没配好`
export const IP_WHITELIST_SETTINGS_LABEL = `打开公众号推送账号设置`
export const LOCAL_EGRESS_NOTE = `API 在本机运行：请把这台电脑的公网 IP 加入白名单`

export function copyableIp(v?: string): string | null {
  if (typeof v !== `string`)
    return null
  const text = v.trim()
  if (!IP_RE.test(text))
    return null
  return text
}

export async function writeCopyableIp(value: string | undefined, writeText: (text: string) => Promise<void>) {
  const ip = copyableIp(value)
  if (!ip)
    return false
  await writeText(ip)
  return true
}

export interface PushFailurePanel {
  message: string
  code: string
  actionLabel: string
  openSettings: boolean
}

export function pushFailurePanel(input: { code?: string, message?: string, action?: string }): PushFailurePanel {
  if (input.code === `IP_WHITELIST`) {
    return {
      message: IP_WHITELIST_HINT,
      code: ``,
      actionLabel: IP_WHITELIST_SETTINGS_LABEL,
      openSettings: true,
    }
  }
  const action = input.action === `copy-ip` ? `` : (input.action ?? ``)
  return {
    message: input.message ?? ``,
    code: input.code ?? ``,
    actionLabel: errorActionLabel(action),
    openSettings: false,
  }
}

export function pushCheckNotice(result: { ok?: boolean, code?: string, message?: string }) {
  if (!result.ok && result.code === `IP_WHITELIST`)
    return { message: IP_WHITELIST_HINT, openSettings: true }
  return { message: result.message ?? ``, openSettings: false }
}

export function openDraftAccountSettings(store: { accountOpen: boolean, accountHelpOpen?: boolean }, help = false) {
  store.accountOpen = true
  if (help)
    store.accountHelpOpen = true
}

export function accountEgressHelp(hint?: string, egressIp?: string) {
  const ip = copyableIp(egressIp)
  return {
    ip,
    localNote: hint === `local` ? LOCAL_EGRESS_NOTE : ``,
    showCopy: ip != null,
  }
}

export function accountCheckNotice(result: { ok?: boolean, code?: string, message?: string }) {
  if (!result.ok && result.code === `IP_WHITELIST`)
    return { openHelp: true, message: IP_WHITELIST_HINT }
  return { openHelp: false, message: result.message ?? `` }
}
