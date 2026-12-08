import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { decideImageCopyNotice } from '../apps/web/src/utils/copy-image-notice'

const mobi = `https://images.example.com/u/demo/2026/09/abcdefghijklmnopqrstuv.png`

describe(`图片空间复制提示`, () => {
  it(`图片空间和 mmbiz 首次为 4 秒 info，单篇后续不提示`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    const html = `<img src="${mobi}"><img src="https://mmbiz.qpic.cn/a.png">`
    expect(decideImageCopyNotice(html, `post-a`)).toMatchObject({ level: `info`, duration: 4000 })
    expect(decideImageCopyNotice(html, `post-a`)).toMatchObject({ level: `silent` })
    expect(decideImageCopyNotice(html, `post-b`)).toMatchObject({ level: `info` })
  })

  it(`有空地址时警告且不重复说微信可能留下或丢掉`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    const notice = decideImageCopyNotice(`<img src=""><img src="https://external.example/a.png">`, `post-a`)
    expect(notice?.level).toBe(`warning`)
    expect(notice?.message).toContain(`空地址`)
    expect(notice?.message.match(/微信可能留下或丢掉/g)?.length ?? 0).toBeLessThanOrEqual(1)
  })

  it(`公众号地址带转存错误时仍警告转存失败`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    const html = `<img src="https://mmbiz.qpic.cn/a.png" data-mp-upload-error="转存失败">`
    const notice = decideImageCopyNotice(html, `post-error`)
    expect(notice?.level).toBe(`warning`)
    expect(notice?.message).toContain(`转存失败`)
    expect(notice?.message).not.toContain(`外链图片`)
  })

  it(`复制动作使用每篇提示决策且空地址进入风险计数`, () => {
    const source = readFileSync(resolve(process.cwd(), `apps/web/src/composables/useEditorCopyActions.ts`), `utf8`)
    expect(source).toContain(`imageNotice = decideImageCopyNotice(clipboardDiv.innerHTML, postStore.currentPostId)`)
    expect(source).toContain(`if (imageNotice?.level === \`info\`)`)
    expect(source).toContain(`toast.info(imageNotice.message, { duration: imageNotice.duration })`)
    expect(source).toContain(`\`空地址\``)
    expect(source).not.toContain(`.filter(item => item.src && isUnsafeClipboardImage`)
  })

  it(`关闭开关不接管旧版警告`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    expect(decideImageCopyNotice(`<img src="${mobi}">`, `post-a`)).toBeNull()
  })
})
