export const DRAFT_ACCOUNTS_KEY = `mobi_wx_draft_accounts_v1`

export interface DraftAccount {
  appid: string
  secret: string
  label?: string
}

function isAccount(value: unknown): value is DraftAccount {
  if (!value || typeof value !== `object`)
    return false
  const record = value as Record<string, unknown>
  return typeof record.appid === `string` && typeof record.secret === `string`
}

export function readDeviceAccounts(storage: Pick<Storage, `getItem`> = localStorage): DraftAccount[] {
  try {
    const raw = storage.getItem(DRAFT_ACCOUNTS_KEY)
    if (!raw)
      return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed))
      return []
    return parsed.filter(isAccount).map(item => ({
      appid: item.appid,
      secret: item.secret,
      ...(item.label ? { label: item.label } : {}),
    }))
  }
  catch {
    return []
  }
}

export function writeDeviceAccounts(accounts: DraftAccount[], storage: Pick<Storage, `setItem` | `removeItem`> = localStorage) {
  try {
    if (!accounts.length)
      storage.removeItem(DRAFT_ACCOUNTS_KEY)
    else
      storage.setItem(DRAFT_ACCOUNTS_KEY, JSON.stringify(accounts))
  }
  catch {
    // 浏览器拒绝写入时，调用方仍可使用内存里的账号。
  }
}

export function accountCaption(account: { appid: string, label?: string }) {
  const label = account.label?.trim()
  if (label)
    return label
  return account.appid.slice(-4)
}

export function upsertAccount(accounts: DraftAccount[], account: DraftAccount) {
  const next = accounts.filter(item => item.appid !== account.appid)
  next.unshift(account)
  return next
}
