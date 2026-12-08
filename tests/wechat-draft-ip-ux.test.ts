import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { HELP_STEPS } from '@/services/wechat-draft/visibility'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

const IP_TEXT = /\d{1,3}(\.\d{1,3}){3}/
const LOCAL_NOTE = `API 在本机运行：请把这台电脑的公网 IP 加入白名单`
const SHORT_HINT = `这个公众号的 IP 白名单没配好`
const SETTINGS_LABEL = `打开公众号推送账号设置`

async function loadIp() {
  try {
    const spec = `@/services/wechat-draft/ip`
    return await import(/* @vite-ignore */ spec) as typeof import('@/services/wechat-draft/ip')
  }
  catch {
    return null
  }
}

describe(`公众号草稿推送的 IP 白名单交互`, () => {
  it(`推送弹窗遇到白名单错误时只留短句和去设置的按钮`, async () => {
    const dialog = readSource(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    const templateAt = dialog.indexOf(`<template>`)
    const accountAt = dialog.indexOf(`v-if="store.pushAccount"`, templateAt)
    const whitelistAt = dialog.indexOf(`v-if="whitelistCheck"`, accountAt)
    const accountBranch = dialog.slice(accountAt, whitelistAt)
    expect(accountBranch).toContain(`v-else`)
    expect(accountBranch).toContain(`先在设置里填公众号 AppID / AppSecret`)
    expect(dialog).toContain(`pushFailurePanel`)
    expect(dialog).toContain(`pushCheckNotice`)
    expect(dialog).toContain(SETTINGS_LABEL)
    expect(dialog).toContain(`openDraftAccountSettings`)
    expect(dialog).not.toContain(`复制 IP`)
    expect(dialog).not.toContain(`copyIp`)
    expect(dialog).not.toContain(`shownEgressIp`)
    expect(dialog).not.toContain(`listAccounts`)
    expect(dialog).not.toContain(`store.egressIp`)
    const failedAt = dialog.indexOf(`store.phase === 'failed'`)
    const failedBlock = dialog.slice(failedAt, dialog.indexOf(`store.phase === 'running'`, failedAt))
    expect(failedBlock).toContain(`failurePanel.message`)
    expect(failedBlock).not.toContain(`store.errorMessage`)
    expect(failedBlock).not.toContain(`store.errorCode`)
    expect(failedBlock).not.toContain(`copy-ip`)

    const ip = await loadIp()
    expect(ip, `缺少 services/wechat-draft/ip.ts`).not.toBeNull()
    if (!ip)
      return
    const panel = ip.pushFailurePanel({
      code: `IP_WHITELIST`,
      message: `请把 198.51.100.20 加入公众号的 API IP 白名单（微信开发者平台 → 我的业务 → 公众号 → 开发密钥/IP 白名单）`,
      action: `copy-ip`,
    })
    const visible = [panel.message, panel.code, panel.actionLabel].join(`\n`)
    expect(visible).not.toMatch(IP_TEXT)
    expect(visible).not.toContain(`复制 IP`)
    expect(visible).not.toContain(`IP_WHITELIST`)
    expect(visible).not.toContain(`API IP 白名单`)
    expect(panel.message).toBe(SHORT_HINT)
    expect(panel.actionLabel).toBe(SETTINGS_LABEL)
    expect(panel.openSettings).toBe(true)
    const store = { accountOpen: false, accountHelpOpen: false }
    ip.openDraftAccountSettings(store)
    expect(store.accountOpen).toBe(true)

    const check = ip.pushCheckNotice({
      ok: false,
      code: `IP_WHITELIST`,
      message: `请把 198.51.100.20 加入公众号的 API IP 白名单`,
    })
    expect(check.message).toBe(SHORT_HINT)
    expect(check.message).not.toMatch(IP_TEXT)
    expect(check.openSettings).toBe(true)
  })

  it(`复制出来的是光秃秃的 IP，说明文字什么都不写`, async () => {
    const account = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    expect(account).toContain(`writeCopyableIp(store.egressIp`)
    expect(account).toContain(`v-if="copyableIp(store.egressIp)"`)
    expect(account).not.toContain(`clipboard.writeText(store.egressIp)`)
    const store = readSource(`apps/web/src/stores/wechatDraft.ts`)
    expect(store).toContain(`egressIp = ref(\`\`)`)
    expect(store).toContain(`egressHint`)
    expect(store).not.toContain(`请联系墨笔获取`)

    const ip = await loadIp()
    expect(ip, `缺少 services/wechat-draft/ip.ts`).not.toBeNull()
    if (!ip)
      return
    const writeText = vi.fn(async (_value: string) => {})
    vi.stubGlobal(`navigator`, { clipboard: { writeText } })

    expect(ip.copyableIp(`198.51.100.20`)).toBe(`198.51.100.20`)
    await ip.writeCopyableIp(`198.51.100.20`, writeText)
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]?.[0]).toBe(`198.51.100.20`)

    await ip.writeCopyableIp(` 198.51.100.20 `, writeText)
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(writeText.mock.calls[1]?.[0]).toBe(`198.51.100.20`)

    writeText.mockClear()
    for (const value of [LOCAL_NOTE, `请联系墨笔获取`, ``, undefined]) {
      expect(ip.copyableIp(value)).toBeNull()
      await ip.writeCopyableIp(value, writeText)
    }
    expect(writeText).not.toHaveBeenCalled()
  })

  it(`设置帮助保留步骤，本机说明是普通文字且不能复制`, async () => {
    const account = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    expect(account).toContain(`HELP_STEPS`)
    expect(account).toContain(`egressHint === 'local'`)
    expect(account).toContain(LOCAL_NOTE)
    const noteAt = account.indexOf(LOCAL_NOTE)
    const aroundNote = account.slice(Math.max(0, noteAt - 180), noteAt + LOCAL_NOTE.length)
    expect(aroundNote).not.toContain(`<code`)
    const codeBlock = account.slice(account.indexOf(`v-if="copyableIp(store.egressIp)"`))
    expect(codeBlock.startsWith(`v-if="copyableIp(store.egressIp)"`)).toBe(true)
    expect(codeBlock).toContain(`<code`)
    expect(codeBlock).toContain(`复制 IP`)
    expect(codeBlock.includes(LOCAL_NOTE)).toBe(false)

    const ip = await loadIp()
    expect(ip, `缺少 services/wechat-draft/ip.ts`).not.toBeNull()
    if (!ip)
      return
    expect(HELP_STEPS[0]).toContain(`API IP 白名单`)
    const local = ip.accountEgressHelp(`local`, LOCAL_NOTE)
    expect(local.localNote).toBe(LOCAL_NOTE)
    expect(local.ip).toBeNull()
    expect(local.showCopy).toBe(false)
    const known = ip.accountEgressHelp(`server`, ` 198.51.100.20 `)
    expect(known.ip).toBe(`198.51.100.20`)
    expect(known.showCopy).toBe(true)
    expect(known.localNote).toBe(``)
    const settingsCheck = ip.accountCheckNotice({
      ok: false,
      code: `IP_WHITELIST`,
      message: `请把 198.51.100.20 加入公众号的 API IP 白名单`,
    })
    expect(settingsCheck.openHelp).toBe(true)
    expect(settingsCheck.message).not.toMatch(IP_TEXT)
  })
})
