import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectImageSrcs, listTransferableImages, replaceImageUrl } from '../apps/web/src/utils/external-images'

const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

describe(`外链图一键转存`, () => {
  it(`只挑外链图和嵌入图，跳过公众号图床、我的图片里已有的和重复的`, () => {
    const srcs = [
      `https://a.com/x.png?v=1`,
      `https://a.com/x.png?v=1`,
      `https://mmbiz.qpic.cn/y.jpg`,
      `https://cdn.mine/m.png?w=200`,
      `data:image/png;base64,AAAA`,
      `blob:http://x/1`,
      `/local/path.png`,
    ]
    expect(listTransferableImages(srcs, [`https://cdn.mine/m.png`])).toEqual([`https://a.com/x.png?v=1`, `data:image/png;base64,AAAA`])
  })

  it(`从渲染结果取图片地址并解掉 &amp;，替换时 Markdown 和 HTML 两种写法都换`, () => {
    expect(collectImageSrcs(`<p><img src="https://a.com/x.png?a=1&amp;b=2" alt=""></p>`)).toEqual([`https://a.com/x.png?a=1&b=2`])
    const content = `![](https://a.com/x.png?a=1&b=2)\n<img src="https://a.com/x.png?a=1&amp;b=2">`
    expect(replaceImageUrl(content, `https://a.com/x.png?a=1&b=2`, `https://img/new.png`)).toBe(`![](https://img/new.png)\n<img src="https://img/new.png">`)
    expect(replaceImageUrl(`没有这张`, `https://a.com/x.png`, `https://img/new.png`)).toBe(`没有这张`)
  })

  it(`发布页不再自己转存，「去处理」回到写稿页；我的图片页有上传按钮`, () => {
    const publish = read(`apps/web/src/views/PublishView.vue`)
    expect(publish).not.toContain(`transfer.run()`)
    expect(publish).toContain(`item.action === 'fix-images'`)
    expect(publish).toContain(`fixImages()`)
    const mine = read(`apps/web/src/components/library/MyImagesPage.vue`)
    expect(mine).toContain(`上传图片`)
    expect(mine).toContain(`@drop.prevent="onDrop"`)
  })
})

describe(`webP 外链图`, () => {
  it(`认得出 WebP（看类型或扩展名），其他图不动`, async () => {
    const { isWebp } = await import(`../apps/web/src/utils/webp-convert`)
    expect(isWebp(new File([`x`], `a.webp`, { type: `` }))).toBe(true)
    expect(isWebp(new File([`x`], `a`, { type: `image/webp` }))).toBe(true)
    expect(isWebp(new File([`x`], `a.png`, { type: `image/png` }))).toBe(false)
  })

  it(`远程取回的 WebP 先转 JPEG 再传`, () => {
    const uploader = read(`apps/web/src/composables/useImageUploader.ts`)
    expect(uploader).toContain(`if (isWebp(file))`)
    expect(uploader).toContain(`file = await webpToJpeg(file)`)
  })
})
