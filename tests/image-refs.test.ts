import { describe, expect, it } from 'vitest'
import { findImageRefs, removeImageRefs, replaceImageRefs } from '../apps/web/src/services/images/image-refs'

describe(`findImageRefs`, () => {
  it(`找出 Markdown 和 HTML 图片的地址与位置`, () => {
    const doc = `前文\n![a](https://a.com/x.png)\n<img src="https://b.com/y.jpg" alt="">\n`
    const refs = findImageRefs(doc)
    expect(refs.map(ref => ref.url)).toEqual([`https://a.com/x.png`, `https://b.com/y.jpg`])
    for (const ref of refs)
      expect(doc.slice(ref.from, ref.to)).toBe(ref.raw)
  })

  it(`跳过围栏代码块和行内代码`, () => {
    const doc = [
      `![真图](https://a.com/x.png)`,
      '```md',
      `![代码里](https://a.com/x.png)`,
      '```',
      '行内 `![也是代码](https://a.com/x.png)` 结束',
    ].join(`\n`)
    expect(findImageRefs(doc).map(ref => ref.from)).toEqual([doc.indexOf(`https://a.com/x.png`)])
  })

  it(`跳过列表项里缩进的围栏代码块`, () => {
    const doc = [
      `- 步骤一`,
      '  ```md',
      `  ![代码里](https://x/a.png)`,
      '  ```',
      `- 步骤二`,
      '    ~~~',
      `    ![代码里](https://x/a.png)`,
      '    ~~~',
      `![围栏外](https://x/b.png)`,
    ].join(`\n`)
    expect(findImageRefs(doc).map(ref => ref.url)).toEqual([`https://x/b.png`])
  })

  it(`网页标签里的 &amp; 解码后作为地址，raw 保留原文`, () => {
    const doc = `<img src="https://a.com/x.png?a=1&amp;b=2">`
    const [ref] = findImageRefs(doc)
    expect(ref.url).toBe(`https://a.com/x.png?a=1&b=2`)
    expect(ref.raw).toBe(`https://a.com/x.png?a=1&amp;b=2`)
  })

  it(`带标题的 Markdown 图片只取地址`, () => {
    const [ref] = findImageRefs(`![a](https://a.com/x.png "标题")`)
    expect(ref.url).toBe(`https://a.com/x.png`)
  })

  it(`data 图也算`, () => {
    expect(findImageRefs(`![](data:image/png;base64,AAAA)`)[0].url).toBe(`data:image/png;base64,AAAA`)
  })
})

describe(`replaceImageRefs`, () => {
  it(`只换图片语法里的地址，代码块里的同一地址不动`, () => {
    const doc = `![a](https://a.com/x.png)\n\`https://a.com/x.png\`\n<img src="https://a.com/x.png">`
    const changes = replaceImageRefs(doc, `https://a.com/x.png`, `https://img.mobi/u/s/1.png`)
    let next = doc
    for (const change of [...changes].sort((a, b) => b.from - a.from))
      next = next.slice(0, change.from) + change.insert + next.slice(change.to)
    expect(next).toBe(`![a](https://img.mobi/u/s/1.png)\n\`https://a.com/x.png\`\n<img src="https://img.mobi/u/s/1.png">`)
  })

  it(`没有匹配时返回空数组`, () => {
    expect(replaceImageRefs(`![a](https://a.com/x.png)`, `https://none`, `https://img`)).toEqual([])
  })
})

describe(`图片语法的完整范围`, () => {
  it(`markdown 图片的 syntaxFrom / syntaxTo 覆盖整个 ![..](..)`, () => {
    const doc = `前 ![a](https://a.com/x.png "标题") 后`
    const [ref] = findImageRefs(doc)
    expect(doc.slice(ref.syntaxFrom, ref.syntaxTo)).toBe(`![a](https://a.com/x.png "标题")`)
  })

  it(`hTML 图片的范围覆盖整个 img 标签，含 src 之后的属性`, () => {
    const doc = `前 <img src="https://b.com/y.jpg" alt="图" width="50"> 后`
    const [ref] = findImageRefs(doc)
    expect(doc.slice(ref.syntaxFrom, ref.syntaxTo)).toBe(`<img src="https://b.com/y.jpg" alt="图" width="50">`)
  })

  it(`自闭合的 img 标签也包含结尾`, () => {
    const doc = `<img src="https://b.com/y.jpg" />`
    const [ref] = findImageRefs(doc)
    expect(doc.slice(ref.syntaxFrom, ref.syntaxTo)).toBe(doc)
  })
})

describe(`removeImageRefs`, () => {
  function apply(doc: string, changes: Array<{ from: number, to: number, insert: string }>) {
    let next = doc
    for (const change of [...changes].sort((a, b) => b.from - a.from))
      next = next.slice(0, change.from) + change.insert + next.slice(change.to)
    return next
  }

  it(`图片独占一行时整行删掉，连换行一起`, () => {
    const doc = `前\n![](https://a.com/1.png)\n后`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(`前\n后`)
  })

  it(`图片在最后一行时连前面的换行一起删，不留空行`, () => {
    const doc = `前\n![](https://a.com/1.png)`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(`前`)
  })

  it(`末尾连着几行都是这张图时，删完不留空行`, () => {
    const doc = `前\n![](https://a.com/1.png)\n![](https://a.com/1.png)`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(`前`)
  })

  it(`文档只有这一张图时删成空文档`, () => {
    const doc = `![](https://a.com/1.png)`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(``)
  })

  it(`同一行有文字时只删图片语法本身`, () => {
    const doc = `看这张 ![](https://a.com/1.png) 很好`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(`看这张  很好`)
  })

  it(`同一行还有别的图时，只删这一张的语法`, () => {
    const doc = `![](https://a.com/1.png)![](https://a.com/2.png)`
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe(`![](https://a.com/2.png)`)
  })

  it(`同一地址出现多次：每处各删各的，改动互不重叠`, () => {
    const doc = `![](https://a.com/1.png)![](https://a.com/1.png)\n中\n<img src="https://a.com/1.png">\n尾`
    const changes = removeImageRefs(doc, `https://a.com/1.png`)
    for (let i = 1; i < changes.length; i++)
      expect(changes[i].from).toBeGreaterThanOrEqual(changes[i - 1].to)
    expect(apply(doc, changes)).toBe(`中\n尾`)
  })

  it(`代码块里的同一地址不动`, () => {
    const doc = '![](https://a.com/1.png)\n`![](https://a.com/1.png)`'
    expect(apply(doc, removeImageRefs(doc, `https://a.com/1.png`))).toBe('`![](https://a.com/1.png)`')
  })

  it(`没有匹配时返回空数组`, () => {
    expect(removeImageRefs(`![](https://a.com/1.png)`, `https://none`)).toEqual([])
  })
})
