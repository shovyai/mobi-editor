import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MP_PROXY_ORIGIN, DEV_MP_PROXY_ORIGIN } from '@/services/wechat/proxyOrigin'
import {
  countUnsafeClipboardImagesFromHtml,
  formatLostWechatImageHint,
  isUnsafeClipboardImage,
} from '@/utils/clipboard-image-status'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`复制未转存图`, () => {
  it(`本地 data/blob 图算未转存，但不因本地图拦截复制`, () => {
    expect(isUnsafeClipboardImage(`data:image/png;base64,aaa`, ``)).toBe(true)
    expect(isUnsafeClipboardImage(`blob:https://example.com/1`, ``)).toBe(true)
    expect(isUnsafeClipboardImage(`https://cdn.example.com/a.png`, ``)).toBe(true)
    expect(isUnsafeClipboardImage(`https://mmbiz.qpic.cn/mmbiz_png/example/0`, ``)).toBe(false)

    const copy = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    expect(copy).toContain(`getUnsafeClipboardImages`)
    expect(copy).toContain(`toast.warning`)
    expect(copy).toContain(`不配图床也可以直接贴`)
    expect(copy).toContain(`还没选图床`)
    expect(copy).not.toContain(`会在公众号里丢`)
    expect(copy).not.toMatch(/if \(localImages\.length > 0\) \{[\s\S]*toast\.error[\s\S]*return/)
    expect(copy).not.toContain(`已停止复制`)
  })

  it(`按钮旁常驻还有 N 张不是公众号地址`, () => {
    const html = `
      <p><img src="data:image/png;base64,aaa"></p>
      <p><img src="https://cdn.example.com/a.png"></p>
      <p><img src="https://mmbiz.qpic.cn/mmbiz_png/example/0"></p>
    `
    expect(countUnsafeClipboardImagesFromHtml(html)).toBe(2)
    expect(formatLostWechatImageHint(2)).toBe(`还有 2 张不是公众号地址，微信可能留下或丢掉`)

    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const menu = readSource(`apps/web/src/components/shell/MoreMenu.vue`)
    expect(header).toContain(`resolveLostImageHint`)
    expect(header).toContain(`lostImageHint`)
    expect(header).toContain(`v-if="lostImageHint"`)
    expect(readSource(`apps/web/src/views/PublishView.vue`)).toContain(`复制到公众号`)
    expect(menu).toContain(`MarkdownGuideDialog`)
    expect(menu).toContain(`HelpDropdown`)
  })
})

describe(`插图入口收敛`, () => {
  it(`工具栏、文件菜单和右键第一层都只有一个插图入口`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    const fileMenu = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    const context = readSource(`apps/web/src/components/editor/EditorContextMenu.vue`)

    expect(toolbar).toContain(`插入图片`)
    expect(toolbar).not.toContain(`批量图片`)
    expect(toolbar).not.toContain(`图片链接`)
    expect(fileMenu).not.toContain(`最近使用的图片`)
    expect(context).toContain(`插入图片`)
    expect(context).not.toContain(`批量插入图片`)
    expect(context).not.toContain(`按链接插入图片`)
    expect(context).not.toContain(`最近使用的图片`)
    expect(context).toContain(`markdown.md`)
  })
})

describe(`图床入口和上传回执`, () => {
  it(`没选图床时指路设置，而不是已经撤掉的插入菜单`, () => {
    const file = readSource(`apps/web/src/utils/file.ts`)
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(file).toContain(`IMAGE_HOST_SETUP_HINT`)
    expect(file).toContain(`设置 → 图床配置`)
    expect(file).not.toContain(`插入 → 插入图片`)
    expect(editor).toContain(`IMAGE_HOST_SETUP_HINT`)
    expect(editor).not.toContain(`插入 → 插入图片`)
  })

  it(`r2 / minio 预签名上传用 body，失败不假装成功`, () => {
    const file = readSource(`apps/web/src/utils/file.ts`)
    expect(file).toContain(`await putPresignedFile(presignedUrl, file)`)
    expect(file).toContain(`await putPresignedFile(signedUrl, file)`)
    expect(file).not.toMatch(/data:\s*file/)
    const helper = readSource(`apps/web/src/utils/put-presigned-file.ts`)
    expect(helper).toContain(`body: file`)
    expect(helper).not.toMatch(/data:\s*file/)
  })

  it(`保存 GitHub / OSS / R2 / 自定义图床会切到当前图床`, () => {
    const dialog = readSource(`apps/web/src/components/editor/UploadImgDialog.vue`)
    expect(dialog).toContain(`saveOtherImageHost`)
    expect(dialog).toContain(`saveOtherImageHost(\`github\``)
    expect(dialog).toContain(`saveOtherImageHost(\`aliOSS\``)
    expect(dialog).toContain(`saveOtherImageHost(\`r2\``)
    expect(dialog).toContain(`saveOtherImageHost(\`minio\``)
    expect(dialog).toContain(`已用作当前图床`)

    const custom = readSource(`apps/web/src/components/editor/CustomUploadForm.vue`)
    expect(custom).toContain(`imgHost.value = \`formCustom\``)
    expect(custom).toContain(`已用作当前图床`)
    expect(custom).not.toMatch(/toast\.success\(`保存成功`\)/)
  })

  it(`编辑器拖放不再留未处理的事件覆盖 todo`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`listDroppedFiles`)
    expect(editor).not.toContain(`todo 处理事件覆盖`)
  })

  it(`长图切片在图片空间打开时先走图片空间`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const start = editor.indexOf(`async function sliceSelectedScrollWindow`)
    const slice = editor.slice(start, start + 2200)
    const flag = slice.indexOf(`isAssetLibraryEnabled()`)
    const host = slice.indexOf(`fileUpload`)
    expect(flag).toBeGreaterThanOrEqual(0)
    expect(host).toBeGreaterThan(flag)
  })

  it(`图片空间开关写在图床检查前面`, () => {
    const upload = readSource(`apps/web/src/composables/useImageUpload.ts`)
    const before = upload.slice(upload.indexOf(`async function beforeImageUpload`), upload.indexOf(`async function uploadImage`))
    expect(before.indexOf(`isAssetLibraryEnabled()`)).toBeLessThan(before.indexOf(`imgHost`))
    const imageUpload = upload.slice(upload.indexOf(`async function uploadImage`), upload.indexOf(`return { beforeImageUpload`))
    expect(imageUpload.indexOf(`isAssetLibraryEnabled()`)).toBeLessThan(imageUpload.indexOf(`fileUpload`))
    const copy = readSource(`apps/web/src/composables/useEditorCopyActions.ts`)
    const legacyWarning = copy.indexOf(`else if (!isAssetLibraryEnabled() && unsafeImages.length > 0)`)
    const hostConfig = copy.indexOf(`await hasMpUploadConfig()`, legacyWarning)
    const hostHint = copy.indexOf(`还没选图床。`, legacyWarning)
    expect(legacyWarning).toBeGreaterThan(0)
    expect(hostConfig).toBeGreaterThan(legacyWarning)
    expect(hostHint).toBeGreaterThan(hostConfig)
    const dialog = readSource(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    const enabled = dialog.slice(dialog.indexOf(`if (assetLibraryEnabled)`), dialog.indexOf(`const hostReady`))
    expect(enabled).toContain(`图片空间`)
    expect(enabled).not.toContain(`图床`)
    expect(dialog).toContain(`图片会存到墨笔图片空间`)
    expect(dialog).toContain(`同时转存到图片空间`)
  })

  it(`插图对话框没选图床时不说会上传，也不能转存`, () => {
    const dialog = readSource(`apps/web/src/components/editor/ImageQuickInsertDialog.vue`)
    expect(dialog).toContain(`还没选图床`)
    expect(dialog).toContain(`设置 → 图床配置`)
    expect(dialog).toContain(`:disabled="!hasImageHost"`)
    expect(dialog).toContain(`不能转存`)
    expect(dialog).toContain(`if (migrateLinks.value && !hasImageHost.value)`)
  })

  it(`导入文案不再假装能收任意网页`, () => {
    const dialog = readSource(`apps/web/src/components/editor/ImportMarkdownDialog.vue`)
    expect(dialog).toContain(`只收 .md / .markdown / .txt`)
    expect(dialog).not.toContain(`任意网页链接`)
  })

  it(`本地 /mobi 缺斜杠会跳到 /mobi/`, () => {
    const vite = readSource(`apps/web/vite.config.ts`)
    const redirects = readSource(`apps/web/public/_redirects`)
    expect(vite).toContain(`redirectBareBase`)
    expect(vite).toContain(`pathname === withoutSlash`)
    expect(vite).toContain(`Location`)
    expect(redirects).toContain(`/mobi         /mobi/        302`)
  })
})

describe(`图床信息架构与密钥风险`, () => {
  it(`第一层是公众号素材库，其余进其他图床，并写明本机密钥风险`, () => {
    const dialog = readSource(`apps/web/src/components/editor/UploadImgDialog.vue`)
    expect(dialog).toContain(`公众号素材库`)
    expect(dialog).toContain(`其他图床`)
    expect(dialog).toContain(`activeName = ref(\`mp\`)`)
    expect(dialog).toContain(`AppSecret / Token 存在本机 localStorage`)
    expect(dialog).toContain(`共用设备或扩展可能被读走`)
    expect(dialog).toContain(`API IP 白名单`)
    expect(dialog).toContain(`40164`)
    expect(dialog).toContain(`配不了就不要填`)
    expect(dialog).toContain(`直接复制，图仍是外链`)
    expect(dialog).not.toContain(`填好 AppID 和 AppSecret 就能用`)
    expect(dialog).not.toContain(`留空使用默认服务`)
  })
})

describe(`官方代理门控`, () => {
  it(`部署未配置时仅开发版提供回环默认地址`, () => {
    const source = readSource(`apps/web/src/services/wechat/proxyOrigin.ts`)
    expect(source).toMatch(/DEV \? DEV_MP_PROXY_ORIGIN : ``/)
    expect(DEFAULT_MP_PROXY_ORIGIN).toBe(DEV_MP_PROXY_ORIGIN)
  })
})

describe(`\/fetch-image 与自定义脚本安全 P0`, () => {
  it(`自定义图床 new Function 默认关闭`, () => {
    const file = readSource(`apps/web/src/utils/file.ts`)
    expect(file).toContain(`export function isCustomUploadScriptEnabled`)
    expect(file).toContain(`flag === true || flag === \`true\``)
    expect(file).toContain(`formCustomScriptConfirmed`)
    expect(file).toContain(`自定义图床脚本默认关闭`)
    expect(file).toContain(`new Function`)
    const dialog = readSource(`apps/web/src/components/editor/UploadImgDialog.vue`)
    expect(dialog).toContain(`自定义脚本会在本机执行任意 JavaScript`)
    expect(dialog).toContain(`确认后走 new Function`)
    expect(file).not.toMatch(/\beval\(/)
  })
})
