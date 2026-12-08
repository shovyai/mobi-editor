import { describe, expect, it } from 'vitest'
import { buildPublishChecks, checkDots, imageCheck, maskAppid, publishSummary } from '../apps/web/src/components/publish/publish-checks'

describe(`publish checks`, () => {
  it(`flags a missing title and a local image, and masks an appid`, () => {
    const checks = buildPublishChecks({
      title: ``,
      html: `<p><img src="data:image/png;base64,aaaa"></p>`,
      themeLabel: `专栏`,
    })
    expect(checks.find(item => item.id === `title`)?.ok).toBe(false)
    expect(checks.find(item => item.id === `images`)?.ok).toBe(false)
    expect(checks.find(item => item.id === `style`)?.detail).toContain(`专栏`)
    expect(maskAppid([`wx`, `1a2b3c4d`, `5e6f7a8b`].join(``))).toBe(`wx1a2b…7a8b`)
  })

  it(`accepts a short title and a hosted image`, () => {
    const checks = buildPublishChecks({
      title: `差一步就能发了`,
      html: `<p>正文</p><img src="https://mmbiz.qpic.cn/a.jpg">`,
      themeLabel: ``,
    })
    expect(checks.find(item => item.id === `title`)?.ok).toBe(true)
    expect(checks.find(item => item.id === `cover`)?.ok).toBe(true)
    expect(checks.find(item => item.id === `digest`)?.ok).toBe(true)
  })
  it(`摘要从正文起，不重复开头的稿名`, () => {
    const checks = buildPublishChecks({
      title: `稿名`,
      html: `<h1>稿名</h1><p>这是正文</p>`,
      themeLabel: ``,
    })
    expect(checks.find(item => item.id === `digest`)?.detail).toBe(`这是正文`)
  })

  it(`正文里的公众号文章链接和明文网址无需提示外链引用`, () => {
    const html = `<p><a href="https://mp.weixin.qq.com/s/example">公众号文章</a></p>`
      + `<p><a href="https://example.com/">https://example.com/</a></p>`
      + `<p><a href="#source">本文备注</a></p>`
    const checks = buildPublishChecks({ title: `稿名`, html, themeLabel: `` })
    expect(checks.some(item => item.id === `external-links`)).toBe(false)
  })

  it(`有文末引用时仍检查正文里其他没有明文的网址`, () => {
    const html = `<p class="footnotes"><i>https://example.com/cited</i></p>`
      + `<p><a href="https://example.com/cited">有引用</a> <a href="https://mp.weixin.qq.com.example.com/s/example">无引用</a></p>`
    const checks = buildPublishChecks({ title: `稿名`, html, themeLabel: `` })
    expect(checks.find(item => item.id === `external-links`)).toMatchObject({ ok: false })
  })

  it(`代码块高亮产物里的 &nbsp; / &quot; 等实体不应该原样残留在摘要里`, () => {
    // 代码块经 highlightAndFormatCode 处理后，空格会变成 &nbsp;、引号可能带 &quot;，
    // 摘要抽取只是简单剥 HTML 标签，之前没有解码这些实体，导致摘要里出现字面的 &nbsp;，
    // 又因为实体本身比真实字符长，42 字截断还会把内容腰斩、截出孤零零的 &。
    const html = `<pre class="hljs code__pre"><code class="language-go">`
      + `<span class="hljs-function"><span class="hljs-keyword">func</span>`
      + `<span class="hljs-title">&nbsp;main</span><span class="hljs-params">()</span></span>`
      + `&nbsp;{<br>&nbsp;&nbsp;&nbsp;&nbsp;fmt.Println(<span class="hljs-string">&quot;hi&quot;</span>)<br>}`
      + `</code></pre>`
    const digest = buildPublishChecks({ title: ``, html, themeLabel: `` }).find(item => item.id === `digest`)
    expect(digest?.detail).not.toContain(`&nbsp;`)
    expect(digest?.detail).not.toContain(`&quot;`)
    expect(digest?.detail).not.toContain(`&amp;`)
    expect(digest?.detail).toBe(`func main () { fmt.Println( "hi" ) }`)
  })

  it(`副标题用汉字数量`, () => {
    expect(publishSummary(4, 1)).toBe(`四项没问题，一项建议看一眼。`)
    expect(publishSummary(5, 0)).toBe(`五项没问题。`)
  })

  it(`推送表单里选了封面，清单里的封面行跟着变`, () => {
    const base = { title: `稿名`, html: `<p>正文</p><img src="https://example.com/first.jpg">`, themeLabel: `` }
    expect(buildPublishChecks(base).find(item => item.id === `cover`)?.thumb).toBe(`https://example.com/first.jpg`)
    const picked = buildPublishChecks({ ...base, selectedCover: `https://example.com/chosen.png` }).find(item => item.id === `cover`)
    expect(picked?.thumb).toBe(`https://example.com/chosen.png`)
    expect(picked?.detail).toContain(`已选好封面`)
    // 正文里没图但上传了封面，也算有封面
    expect(buildPublishChecks({ title: `稿名`, html: `<p>正文</p>`, themeLabel: ``, selectedCover: `blob:x` }).find(item => item.id === `cover`)?.ok).toBe(true)
  })

  it(`没传上的本地图给出「去处理」入口，而不是旧的上传动作`, () => {
    const checks = buildPublishChecks({ title: `稿名`, html: `<p><img src="data:image/png;base64,aaaa"></p>`, themeLabel: `` })
    expect(checks.find(item => item.id === `images`)).toMatchObject({ ok: false, action: `fix-images` })
  })
})

describe(`发布页图片检查（读转存状态）`, () => {
  it(`全部存好时不出现图片行`, () => {
    expect(imageCheck({ pending: 0, failed: 0, done: 3 })).toBeNull()
  })

  it(`有没存好的图时给出处理入口`, () => {
    expect(imageCheck({ pending: 0, failed: 2, done: 1 })).toMatchObject({
      id: `image-transfer`,
      ok: false,
      title: `2 张图没存好`,
      action: `fix-images`,
    })
  })

  it(`还在存时提示稍等，不给动作`, () => {
    expect(imageCheck({ pending: 1, failed: 0, done: 0 })).toMatchObject({
      id: `image-transfer`,
      ok: false,
      title: `还有 1 张图正在存`,
    })
    expect(imageCheck({ pending: 1, failed: 0, done: 0 })?.action).toBeUndefined()
  })

  it(`既有没存好的、又有还在存的，先让用户处理没存好的`, () => {
    expect(imageCheck({ pending: 2, failed: 1, done: 0 })).toMatchObject({ title: `1 张图没存好`, action: `fix-images` })
  })

  it(`接进清单后紧跟在图片行后面，id 不和「图片都能贴过去」那一行重复`, () => {
    const base = { title: `稿名`, html: `<p>正文</p><img src="https://mmbiz.qpic.cn/a.jpg">`, themeLabel: `` }
    const checks = buildPublishChecks({ ...base, transferSummary: { pending: 0, failed: 1, done: 0 } })
    expect(checks.map(item => item.id)).toEqual([`images`, `image-transfer`, `title`, `cover`, `digest`, `style`])
    expect(new Set(checks.map(item => item.id)).size).toBe(checks.length)
    expect(checks[1]).toMatchObject({ ok: false, action: `fix-images` })
  })

  it(`转存还在进行时清单不会全部通过，副标题也算上这一项`, () => {
    const base = { title: `稿名`, html: `<p>正文</p><img src="https://mmbiz.qpic.cn/a.jpg">`, themeLabel: `` }
    const checks = buildPublishChecks({ ...base, transferSummary: { pending: 2, failed: 0, done: 1 } })
    const row = checks.find(item => item.id === `image-transfer`)
    expect(row).toMatchObject({ ok: false, title: `还有 2 张图正在存` })
    expect(checkDots(checks)).toContain(`warn`)
    const problems = checks.filter(item => !item.ok).length
    expect(publishSummary(checks.length - problems, problems)).toBe(`五项没问题，一项建议看一眼。`)
  })

  it(`全部存好、没传转存状态或自定义图床没有外链时，清单里没有这一行`, () => {
    const base = { title: `稿名`, html: `<p>正文</p><img src="https://mmbiz.qpic.cn/a.jpg">`, themeLabel: `` }
    expect(buildPublishChecks({ ...base, transferSummary: { pending: 0, failed: 0, done: 4 } }).some(item => item.id === `image-transfer`)).toBe(false)
    expect(buildPublishChecks(base).some(item => item.id === `image-transfer`)).toBe(false)
  })
})
