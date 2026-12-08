import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { api } from '../apps/web/src/services/api/client'
import { thumbUrl } from '../apps/web/src/services/api/feature'
import { fitWithin } from '../apps/web/src/services/api/image-file'
import { CONSENT_KEY, readImageSpaceConsent, unsupportedImageMessage, writeImageSpaceConsent } from '../apps/web/src/services/api/image-space-rules'
import { FIELD_ORDER, postObject } from '../apps/web/src/services/api/oss-post'
import * as restoreChoiceRules from '../apps/web/src/services/api/restore-choice'

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`图片空间规则`, () => {
  it(`heic 有明确拒绝文案，svg、webp 放行给规范化`, () => {
    expect(unsupportedImageMessage(new File([`x`], `a.heic`, { type: `image/heic` }))).toContain(`兼容性最佳`)
    expect(unsupportedImageMessage(new File([`x`], `a.svg`, { type: `image/svg+xml` }))).toBe(``)
    expect(unsupportedImageMessage(new File([`x`], `a.webp`, { type: `image/webp` }))).toBe(``)
    expect(unsupportedImageMessage(new File([`x`], `a.jpg`, { type: `image/jpeg` }))).toBe(``)
  })

  it(`同意只记一次`, () => {
    localStorage.removeItem(CONSENT_KEY)
    expect(readImageSpaceConsent()).toBe(false)
    writeImageSpaceConsent()
    expect(readImageSpaceConsent()).toBe(true)
    expect(localStorage.getItem(CONSENT_KEY)).toBe(`1`)
  })

  it(`长边不超过 2560`, () => {
    expect(fitWithin(4000, 2000)).toEqual({ width: 2560, height: 1280 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it(`缩略图默认用原图`, () => {
    expect(thumbUrl(`https://img.example/a.jpg`)).toBe(`https://img.example/a.jpg`)
  })
})

describe(`oss 表单`, () => {
  it(`file 在最后，并带上缓存和展示头`, async () => {
    expect(FIELD_ORDER.indexOf(`Cache-Control`)).toBeGreaterThan(FIELD_ORDER.indexOf(`Content-Type`))
    expect(FIELD_ORDER.indexOf(`Content-Disposition`)).toBeGreaterThan(FIELD_ORDER.indexOf(`Cache-Control`))
    let sent: FormData | null = null
    class FakeXHR {
      upload = { onprogress: null as ((event: ProgressEvent) => void) | null }
      status = 204
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      open() {}
      send(body: FormData) {
        sent = body
        this.onload?.()
      }
    }
    vi.stubGlobal(`XMLHttpRequest`, FakeXHR)
    const file = new File([`jpeg`], `a.jpg`, { type: `image/jpeg` })
    await postObject(`http://127.0.0.1/upload`, {
      'key': `u/x/2026/09/abc.jpg`,
      'Content-Type': `image/jpeg`,
      'Cache-Control': `public, max-age=31536000, immutable`,
      'Content-Disposition': `inline`,
    }, file)
    const names = [...sent!.keys()]
    expect(names.at(-1)).toBe(`file`)
    expect(names).toContain(`Cache-Control`)
    expect(names).toContain(`Content-Disposition`)
  })
})

describe(`图片空间请求`, () => {
  it(`没有正文的 POST 也会送出 JSON 对象`, async () => {
    vi.stubEnv(`VITE_API_ORIGIN`, `http://127.0.0.1:8787`)
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ owner: { publicSlug: `abc` } }), {
      status: 200,
      headers: { 'Content-Type': `application/json` },
    }))
    vi.stubGlobal(`fetch`, fetchMock)
    await api.ensureOwner()
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`http://127.0.0.1:8787/v1/owner`)
    expect(init.body).toBe(`{}`)
    expect((init.headers as Record<string, string>)[`Content-Type`]).toBe(`application/json`)
    expect((init.headers as Record<string, string>)[`X-Mobi-Request`]).toBe(`1`)
  })
})

describe(`恢复空间选择`, () => {
  it.each([
    [{ currentAssets: 3, currentHasRecoveryCode: false }, true],
    [{ currentAssets: 3, currentHasRecoveryCode: true }, false],
    [{ currentAssets: 0, currentHasRecoveryCode: false }, false],
    [{ currentAssets: 0, currentHasRecoveryCode: true }, false],
  ])(`仅在有图片且无恢复码时先警告 %#`, (choice, expected) => {
    expect(restoreChoiceRules.shouldWarnBeforeSwitch(choice)).toBe(expected)
  })

  it(`保存恢复码后保留目标并允许正常切换`, () => {
    let state: restoreChoiceRules.RestoreChoiceState = { targetCode: ``, choice: null, switchWarningOpen: false }
    const switches: string[] = []
    let recoveryDialogOpened = false
    const dispatch = (event: restoreChoiceRules.RestoreChoiceEvent) => {
      const result = restoreChoiceRules.transitionRestoreChoice(state, event)
      state = result.state
      if (result.effect === `switch`)
        switches.push(state.targetCode)
      if (result.effect === `openRecoveryDialog`)
        recoveryDialogOpened = true
    }

    dispatch({
      type: `needsChoice`,
      targetCode: `MOBI-TARGET-CODE`,
      choice: { currentAssets: 3, currentHasRecoveryCode: false },
    })
    dispatch({ type: `requestSwitch` })
    expect(state.switchWarningOpen).toBe(true)
    expect(switches).toEqual([])

    dispatch({ type: `openRecoveryDialog` })
    expect(recoveryDialogOpened).toBe(true)
    expect(switches).toEqual([])

    // 生成并看到恢复码后直接关闭弹窗，没有“我已保存”事件。
    dispatch({ type: `requestSwitch` })
    expect(state.switchWarningOpen).toBe(true)
    expect(state.choice?.currentHasRecoveryCode).toBe(false)
    expect(switches).toEqual([])

    dispatch({ type: `recoveryCodeSaved` })
    expect(state).toEqual({
      targetCode: `MOBI-TARGET-CODE`,
      choice: { currentAssets: 3, currentHasRecoveryCode: true },
      switchWarningOpen: false,
    })
    expect(switches).toEqual([])

    dispatch({ type: `requestSwitch` })
    expect(switches).toEqual([`MOBI-TARGET-CODE`])
  })

  it(`明确仍然切换可越过恢复码警告`, () => {
    const transition = restoreChoiceRules.transitionRestoreChoice
    const choice = { currentAssets: 3, currentHasRecoveryCode: false }
    const waiting = transition(
      { targetCode: `MOBI-TARGET-CODE`, choice, switchWarningOpen: true },
      { type: `confirmSwitch` },
    )

    expect(waiting.effect).toBe(`switch`)
    expect(waiting.state.targetCode).toBe(`MOBI-TARGET-CODE`)
  })

  it(`仅由我已保存事件解除警告并使用固定目标切换一次`, async () => {
    vi.stubGlobal(`ref`, <T>(value: T) => ({ value }))
    vi.doMock(`@/stores/owner`, () => ({ useOwnerStore: vi.fn() }))
    const imageSpace = await import(`../apps/web/src/services/api/image-space`)
    expect(imageSpace.recoveryCodeSavedVersion).toBeDefined()
    expect(imageSpace.confirmRecoveryCodeSaved).toBeTypeOf(`function`)
    const initialVersion = imageSpace.recoveryCodeSavedVersion.value
    let state: restoreChoiceRules.RestoreChoiceState = { targetCode: ``, choice: null, switchWarningOpen: false }
    const switches: string[] = []
    let handledVersion = initialVersion
    const dispatch = (event: restoreChoiceRules.RestoreChoiceEvent) => {
      const result = restoreChoiceRules.transitionRestoreChoice(state, event)
      state = result.state
      if (result.effect === `switch`)
        switches.push(result.state.targetCode)
    }
    const handleSavedEvents = () => {
      if (imageSpace.recoveryCodeSavedVersion.value === handledVersion)
        return
      handledVersion = imageSpace.recoveryCodeSavedVersion.value
      dispatch({ type: `recoveryCodeSaved` })
    }

    dispatch({
      type: `needsChoice`,
      targetCode: `MOBI-FIXED-TARGET`,
      choice: { currentAssets: 3, currentHasRecoveryCode: false },
    })
    dispatch({ type: `requestSwitch` })
    dispatch({ type: `openRecoveryDialog` })

    // 查看恢复码后用 X、Escape 或遮罩关闭，不会发布确认事件。
    handleSavedEvents()
    expect(state.switchWarningOpen).toBe(true)
    expect(state.choice?.currentHasRecoveryCode).toBe(false)
    expect(state.targetCode).toBe(`MOBI-FIXED-TARGET`)
    expect(switches).toEqual([])

    imageSpace.confirmRecoveryCodeSaved()
    handleSavedEvents()
    expect(imageSpace.recoveryCodeSavedVersion.value).toBe(initialVersion + 1)
    expect(state.switchWarningOpen).toBe(false)
    expect(state.choice?.currentHasRecoveryCode).toBe(true)

    dispatch({ type: `requestSwitch` })
    expect(switches).toEqual([`MOBI-FIXED-TARGET`])
  })

  it(`恢复码弹窗与图库连接明确保存事件`, () => {
    const library = source(`apps/web/src/components/assets/ImageSpaceLibrary.vue`)
    const dialog = source(`apps/web/src/components/assets/RecoveryCodeDialog.vue`)

    expect(library).not.toContain(`watch(() => owner.owner?.hasRecoveryCode`)
    expect(library).toContain(`watch(recoveryCodeSavedVersion`)
    expect(dialog).toContain(`confirmRecoveryCodeSaved()`)
    expect(dialog.indexOf(`confirmRecoveryCodeSaved()`)).toBeGreaterThan(dialog.indexOf(`function saved()`))
  })

  it(`警告文案准确且保存按钮排在继续切换前`, () => {
    const library = source(`apps/web/src/components/assets/ImageSpaceLibrary.vue`)
    expect(library).toContain(`当前空间还没有恢复码。切换后这台设备就找不回这 {{ choice.currentAssets }} 张图（已经插进文章的图不受影响）。先保存恢复码？`)
    expect(library.indexOf(`先保存恢复码`)).toBeLessThan(library.indexOf(`仍然切换`))
  })
})

describe(`移动端恢复入口`, () => {
  it(`我的图片在移动端打开现有图片对话框，并显示完整恢复流程`, () => {
    const entry = source(`apps/web/src/components/assets/AccountEntry.vue`)
    const panel = source(`apps/web/src/components/assets/ImageSpacePanel.vue`)
    expect(entry).toContain(`ui.isMobile`)
    expect(entry).toContain(`ui.openUploadImgDialog()`)
    expect(panel).toContain(`ImageSpaceLibrary`)
    expect(panel).toContain(`<ImageSpaceLibrary v-if="isMobile" />`)
  })
})

describe(`图片空间页面文案`, () => {
  it(`打开图库不会创建空间，压缩库按需加载`, () => {
    const library = source(`apps/web/src/components/assets/ImageSpaceLibrary.vue`)
    const upload = source(`apps/web/src/composables/useImageUpload.ts`)
    const owner = source(`apps/web/src/stores/owner.ts`)
    expect(library).toContain(`还没有图片。在正文里粘贴、拖入或插入图片，会自动存到这里。`)
    expect(library).toContain(`已有恢复码？`)
    expect(library).toContain(`合并到恢复的空间`)
    expect(library).toContain(`owner.refresh`)
    expect(library).not.toContain(`ensure(`)
    expect(owner).toContain(`api.owner()`)
    expect(owner).toContain(`api.ensureOwner()`)
    expect(upload).toContain(`await import(\`browser-image-compression\`)`)
    expect(upload).not.toContain(`import imageCompression`)
    const recovery = source(`apps/web/src/components/assets/RecoveryCodeDialog.vue`)
    expect(recovery).toContain(`旧码失效`)
    expect(recovery).toContain(`复制`)
    expect(recovery).toContain(`下载 .txt`)
    expect(recovery).toContain(`我已保存`)
    const panel = source(`apps/web/src/components/assets/ImageSpacePanel.vue`)
    expect(panel).not.toContain(`图床`)
  })
})
