import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/services/api/client'
import { accountCaption, DRAFT_ACCOUNTS_KEY, readDeviceAccounts, upsertAccount, writeDeviceAccounts } from '@/services/wechat-draft/accounts'
import { captureClipboardHtml } from '@/services/wechat-draft/capture'
import { compressCoverFile } from '@/services/wechat-draft/cover'
import { createSubmitGate, formatDraftClientError, shouldKeepDraftJob } from '@/services/wechat-draft/guard'
import { resetOutputLockForTests, withOutputLock } from '@/services/wechat-draft/output-lock'
import { chooseDefaultCover, codePointLength, describeImage, dropBlockedImages, inspectDraftImages, listDraftImages, readPreviewHtml, rowsBlockMessage, spaceMissingPreviewMessage, validateDraftFields } from '@/services/wechat-draft/preflight'
import { errorActionLabel, imageErrorDetail, overallStatus, pollDraftJob, stepText } from '@/services/wechat-draft/progress'
import { draftTelemetry } from '@/services/wechat-draft/telemetry'
import { PUSH_LABEL, shouldShowWechatDraftButton, SUCCESS_TEXT } from '@/services/wechat-draft/visibility'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`推送到草稿箱的网页`, () => {
  beforeEach(() => {
    resetOutputLockForTests()
    localStorage.clear()
  })

  it(`公众号推送暂时下架：开发服务器也不再默认打开草稿开关`, () => {
    const vite = readSource(`apps/web/vite.config.ts`)
    expect(vite).toContain(`VITE_ASSET_LIBRARY_ENABLED`)
    expect(vite).not.toContain(`VITE_WECHAT_DRAFT_ENABLED`)
  })

  it(`按钮要同时打开草稿开关和图片空间`, () => {
    expect(shouldShowWechatDraftButton(undefined, true)).toBe(false)
    expect(shouldShowWechatDraftButton(`false`, true)).toBe(false)
    expect(shouldShowWechatDraftButton(`true`, false)).toBe(false)
    expect(shouldShowWechatDraftButton(`true`, true)).toBe(true)
    const button = readSource(`apps/web/src/components/wechat-draft/WechatDraftPushButton.vue`)
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    expect(button).toContain(`shouldShowWechatDraftButton()`)
    expect(button).toContain(`aria-label`)
    expect(button).toContain(`PUSH_LABEL`)
    expect(PUSH_LABEL).toBe(`推送到草稿箱`)
    expect(header).toContain(`<WechatDraftPushButton`)
    expect(readSource(`apps/web/src/views/PublishView.vue`)).toContain(`推送到草稿箱`)
  })

  it(`预检拦住未上传的图片，并提示 SVG 和字数`, () => {
    const dataUrl = inspectDraftImages(`<img src="data:image/png;base64,aaaa"><img src="blob:http://local/1"><img src="relative.jpg">`)
    expect(dataUrl.blockedCount).toBe(3)
    expect(dataUrl.blockedMessage).toContain(`3`)
    expect(dataUrl.blockedMessage).toContain(`图片空间`)
    const svg = inspectDraftImages(`<p><svg><rect /></svg><img src="https://mmbiz.qpic.cn/a.jpg"></p>`)
    expect(svg.blockedCount).toBe(0)
    expect(svg.svgWarning).toContain(`SVG`)
    expect(codePointLength(`标`.repeat(32))).toBe(32)
    expect(codePointLength(`标`.repeat(33))).toBe(33)
    expect(validateDraftFields({
      title: `标`.repeat(33),
      author: ``,
      digest: ``,
      appid: `wx0123456789abcdef`,
      secret: `test_secret_not_real`,
      consent: true,
      hasCover: true,
    })).toContain(`32`)
  })

  it(`抓取复制 HTML 时总会恢复预览，并挡住并发`, async () => {
    document.body.innerHTML = `<section id="output">预览</section>`
    const processClipboardContent = vi.fn(async () => {
      document.getElementById(`output`)!.innerHTML = `<p>处理后</p>`
    })
    const html = await captureClipboardHtml({
      processClipboardContent,
      primaryColor: `#336699`,
      readPayload: output => output.innerHTML,
      restoreHtml: `预览`,
    })
    expect(processClipboardContent).toHaveBeenCalledWith(`#336699`)
    expect(html).toBe(`<p>处理后</p>`)
    expect(document.getElementById(`output`)!.innerHTML).toBe(`预览`)

    processClipboardContent.mockRejectedValueOnce(new Error(`处理失败`))
    document.getElementById(`output`)!.innerHTML = `临时`
    await expect(captureClipboardHtml({
      processClipboardContent,
      primaryColor: `#336699`,
      readPayload: output => output.innerHTML,
      restoreHtml: `恢复后`,
    })).rejects.toThrow(`处理失败`)
    expect(document.getElementById(`output`)!.innerHTML).toBe(`恢复后`)

    let release: () => void = () => {}
    const first = withOutputLock(() => new Promise<void>((resolve) => {
      release = resolve
    }))
    await expect(withOutputLock(async () => `second`)).rejects.toThrow(`预览正在处理`)
    release()
    await first

    const composable = readSource(`apps/web/src/composables/useWechatDraftPush.ts`)
    expect(composable).toContain(`processClipboardContent`)
    expect(composable).toContain(`buildWeChatClipboardPayload`)
    expect(composable).toContain(`readWechatDraftHtml`)
    expect(readSource(`apps/web/src/services/wechat-draft/capture.ts`)).toContain(`innerHTML = deps.restoreHtml`)
  })

  it(`只这次不写本地存储，记住在设备上可以写入和删除`, () => {
    const session = upsertAccount([], { appid: `wx0123456789abcdef`, secret: `test_secret_not_real` })
    expect(localStorage.getItem(DRAFT_ACCOUNTS_KEY)).toBeNull()
    expect(session).toHaveLength(1)

    writeDeviceAccounts(upsertAccount([], { appid: `wx0123456789abcdef`, secret: `test_secret_not_real`, label: `测试号` }))
    expect(readDeviceAccounts()[0]?.appid).toBe(`wx0123456789abcdef`)
    writeDeviceAccounts(readDeviceAccounts().filter(item => item.appid !== `wx0123456789abcdef`))
    expect(localStorage.getItem(DRAFT_ACCOUNTS_KEY)).toBeNull()
    const store = readSource(`apps/web/src/stores/wechatDraft.ts`)
    expect(store).toContain(`remember.value === \`session\``)
    expect(store).toContain(`writeDeviceAccounts`)

    const throwing = {
      getItem: () => {
        throw new Error(`denied`)
      },
      setItem: () => {
        throw new Error(`denied`)
      },
      removeItem: () => {
        throw new Error(`denied`)
      },
    }
    expect(readDeviceAccounts(throwing)).toEqual([])
    expect(() => writeDeviceAccounts([{ appid: `wx0123456789abcdef`, secret: `x` }], throwing)).not.toThrow()
  })

  it(`进度、错误操作和复制 IP`, async () => {
    expect(stepText(`token`, { done: 0, total: 2 })).toContain(`凭证`)
    expect(stepText(`images`, { done: 1, total: 3 })).toBe(`图片 1/3`)
    expect(stepText(`cover`, { done: 3, total: 3 })).toContain(`封面`)
    expect(stepText(`draft`, { done: 3, total: 3 })).toContain(`草稿`)
    expect(errorActionLabel(`copy-ip`)).toBe(`复制 IP`)
    expect(errorActionLabel(`copy-wechat`)).toBe(`复制到公众号`)

    const seen: string[] = []
    const result = await pollDraftJob(`job-1`, {
      timeoutMs: 3000,
      intervalMs: 1500,
      sleep: async () => {},
      async getJob() {
        seen.push(`poll`)
        if (seen.length < 2)
          return { status: `images`, progress: { done: seen.length, total: 2 } }
        return { status: `failed`, progress: { done: 1, total: 2 }, error: { message: `请把 203.0.113.10 加入白名单`, action: `copy-ip`, wxErrcode: 40164 } }
      },
      onUpdate(job) {
        seen.push(stepText(job.status, job.progress))
      },
    })
    expect(result.error?.action).toBe(`copy-ip`)
    expect(seen).toContain(`图片 1/2`)

    const copied: string[] = []
    vi.stubGlobal(`navigator`, { clipboard: { writeText: async (value: string) => copied.push(value) } })
    await navigator.clipboard.writeText(`203.0.113.10`)
    expect(copied).toEqual([`203.0.113.10`])
    const dialog = readSource(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(dialog).toContain(`{{ SUCCESS_TEXT }}`)
    expect(SUCCESS_TEXT).toBe(`已放进公众号草稿箱：到 mp.weixin.qq.com 打开草稿箱查看，发表前先在手机上预览`)
    expect(dialog).not.toContain(`复制 IP`)
    expect(readSource(`apps/web/src/components/publish/AccountDrawer.vue`)).toContain(`复制 IP`)
    const button = readSource(`apps/web/src/components/wechat-draft/WechatDraftPushButton.vue`)
    expect(button).toContain(`subscribeCaptureLock`)
    expect(button).not.toContain(`watchOutputElement`)
    expect(dialog).toContain(`重试失败的图片`)
    expect(dialog).toContain(`跳过这些图继续`)
    expect(dialog).toContain(`再推一份`)
    expect(readSource(`apps/web/src/stores/wechatDraft.ts`)).toContain(`jobId`)
    expect(shouldKeepDraftJob(`running`)).toBe(true)
    expect(shouldKeepDraftJob(`needs_attention`)).toBe(true)
    expect(shouldKeepDraftJob(`done`)).toBe(false)
    const gate = createSubmitGate()
    expect(gate.enter()).toBe(true)
    expect(gate.enter()).toBe(false)
    gate.leave()
    expect(overallStatus({ done: 3, total: 8 }, 1_000, 43_000)).toBe(`第 3/8 张 · 已用 42 秒`)
  })

  it(`慢任务超过 120 秒仍等到完成`, async () => {
    let now = 0
    let polls = 0
    const result = await pollDraftJob(`slow-job`, {
      intervalMs: 2_000,
      now: () => now,
      sleep: async (ms) => {
        now += ms
      },
      async getJob() {
        polls += 1
        now += 2_000
        if (now < 150_000)
          return { status: `images`, progress: { done: 1, total: 2 }, startedAt: 0, deadlineAt: 200_000 }
        return { status: `done`, progress: { done: 2, total: 2 }, result: { mediaId: `draft-media-id` } }
      },
      onUpdate() {},
    })
    expect(result.status).toBe(`done`)
    expect(result.error?.code).not.toBe(`JOB_LOST`)
    expect(polls).toBeGreaterThan(10)
  })

  it(`封面和正文图按来源选择`, async () => {
    const rows = listDraftImages(
      `<img src="http://127.0.0.1:8787/u/a.png"><img src="https://mmbiz.qpic.cn/b.jpg"><img src="https://images.example.test/c.png">`,
      `http://127.0.0.1:8787`,
    )
    expect(rows.map(row => row.kind)).toEqual([`space`, `mmbiz`, `external`])
    expect(chooseDefaultCover(rows)).toContain(`/u/a.png`)
    const onlyExternal = listDraftImages(`<img src="https://images.example.test/only.png?a=1&amp;b=2">`)
    expect(onlyExternal[0]?.src).toBe(`https://images.example.test/only.png?a=1&b=2`)
    expect(onlyExternal[0]?.kind).toBe(`external`)
    expect(chooseDefaultCover(onlyExternal)).toBe(`https://images.example.test/only.png?a=1&b=2`)
    const many = listDraftImages(`<img src="https://a.example/1.png"><img src="https://b.example/2.png">`)
    expect(chooseDefaultCover(many)).toBe(``)

    const file = new Blob([new Uint8Array(5 * 1024 * 1024)], { type: `image/png` })
    const base64 = await compressCoverFile(file, {
      async load() {
        return { width: 4000, height: 3000, source: {} as CanvasImageSource }
      },
      async encode(_source, width, height, quality) {
        expect(Math.max(width, height)).toBeLessThanOrEqual(1600)
        const size = quality <= 0.7 ? 1_000_000 : 2_000_000
        return new Blob([new Uint8Array(size)], { type: `image/jpeg` })
      },
    })
    expect(Buffer.from(base64, `base64`).length).toBeLessThanOrEqual(Math.floor(1.5 * 1024 * 1024))
  })

  it(`遥测只有结果、错误码和图片分桶`, () => {
    const props = draftTelemetry({ ok: false, images: 3, wxErrcode: 48001 })
    expect(Object.keys(props).sort()).toEqual([`images`, `ok`, `wxErrcode`])
    expect(JSON.stringify(props)).not.toContain(`wx0123456789abcdef`)
    expect(JSON.stringify(props)).not.toContain(`secret`)
    const source = readSource(`apps/web/src/services/wechat-draft/telemetry.ts`)
    expect(source).not.toContain(`appid`)
    expect(source).not.toContain(`secret`)
    const composable = readSource(`apps/web/src/composables/useWechatDraftPush.ts`)
    expect(composable).toContain(`wechat_draft_push`)
    expect(composable).toContain(`draftTelemetry`)
  })

  it(`未上传要分原因，本地路径不能再说先等`, () => {
    const local = inspectDraftImages(`<img src="logo.svg">`)
    expect(local.blockedMessage).toContain(`logo.svg`)
    expect(local.blockedMessage).not.toContain(`先等`)
    expect(describeImage(`logo.svg`).reason).toBe(`local-path`)
    expect(describeImage(`blob:x`).reason).toBe(`pending`)
    expect(describeImage(``).reason).toBe(`empty`)
    expect(describeImage(`file:///tmp/small.jpg`).reason).toBe(`local-path`)
  })

  it(`可以去掉卡住的图再推送`, async () => {
    const preflight = await import(`@/services/wechat-draft/preflight`)
    const dropped = preflight.dropBlockedImages(`<p><img src="logo.svg"><img src="https://x.test/a.png"></p>`)
    expect(dropped.dropped).toBe(1)
    expect(dropped.html).toContain(`a.png`)
    expect(dropped.html).not.toContain(`logo.svg`)
    const blocked = preflight.planDraftHtml(`<p><img src="logo.svg"></p>`, { dropBlocked: false })
    expect(blocked.message).toContain(`logo.svg`)
    expect(blocked.message).not.toContain(`先等`)
    const planned = preflight.planDraftHtml(`<p><img src="logo.svg"><img src="https://x.test/a.png"></p>`, { dropBlocked: true })
    expect(planned.html).toContain(`a.png`)
    expect(planned.html).not.toContain(`logo.svg`)
    expect(planned.warning).toBe(`已去掉 1 张没上传的图`)
  })

  it(`坏封面不再自动选中，没有候选时给出空状态`, async () => {
    const preflight = await import(`@/services/wechat-draft/preflight`)
    const failed = preflight.nextCoverAfterFailure(
      [{ src: `https://x.test/a.png`, kind: `space` }],
      `https://x.test/a.png`,
      `https://x.test/a.png`,
    )
    expect(failed).toEqual({ src: ``, message: `这张图打不开，请换一张或上传本地图片` })
    const other = preflight.nextCoverAfterFailure(
      [{ src: `https://x.test/a.png`, kind: `space` }, { src: `https://x.test/b.png`, kind: `external` }],
      `https://x.test/b.png`,
      `https://x.test/a.png`,
    )
    expect(other.src).toBe(`https://x.test/a.png`)
    expect(other.message).toBe(``)
    const marked = preflight.markUnavailable([
      { src: `https://x.test/a.png`, kind: `space` },
      { src: `https://x.test/b.png`, kind: `external` },
    ], `https://x.test/a.png`)
    expect(marked[0]?.unavailable).toBe(true)
    expect(marked[1]?.unavailable).not.toBe(true)
    expect(chooseDefaultCover([
      { src: `https://x.test/a.png`, kind: `space`, unavailable: true },
      { src: `https://x.test/b.png`, kind: `external`, unavailable: true },
    ])).toBe(``)
    expect(preflight.coverEmptyState([], null)).toContain(`请上传一张本地图片`)
    expect(preflight.coverEmptyState([{ src: `https://x.test/a.png`, kind: `space` }], null)).toBe(``)
    expect(preflight.coverEmptyState([], new File([`x`], `small.jpg`))).toBe(``)
    expect(preflight.reconcileCoverSrc(`https://x.test/gone.png`, [{ src: `https://x.test/a.png` }])).toBe(``)
    expect(preflight.reconcileCoverSrc(`https://x.test/a.png`, [{ src: `https://x.test/a.png` }])).toBe(`https://x.test/a.png`)
    expect(preflight.reconcileCoverSrc(`https://x.test/a.png`, [{ src: `https://x.test/a.png`, unavailable: true }])).toBe(``)
  })

  it(`封面文件框不用带 v-model 的 Input`, () => {
    const dialog = readSource(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(dialog).not.toMatch(/<Input[^>\n]*type="file"/)
    expect(dialog).toContain(`type="file"`)
    expect(dialog).toContain(`useCoverPick`)
    expect(dialog).toContain(`这次推送先不带这`)
    expect(dialog).toContain(`referrerpolicy="no-referrer"`)
    expect(dialog).toContain(`正文里没有能用的封面图`)
    expect(dialog).toContain(`上传本地封面`)
    expect(dialog).toContain(`sr-only`)
    expect(dialog).toContain(`先在设置里填公众号 AppID / AppSecret`)
    expect(dialog).toContain(`更换`)
    expect(dialog).toContain(`resumeFailed`)
    expect(dialog).not.toContain(`readWechatDraftHtml`)
    expect(dialog).not.toContain(`填写有误`)
    expect(dialog).not.toContain(`for="wx-draft-secret"`)
    const account = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    expect(account).toContain(`for="wx-draft-secret"`)
    expect(account).toContain(`检查这个公众号能不能推送`)
    expect(account).not.toContain(`填写有误`)
    expect(readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)).toContain(`公众号推送账号`)
    expect(accountCaption({ appid: `wx0123456789abcdef`, label: `测试号` })).toBe(`测试号`)
    expect(accountCaption({ appid: `wx0123456789abcdef` })).toBe(`cdef`)
    document.body.innerHTML = `<section id="output"><img src="logo.svg"></section>`
    expect(readPreviewHtml(`fallback`)).toContain(`logo.svg`)
    const missing = spaceMissingPreviewMessage([
      { kind: `space`, label: `bCDmalwFjJaeEuO3affJjw.png`, unavailable: true },
    ])
    expect(missing).toContain(`第 1 张图（bCDmalwFjJaeEuO3affJjw.png）在图片空间里已不存在`)
    expect(rowsBlockMessage([
      { kind: `blocked`, src: `logo.svg`, note: `本地路径 logo.svg，不会自动上传：删掉这张图，或重新插入`, label: `未上传` },
    ])).toContain(`logo.svg`)
    const dropped = dropBlockedImages(`<p><img src="https://img.example/a.png"></p>`, [`https://img.example/a.png`])
    expect(dropped.dropped).toBe(1)
    expect(dropped.html).not.toContain(`a.png`)
    expect(imageErrorDetail({ code: `SPACE_NOT_FOUND`, ossStatus: 404, ossCode: `NoSuchKey` })).toBe(`SPACE_NOT_FOUND · HTTP 404 · NoSuchKey`)
    expect(imageErrorDetail(undefined)).toBe(``)
    expect(formatDraftClientError(new ApiError(`网络异常，请稍后再试`, 0, `NETWORK`))).toBe(`网络异常，请稍后再试（无响应）`)
    expect(formatDraftClientError(new ApiError(`网络异常，请稍后再试`, 404, `NOT_FOUND`))).toBe(`网络异常，请稍后再试（HTTP 404 · NOT_FOUND）`)
    expect(formatDraftClientError(new ApiError(`null`, 0, `NETWORK`))).toBe(`（无响应）`)
    expect(formatDraftClientError(new ApiError(`网络异常，请稍后再试`, 0, `NETWORK`))).not.toContain(`AppSecret`)
    expect(formatDraftClientError(new ApiError(`网络异常，请稍后再试`, 0, `NETWORK`))).not.toContain(`这台电脑`)
  })

  it(`预览失败不拦住推送，没有协议的地址才拦住`, async () => {
    const preflight = await import(`@/services/wechat-draft/preflight`)
    const space = { src: `http://127.0.0.1:8787/u/demo/a.png`, kind: `space` as const, label: `a.png`, note: `` }
    expect(preflight.canStartPush([space], [space.src])).toBe(true)
    expect(preflight.canStartPush([{ src: `logo.svg`, kind: `blocked`, label: `未上传`, note: `` }], [])).toBe(false)
    expect(preflight.canStartPush([{ src: `blob:abc`, kind: `blocked`, label: `未上传`, note: `` }], [])).toBe(false)
  })

  it(`封面候选排除打不开的图，正文失败不改封面状态`, async () => {
    const preflight = await import(`@/services/wechat-draft/preflight`)
    const rows = [
      { src: `http://127.0.0.1:8787/u/demo/a.png`, kind: `space` as const, label: `a.png`, note: `` },
      { src: `https://mmbiz.qpic.cn/ok.png`, kind: `mmbiz` as const, label: `ok.png`, note: `` },
      { src: `logo.svg`, kind: `blocked` as const, label: `未上传`, note: `` },
    ]
    const failed = [`http://127.0.0.1:8787/u/demo/a.png`]
    expect(preflight.coverCandidates(rows, failed).map(row => row.src)).toEqual([`https://mmbiz.qpic.cn/ok.png`])
    const cover = { src: `https://mmbiz.qpic.cn/ok.png`, notice: `` }
    const noted = preflight.noteBodyPreviewFailure(rows, cover, failed[0] ?? ``)
    expect(noted.cover).toEqual(cover)
    expect(noted.rows.find(row => row.src === failed[0])?.note).toBe(`预览打不开，服务器会再试；失败可跳过`)
  })

  it(`从 Markdown 删掉一张图，并记下可撤销的替换`, async () => {
    const preflight = await import(`@/services/wechat-draft/preflight`)
    const md = [
      `![甲](http://127.0.0.1:8787/u/demo/a.png)`,
      `![乙](<http://127.0.0.1:8787/u/demo/b.png>)`,
      `<img alt="丙" src="http://127.0.0.1:8787/u/demo/c.png?x=1&amp;y=2">`,
      `![留](https://example.com/keep.png)`,
    ].join(`\n`)
    const droppedAngle = preflight.removeImageFromMarkdown(md, `http://127.0.0.1:8787/u/demo/b.png`)
    expect(droppedAngle).not.toContain(`b.png`)
    expect(droppedAngle).toContain(`a.png`)
    expect(droppedAngle).toContain(`c.png`)
    expect(droppedAngle).toContain(`keep.png`)
    const decoded = `http://127.0.0.1:8787/u/demo/c.png?x=1&y=2`
    const droppedDecoded = preflight.removeImageFromMarkdown(md, decoded)
    expect(droppedDecoded).not.toContain(`c.png`)
    expect(droppedDecoded).toContain(`a.png`)
    expect(droppedDecoded).toContain(`b.png`)
    const raw = `http://127.0.0.1:8787/u/demo/c.png?x=1&amp;y=2`
    const droppedRaw = preflight.removeImageFromMarkdown(md, raw)
    expect(droppedRaw).not.toContain(`c.png`)
    expect(droppedRaw).toContain(`keep.png`)
    const snapshot = preflight.imageRemovalSnapshot(md, `http://127.0.0.1:8787/u/demo/a.png`)
    expect(snapshot.before).toBe(md)
    expect(snapshot.after).not.toContain(`a.png`)
    expect(snapshot.after).toContain(`keep.png`)
    const dialog = readSource(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(dialog).toContain(`这次推送先不带这`)
    expect(dialog).toContain(`文章不改`)
    expect(dialog).toContain(`从正文删掉这张图`)
    expect(dialog).toContain(`importContent`)
    expect(dialog).toContain(`imageRemovalSnapshot`)
    expect(dialog).toContain(`预览打不开，服务器会再试；失败可跳过`)
    expect(dialog).toContain(`coverNotice.value = \`\``)
    expect(dialog).not.toContain(`预览不可用`)
  })

  it(`设置帮助保留本机说明，推送对话框不写这句`, () => {
    const account = readSource(`apps/web/src/components/publish/AccountDrawer.vue`)
    const dialog = readSource(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(account).toContain(`HELP_STEPS`)
    expect(account).toContain(`egressHint === 'local'`)
    expect(account).toContain(`API 在本机运行：请把这台电脑的公网 IP 加入白名单`)
    expect(dialog).not.toContain(`API 在本机运行`)
    expect(dialog).not.toContain(`复制 IP`)
  })

  it(`封面压缩可以按更小的字节上限再压一次`, async () => {
    let encoded = 0
    const file = new Blob([new Uint8Array(2000)], { type: `image/jpeg` })
    await expect(compressCoverFile(file, {
      maxBytes: 100,
      async load() {
        return { width: 10, height: 10, source: {} as CanvasImageSource }
      },
      async encode() {
        encoded += 1
        return new Blob([new Uint8Array(500)], { type: `image/jpeg` })
      },
    })).rejects.toThrow(`封面太大`)
    expect(encoded).toBeGreaterThan(0)
  })
})
