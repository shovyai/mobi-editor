import { describe, expect, it } from 'vitest'
import { readWechatDraftSettings } from '../src/wechat-draft/config'
import { listImageSrcs, measureContent, rewriteDraftHtml, stripImageTags } from '../src/wechat-draft/html'

describe(`草稿 HTML`, () => {
  it(`查找、替换及跳过单引号 src，忽略 data-src`, () => {
    const html = `<img data-src="preview.jpg" src = 'first.jpg'><img src="second.jpg">`
    expect(listImageSrcs(html)).toEqual([`first.jpg`, `second.jpg`])
    expect(rewriteDraftHtml(html, new Map([[`first.jpg`, `uploaded.jpg`]]))).toBe(
      `<img data-src="preview.jpg" src = 'uploaded.jpg'><img src="second.jpg">`,
    )
    expect(stripImageTags(html, new Set([`first.jpg`]))).toBe(`<img src="second.jpg">`)
  })

  it(`只改图片地址，并去掉脚本`, () => {
    const input = `<section><p>甲</p><img src="https://img.example/a.jpg" alt="x"><script>bad()</script><img src="https://img.example/b.jpg"/></section>`
    const output = rewriteDraftHtml(input, new Map([
      [`https://img.example/a.jpg`, `http://mmbiz.qpic.cn/a`],
      [`https://img.example/b.jpg`, `http://mmbiz.qpic.cn/b`],
    ]))
    expect(output).toBe(`<section><p>甲</p><img src="http://mmbiz.qpic.cn/a" alt="x"><img src="http://mmbiz.qpic.cn/b"/></section>`)
  })

  it(`按配置计量 HTML 或可见文字`, () => {
    const html = `<p>一二三</p>`
    expect(measureContent(html, `html`)).toBe(Array.from(html).length)
    expect(measureContent(html, `text`)).toBe(3)
    const bulky = `<section style="${`color:#fff;`.repeat(4000)}"><p>你好</p></section>`
    expect(measureContent(bulky, `html`)).toBeGreaterThan(20000)
    expect(measureContent(bulky, `text`)).toBe(2)
  })

  it(`默认按纯文本计量，出口 IP 使用预检确认的地址`, () => {
    const settings = readWechatDraftSettings({
      WECHAT_DRAFT_ENABLED: `true`,
      SESSION_SECRET: `test-session-secret-not-for-production`,
    })
    expect(settings.contentMeasure).toBe(`text`)
    expect(settings.egressIp).toBe(``)
    expect(settings.imageConcurrency).toBe(3)
    expect(settings.gifMode).toBe(`static`)
    expect(settings.jobTimeoutMs).toBe(600_000)
    expect(settings.imageTimeoutMs).toBe(60_000)
  })
})
