import type { ImageData } from '../apps/obsidian/src/convert'
import { describe, expect, it, vi } from 'vitest'
import { convertNote } from '../apps/obsidian/src/convert'

const PNG: ImageData = { mime: `image/png`, base64: `AAAA` }

function setup() {
  const readImage = vi.fn(async (ref: string): Promise<ImageData | null> => (ref.startsWith(`missing`) ? null : PNG))
  return { readImage, convert: (raw: string, fileName = `笔记.md`) => convertNote(raw, { fileName, readImage }) }
}

describe(`frontmatter 与标题`, () => {
  it(`去掉 frontmatter，标题取 title 字段（去引号）`, async () => {
    const { convert } = setup()
    const result = await convert(`---\ntitle: "我的文章"\ntags: [a]\n---\n\n正文`)
    expect(result.title).toBe(`我的文章`)
    expect(result.markdown).toBe(`正文`)
  })

  it(`没有 frontmatter 时标题用文件名（去 .md）`, async () => {
    const { convert } = setup()
    const result = await convert(`正文`, `读书笔记.md`)
    expect(result.title).toBe(`读书笔记`)
    expect(result.markdown).toBe(`正文`)
  })

  it(`没有 title 字段时也用文件名`, async () => {
    const { convert } = setup()
    expect((await convert(`---\ntags: [a]\n---\n正文`, `甲.md`)).title).toBe(`甲`)
  })

  it(`空 frontmatter 与 CRLF 都能处理`, async () => {
    const { convert } = setup()
    expect((await convert(`---\n---\n正文`)).markdown).toBe(`正文`)
    expect((await convert(`---\r\ntitle: 乙\r\n---\r\n第一行\r\n第二行`)).markdown).toBe(`第一行\n第二行`)
  })

  it(`只去掉开头的 frontmatter，保留正文里的分隔线`, async () => {
    const { convert } = setup()
    const result = await convert(`---\ntitle: 甲\n---\n正文\n\n---\n\n后文`)
    expect(result.title).toBe(`甲`)
    expect(result.markdown).toBe(`正文\n\n---\n\n后文`)
  })

  it(`空 frontmatter 后面正文里还有分隔线时，分隔线保留`, async () => {
    const { convert } = setup()
    expect((await convert(`---\n---\n正文\n\n---\n\n后文`)).markdown).toBe(`正文\n\n---\n\n后文`)
  })
})

describe(`注释与双链`, () => {
  it(`去掉行内与跨行注释`, async () => {
    const { convert } = setup()
    expect((await convert(`前%%隐藏%%后`)).markdown).toBe(`前后`)
    expect((await convert(`甲\n%%\n多行\n注释\n%%\n乙`)).markdown).toBe(`甲\n\n乙`)
  })

  it(`双链转成纯文本：别名优先，路径取最后一段，锚点去掉`, async () => {
    const { convert } = setup()
    const result = await convert(`见[[笔记甲]]、[[文件夹/笔记乙|别名]]、[[笔记丙#小节]]、[[笔记丁#^块|丁]]`)
    expect(result.markdown).toBe(`见笔记甲、别名、笔记丙、丁`)
  })

  it(`非图片的嵌入 ![[笔记]] 也转成纯文本`, async () => {
    const { convert } = setup()
    expect((await convert(`![[被嵌入的笔记]]`)).markdown).toBe(`被嵌入的笔记`)
  })
})

describe(`图片`, () => {
  it(`库内嵌入图片内联成 data URI，alt 取文件名`, async () => {
    const { convert, readImage } = setup()
    const result = await convert(`![[assets/a.png]]`)
    expect(readImage).toHaveBeenCalledWith(`assets/a.png`)
    expect(result.markdown).toBe(`![a](data:image/png;base64,AAAA)`)
  })

  it(`数字尺寸不当作 alt，文字别名当作 alt`, async () => {
    const { convert } = setup()
    expect((await convert(`![[a.png|300]]`)).markdown).toBe(`![a](data:image/png;base64,AAAA)`)
    expect((await convert(`![[a.png|300x200]]`)).markdown).toBe(`![a](data:image/png;base64,AAAA)`)
    expect((await convert(`![[a.png|封面图]]`)).markdown).toBe(`![封面图](data:image/png;base64,AAAA)`)
  })

  it(`读不到的图片留文字占位并给出警告`, async () => {
    const { convert } = setup()
    const result = await convert(`![[missing.png]]`)
    expect(result.markdown).toBe(`（图片未载入：missing.png）`)
    expect(result.warnings).toEqual([`图片未载入：missing.png`])
  })

  it(`相对路径图片：先做百分号解码再读取，外链与 data 图片不动`, async () => {
    const { convert, readImage } = setup()
    const result = await convert(`![图](my%20pic.png)\n![远](https://a.com/x.png)\n![内](data:image/png;base64,ZZZ)`)
    expect(readImage).toHaveBeenCalledTimes(1)
    expect(readImage).toHaveBeenCalledWith(`my pic.png`)
    expect(result.markdown).toBe(`![图](data:image/png;base64,AAAA)\n![远](https://a.com/x.png)\n![内](data:image/png;base64,ZZZ)`)
  })
})

describe(`callout`, () => {
  it(`有标题：转引用块，标题加粗并另起一段`, async () => {
    const { convert } = setup()
    expect((await convert(`> [!note] 提示\n> 正文一行`)).markdown).toBe(`> **提示**\n>\n> 正文一行`)
  })

  it(`没有标题：用类型名首字母大写；折叠标记被忽略`, async () => {
    const { convert } = setup()
    expect((await convert(`> [!warning]-\n> 内容`)).markdown).toBe(`> **Warning**\n>\n> 内容`)
  })

  it(`嵌套引用里的 callout 也处理`, async () => {
    const { convert } = setup()
    expect((await convert(`> > [!tip] 里层\n> > 内容`)).markdown).toBe(`> > **里层**\n> >\n> > 内容`)
  })
})

describe(`代码保护`, () => {
  it(`围栏代码块与行内代码里的内容不处理`, async () => {
    const { convert } = setup()
    const raw = ['外面[[甲]]', '```js', 'const a = "[[乙]] %%丙%%"', '```', '行内 `[[丁]]` 结束'].join('\n')
    const result = await convert(raw)
    expect(result.markdown).toBe(['外面甲', '```js', 'const a = "[[乙]] %%丙%%"', '```', '行内 `[[丁]]` 结束'].join('\n'))
  })

  it(`波浪线围栏里的内容也不处理`, async () => {
    const { convert } = setup()
    const raw = `外面[[甲]]\n~~~\n[[乙]]\n~~~\n后面[[丙]]`
    expect((await convert(raw)).markdown).toBe(`外面甲\n~~~\n[[乙]]\n~~~\n后面丙`)
  })

  it(`四个反引号的围栏不会被里面的三个反引号提前关闭`, async () => {
    const { convert } = setup()
    const raw = '````md\n```\n[[乙]]\n```\n````\n后面[[丙]]'
    expect((await convert(raw)).markdown).toBe('````md\n```\n[[乙]]\n```\n````\n后面丙')
  })
})
