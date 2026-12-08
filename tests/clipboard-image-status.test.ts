// @vitest-environment-options {"url":"https://editor.example.com/"}
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  countUnsafeClipboardImagesFromHtml,
  formatLostWechatImageHint,
  isBlockingClipboardImageFailure,
  isUnsafeClipboardImage,
  resolveLostImageHint,
} from '../apps/web/src/utils/clipboard-image-status'

describe('clipboard image safety', () => {
  it('reports a failed crop upload even when the fallback URL contains a WeChat host', () => {
    const src = 'https://wsrv.nl?url=https%3A%2F%2Fmmbiz.qpic.cn%2Fmmbiz_png%2Fexample%2F0'

    expect(isUnsafeClipboardImage(src, '公众号图片代理连接失败')).toBe(true)
  })

  it('accepts a direct WeChat-hosted image without an upload error', () => {
    expect(isUnsafeClipboardImage('https://mmbiz.qpic.cn/mmbiz_png/example/0', '')).toBe(false)
  })

  it('blocks copying when a configured upload failed', () => {
    expect(isBlockingClipboardImageFailure('公众号图片代理连接失败', true)).toBe(true)
    expect(isBlockingClipboardImageFailure('', true)).toBe(false)
    expect(isBlockingClipboardImageFailure('公众号图片代理连接失败', false)).toBe(false)
  })

  it('counts local and non-mmbiz images as lost wechat images', () => {
    const html = '<img src="data:image/png;base64,x"><img src="https://example.com/a.png"><img src="https://mmbiz.qpic.cn/a">'
    expect(countUnsafeClipboardImagesFromHtml(html)).toBe(2)
    expect(formatLostWechatImageHint(2)).toBe('还有 2 张不是公众号地址，微信可能留下或丢掉')
  })

  it('clears the hint while the next draft is still rendering', () => {
    expect(resolveLostImageHint({
      outputMatchesCurrentPost: false,
      count: 1,
      imgHost: 'default',
    })).toBe('')
    expect(resolveLostImageHint({
      outputMatchesCurrentPost: true,
      count: 1,
      imgHost: 'default',
    })).toBe('还没选图床。这 1 张会以外链贴出去，微信可能留下或丢掉')
    expect(resolveLostImageHint({
      outputMatchesCurrentPost: true,
      count: 2,
      imgHost: 'aliOSS',
    })).toBe('还有 2 张不是公众号地址，微信可能留下或丢掉')
    expect(resolveLostImageHint({
      outputMatchesCurrentPost: true,
      count: 2,
      imgHost: undefined,
      assetLibraryEnabled: true,
    })).not.toContain('图床')
    const header = readFileSync(resolve(process.cwd(), 'apps/web/src/components/shell/AppHeader.vue'), 'utf8')
    const hint = header.slice(header.indexOf('resolveLostImageHint('), header.indexOf('resolveLostImageHint(') + 280)
    expect(hint).toContain('assetLibraryEnabled')
  })
})

describe(`图片空间开启时的复制状态`, () => {
  const mobi = `https://images.example.com/u/demo/2026/09/abcdefghijklmnopqrstuv.png`

  it(`空 src 计为不安全，关闭时也计数`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    expect(countUnsafeClipboardImagesFromHtml(`<img src=""><img>`)).toBe(2)
  })

  it(`开启时图片空间与公众号图片不会误计为丢失`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    expect(countUnsafeClipboardImagesFromHtml(`<img src="${mobi}"><img src="https://mmbiz.qpic.cn/a">`)).toBe(0)
  })

  it(`开启时混合类型逐类计数，关闭时保持原有提示文字`, () => {
    const html = `<img src=""><img src="relative/a.png"><img src="data:image/png;base64,x"><img src="https://cdn.example/a.png"><img src="${mobi}"><img src="https://mmbiz.qpic.cn/a">`
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    expect(countUnsafeClipboardImagesFromHtml(html)).toBe(4)
    expect(resolveLostImageHint({ outputMatchesCurrentPost: true, count: 4, imgHost: `default`, html })).toBe(
      `有 2 张图的地址用不了（相对地址或空地址），粘贴后会丢；有 1 张图还没上传完成；有 1 张外链图片，粘贴后公众号通常会自动转存`,
    )
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `false`)
    expect(resolveLostImageHint({ outputMatchesCurrentPost: true, count: 4, imgHost: `default`, html })).toBe(
      `还没选图床。这 4 张会以外链贴出去，微信可能留下或丢掉`,
    )
  })

  it(`开启时按空地址、本地待上传和第三方外链分别提示`, () => {
    vi.stubEnv(`VITE_ASSET_LIBRARY_ENABLED`, `true`)
    vi.stubEnv(`VITE_IMG_ORIGIN`, `https://images.example.com`)
    const input = { outputMatchesCurrentPost: true, imgHost: `default` }
    expect(resolveLostImageHint({ ...input, count: 1, html: `<img src="">` })).toBe(`有 1 张图的地址用不了（相对地址或空地址），粘贴后会丢`)
    expect(resolveLostImageHint({ ...input, count: 1, html: `<img src="blob:local">` })).toBe(`有 1 张图还没上传完成`)
    expect(resolveLostImageHint({ ...input, count: 1, html: `<img src="https://other.example/a.png">` })).toBe(`有 1 张外链图片，粘贴后公众号通常会自动转存`)
  })
})
