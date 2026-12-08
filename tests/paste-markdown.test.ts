import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isInsideCodeFence, pastedHtmlToMarkdown, pastedHtmlToMarkdownDetailed } from '@/utils/paste-markdown'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`富文本粘贴转 Markdown`, () => {
  it(`标题、段落、加粗、斜体、删除线、行内代码`, () => {
    const md = pastedHtmlToMarkdown(
      `<h1>大标题</h1><h3>小标题</h3><p>正文<strong>加粗</strong>和<em>斜体</em>和<del>删除</del>和<code>code</code></p>`,
    )
    expect(md).toBe(`# 大标题\n\n### 小标题\n\n正文**加粗**和*斜体*和~~删除~~和\`code\``)
  })

  it(`链接和图片`, () => {
    const md = pastedHtmlToMarkdown(
      `<p><a href="https://example.com/a?x=1">示例</a></p><p><img src="https://example.com/p.png" alt="配图"></p>`,
    )
    expect(md).toBe(`[示例](https://example.com/a?x=1)\n\n![配图](https://example.com/p.png)`)
  })

  it(`无序、有序和嵌套列表用 "- " 与 "1. "，不带多余空格`, () => {
    const md = pastedHtmlToMarkdown(
      `<ul><li>甲<ul><li>甲一</li><li>甲二</li></ul></li><li>乙</li></ul><ol><li>一</li><li>二</li></ol>`,
    )
    expect(md).toBe(`- 甲\n  - 甲一\n  - 甲二\n- 乙\n\n1. 一\n2. 二`)
  })

  it(`任务列表`, () => {
    const md = pastedHtmlToMarkdown(
      `<ul><li><input type="checkbox" checked> 已完成</li><li><input type="checkbox"> 待办</li></ul>`,
    )
    expect(md).toBe(`- [x] 已完成\n- [ ] 待办`)
  })

  it(`引用和围栏代码块`, () => {
    const md = pastedHtmlToMarkdown(
      `<blockquote><p>引用一句</p></blockquote><pre><code class="language-js">const a = 1\nconsole.log(a)</code></pre>`,
    )
    expect(md).toBe(`> 引用一句\n\n\`\`\`js\nconst a = 1\nconsole.log(a)\n\`\`\``)
  })

  it(`有表头的表格转为 GFM 表格`, () => {
    const md = pastedHtmlToMarkdown(
      `<table><thead><tr><th>名称</th><th>数量</th></tr></thead><tbody><tr><td>苹果</td><td>3</td></tr></tbody></table>`,
    )
    expect(md).toBe(`| 名称 | 数量 |\n| --- | --- |\n| 苹果 | 3 |`)
  })

  it(`没有表头的网页表格，首行当作表头；单元格里的段落和竖线不破坏表格`, () => {
    const md = pastedHtmlToMarkdown(
      `<table><tr><td>甲</td><td>乙</td></tr><tr><td><p>一</p><p>二</p></td><td>a|b</td></tr></table>`,
    )
    expect(md).toBe(`| 甲 | 乙 |\n| --- | --- |\n| 一 二 | a\\|b |`)
  })

  it(`浏览器复制自带的 meta 与 StartFragment 标记被清掉`, () => {
    const md = pastedHtmlToMarkdown(
      `<meta charset="utf-8"><html><body><!--StartFragment--><h2>标题</h2><!--EndFragment--></body></html>`,
    )
    expect(md).toBe(`## 标题`)
  })

  it(`script 和 style 内容不会进入结果`, () => {
    const md = pastedHtmlToMarkdown(`<style>.a{color:red}</style><script>alert(1)</script><h2>标题</h2>`)
    expect(md).toBe(`## 标题`)
  })

  it(`谷歌文档的 font-weight:700 span 视为加粗，外层 font-weight:normal 的 b 不算加粗`, () => {
    const md = pastedHtmlToMarkdown(
      `<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:700">重点</span>和<span style="font-style:italic">强调</span>和<span style="text-decoration:line-through">作废</span></p></b>`,
    )
    expect(md).toBe(`**重点**和*强调*和~~作废~~`)
  })

  it(`只有 div/span 加样式的 HTML（IDE、终端复制）不转换，交回默认粘贴`, () => {
    expect(pastedHtmlToMarkdown(`<div style="color:#ccc"><span style="color:red">const</span> a = 1</div>`)).toBeNull()
    expect(pastedHtmlToMarkdown(`<p>只是一段带样式的话</p>`)).toBeNull()
    expect(pastedHtmlToMarkdown(``)).toBeNull()
  })

  it(`结果为空时返回 null`, () => {
    expect(pastedHtmlToMarkdown(`<strong> </strong>`)).toBeNull()
  })

  it(`飞书表格：带 colgroup、th 首行、单元格样式，转成 GFM 表格而不是留下一大段 HTML`, () => {
    const cell = `colspan="1" rowspan="1" style="border:1px solid rgb(222, 224, 227);font-size:10pt;padding:8px;vertical-align:top;"`
    const md = pastedHtmlToMarkdown(
      `<table class="ace-table" data-ace-table-col-widths="258;205;269" style="border:none;border-collapse:collapse;table-layout:fixed;width:500px;">`
      + `<colgroup><col width="258"><col width="205"><col width="269"></colgroup><tbody>`
      + `<tr style="height:39px;"><th><strong>核心成员</strong></th><th><strong>部门</strong></th><th><strong>项目角色与负责事项</strong></th></tr>`
      + `<tr style="height:39px;"><td ${cell}>输入“@+人名”提及项目成员</td><td ${cell}></td><td ${cell}></td></tr>`
      + `<tr style="height:39px;"><td ${cell}></td><td ${cell}></td><td ${cell}></td></tr></tbody></table>`,
    )
    expect(md).not.toContain(`<`)
    expect(md).toBe(
      `| 核心成员 | 部门 | 项目角色与负责事项 |\n| --- | --- | --- |\n| 输入“@+人名”提及项目成员 |  |  |\n|  |  |  |`,
    )
  })

  it(`单元格里再嵌一张表时压平成文字，整张表仍是 Markdown`, () => {
    const md = pastedHtmlToMarkdown(
      `<table><thead><tr><th>甲</th><th>乙</th></tr></thead><tbody><tr><td><table><tr><td>内一</td><td>内二</td></tr></table></td><td>x</td></tr></tbody></table>`,
    )
    expect(md).toBe(`| 甲 | 乙 |\n| --- | --- |\n| 内一 内二 | x |`)
  })

  it(`标题里的加粗是多余的，转成纯标题`, () => {
    expect(pastedHtmlToMarkdown(`<h2><strong>项目背景</strong></h2><h4><b>项目群组</b></h4>`)).toBe(`## 项目背景\n\n#### 项目群组`)
  })

  it(`围栏代码块里的连续空格不会被整理掉`, () => {
    const md = pastedHtmlToMarkdown(`<pre><code>a   | b\n  c</code></pre>`)
    expect(md).toBe(`\`\`\`\na   | b\n  c\n\`\`\``)
  })

  it(`不安全的链接被去掉，只留文字`, () => {
    expect(pastedHtmlToMarkdown(`<p><a href="javascript:alert(1)">点我</a><strong>粗</strong></p>`)).toBe(`点我**粗**`)
  })

  it(`笔记软件 Notion 的图片只给内部引用 attachment:，没有真实地址：位置留成空图片，并统计张数`, () => {
    const result = pastedHtmlToMarkdownDetailed(
      `<p>前文</p><img src="attachment:ea49ab2a-6e88-4d62-83e1-678735f321a3:image.png" alt="image.png"><p>后文</p>`
      + `<img src="attachment:ec621296-f5a5-4eae-b7ea-7d09458f4bf9:image.png" alt="image.png">`,
    )
    expect(result).toEqual({
      markdown: `前文\n\n![需要重新插入图片]()\n\n后文\n\n![需要重新插入图片]()`,
      skippedImages: 2,
    })
  })

  it(`只有图片、没有其他结构的 Notion 内容也要转换，而不是退回只剩 "!image.png" 的纯文本`, () => {
    expect(pastedHtmlToMarkdown(`<img src="attachment:a:image.png" alt="image.png">`)).toBe(`![需要重新插入图片]()`)
  })

  it(`本地文件和内嵌 base64 图片同样不带过来，base64 不会灌进编辑器`, () => {
    const result = pastedHtmlToMarkdownDetailed(
      `<p><strong>粗</strong><img src="file:///C:/a.png" alt="本地"><img src="data:image/png;base64,AAAA" alt="内嵌"></p>`,
    )
    expect(result?.markdown).toBe(`**粗**![需要重新插入图片：本地]()![需要重新插入图片：内嵌]()`)
    expect(result?.skippedImages).toBe(2)
  })

  it(`省略协议的图片地址 //host/path 补成 https`, () => {
    expect(pastedHtmlToMarkdown(`<img src="//img.example.com/a.jpg" alt="a">`)).toBe(`![a](https://img.example.com/a.jpg)`)
  })

  it(`懒加载图片：真实地址在 data-src 等属性里，src 只是占位图`, () => {
    const cases: Array<[string, string]> = [
      [`<img src="data:image/gif;base64,R0lGOD" data-src="https://e.com/a.jpg" alt="a">`, `![a](https://e.com/a.jpg)`],
      [`<img src="https://e.com/blank.gif" data-original="https://e.com/a.jpg" alt="a">`, `![a](https://e.com/a.jpg)`],
      [`<img data-lazy-src="//e.com/a.jpg" alt="a">`, `![a](https://e.com/a.jpg)`],
      [`<img data-actualsrc="https://e.com/a.jpg" alt="a">`, `![a](https://e.com/a.jpg)`],
    ]
    for (const [html, expected] of cases)
      expect(pastedHtmlToMarkdownDetailed(html)).toEqual({ markdown: expected, skippedImages: 0 })
  })

  it(`没有 src 时取 srcset 的第一个地址，picture 里的 source 也算`, () => {
    expect(pastedHtmlToMarkdown(`<img srcset="https://e.com/1x.jpg 1x, https://e.com/2x.jpg 2x" alt="s">`)).toBe(`![s](https://e.com/1x.jpg)`)
    expect(pastedHtmlToMarkdown(`<picture><source srcset="https://e.com/p.webp 1x"><img alt="p"></picture>`)).toBe(`![p](https://e.com/p.webp)`)
  })

  it(`有图片说明、没有图片的 figure（百家号等）按「图片没带过来」处理，说明文字作为空图片的 alt`, () => {
    expect(pastedHtmlToMarkdownDetailed(
      `<p>前</p><figure class="image"><figcaption contenteditable="false">中网供图</figcaption></figure><p>后</p>`
      + `<figure class="image"><figcaption>中网供图</figcaption></figure>`,
    )).toEqual({
      markdown: `前\n\n![需要重新插入图片：中网供图]()\n\n后\n\n![需要重新插入图片：中网供图]()`,
      skippedImages: 2,
    })
  })

  it(`figure 里有图片时照常转换，说明文字仍是正文，不计入缺图`, () => {
    expect(pastedHtmlToMarkdownDetailed(
      `<figure><img src="https://e.com/a.png" alt="a"><figcaption>说明</figcaption></figure>`,
    )).toEqual({ markdown: `![a](https://e.com/a.png)\n\n说明`, skippedImages: 0 })
  })

  describe(`各平台复制：图片没带过来时统一提示需要重新插入`, () => {
    const MISSING = `![需要重新插入图片]()`
    const cases: Array<[string, string, string, number]> = [
      [`Notion：attachment: 内部引用`, `<p>文</p><img src="attachment:ea49ab2a:image.png" alt="image.png">`, `文\n\n${MISSING}`, 1],
      [`飞书：blob: 临时地址`, `<p>文</p><img src="blob:https://x.feishu.cn/6f1c" alt="">`, `文\n\n${MISSING}`, 1],
      [`Word：file:/// 本机路径`, `<p>文</p><img src="file:///C:/Users/a/clip_image001.png" alt="">`, `文\n\n${MISSING}`, 1],
      [`网页：没有 src 也没有懒加载属性`, `<p>文</p><img alt="">`, `文\n\n${MISSING}`, 1],
      [`网页：相对路径`, `<p>文</p><img src="/static/a.png" alt="">`, `文\n\n${MISSING}`, 1],
      [`百家号：figure 只有说明`, `<p>文</p><figure><figcaption>供图</figcaption></figure>`, `文\n\n![需要重新插入图片：供图]()`, 1],
      [`较大的内嵌 svg 图`, `<p>文</p><svg width="400" height="300"><rect/></svg>`, `文\n\n${MISSING}`, 1],
      [`canvas 画出来的图`, `<p>文</p><canvas width="640" height="480"></canvas>`, `文\n\n${MISSING}`, 1],
    ]
    for (const [name, html, markdown, skippedImages] of cases) {
      it(name, () => {
        expect(pastedHtmlToMarkdownDetailed(html)).toEqual({ markdown, skippedImages })
      })
    }

    it(`有说明文字的 alt 保留在占位里，文件名样的 alt 不重复写`, () => {
      expect(pastedHtmlToMarkdown(`<img src="attachment:a:b" alt="三号会议室">`)).toBe(`![需要重新插入图片：三号会议室]()`)
      expect(pastedHtmlToMarkdown(`<img src="attachment:a:b" alt="IMG_0042.JPG">`)).toBe(MISSING)
    })

    it(`小图标 svg、1x1 追踪像素不当作缺图，也不产生噪音`, () => {
      expect(pastedHtmlToMarkdownDetailed(`<h2>标题</h2><svg width="16" height="16"><path/></svg><img src="https://t.com/p.gif" width="1" height="1">`))
        .toEqual({ markdown: `## 标题`, skippedImages: 0 })
    })

    it(`行内表情图（class 含 emoji）换成它的 alt 文字`, () => {
      expect(pastedHtmlToMarkdown(`<p>好<img class="emoji" src="https://e.com/1f600.png" alt="😀">的<strong>粗</strong></p>`)).toBe(`好😀的**粗**`)
    })

    it(`微信公众号文章：懒加载图片取 data-src，不算缺图`, () => {
      expect(pastedHtmlToMarkdownDetailed(
        `<p>文</p><img src="data:image/svg+xml,%3Csvg%3E" data-src="https://mmbiz.qpic.cn/a/0?wx_fmt=png" alt="">`,
      )).toEqual({ markdown: `文\n\n![](https://mmbiz.qpic.cn/a/0?wx_fmt=png)`, skippedImages: 0 })
    })

    it(`谷歌文档：带真实地址的图片原样保留`, () => {
      expect(pastedHtmlToMarkdownDetailed(`<p>文</p><img src="https://lh7-rt.googleusercontent.com/docsz/AD_4n" alt="图">`))
        .toEqual({ markdown: `文\n\n![图](https://lh7-rt.googleusercontent.com/docsz/AD_4n)`, skippedImages: 0 })
    })
  })

  it(`图片都有真实地址时 skippedImages 为 0`, () => {
    expect(pastedHtmlToMarkdownDetailed(`<img src="https://e.com/a.png" alt="a">`)).toEqual({
      markdown: `![a](https://e.com/a.png)`,
      skippedImages: 0,
    })
  })

  it(`链接里套块级元素（作者名片、卡片）时压成一行，不把 [ 和 ](地址) 拆到几行`, () => {
    const url = `https://author.baidu.com/home?from=bjh_article&app_id=1601769692556620`
    expect(pastedHtmlToMarkdown(`<p>前</p><a href="${url}"><div><span>京报网</span></div></a><p>后<strong>粗</strong></p>`))
      .toBe(`前\n\n[京报网](${url})\n\n后**粗**`)
    expect(pastedHtmlToMarkdown(`<a href="https://a.com/x"><p>标题</p><p>副标题</p></a><strong>粗</strong>`))
      .toBe(`[标题 副标题](https://a.com/x) **粗**`)
  })

  it(`没有任何内容的链接（只包着已被去掉的头像等）整个去掉，不留 [](地址)`, () => {
    expect(pastedHtmlToMarkdown(`<p><a href="https://a.com/x"><div> </div></a>正文<strong>粗</strong></p>`)).toBe(`正文**粗**`)
  })

  it(`包着图片的链接保留，图片不算空内容`, () => {
    expect(pastedHtmlToMarkdown(`<a href="https://a.com"><img src="https://e.com/a.png" alt="a"></a>`))
      .toBe(`[![a](https://e.com/a.png)](https://a.com)`)
  })

  it(`相对链接保持原样`, () => {
    expect(pastedHtmlToMarkdown(`<p><a href="/docs/a">文档</a></p>`)).toBe(`[文档](/docs/a)`)
  })
})

describe(`围栏代码块内不转换`, () => {
  it(`光标停在未闭合的围栏里才算在代码块内`, () => {
    expect(isInsideCodeFence(`正文\n\n\`\`\`js\nconst a = 1\n`)).toBe(true)
    expect(isInsideCodeFence(`~~~\n内容\n`)).toBe(true)
    expect(isInsideCodeFence(`\`\`\`js\ncode\n\`\`\`\n\n正文`)).toBe(false)
    expect(isInsideCodeFence(`\`\`\`\`\n\`\`\`\n内层\n`)).toBe(true)
    expect(isInsideCodeFence(`普通文本`)).toBe(false)
  })
})

describe(`编辑器接入富文本粘贴转换`, () => {
  const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`转换模块按需加载，不进首屏`, () => {
    expect(editor).toMatch(/import\(\s*`@\/utils\/paste-markdown`\s*\)/)
    expect(editor).not.toMatch(/^import .* from `@\/utils\/paste-markdown`/mu)
  })

  it(`保留文件粘贴分支，转换排在文件之后、转换结果直接插入；不再有粘贴时的图片占位转存`, () => {
    const file = editor.indexOf(`item.kind === \`file\``)
    const html = editor.indexOf(`text/html`)
    const insert = editor.indexOf(`insert: converted.markdown`)
    expect(file).toBeGreaterThan(-1)
    expect(html).toBeGreaterThan(file)
    expect(insert).toBeGreaterThan(html)
    // 外链图交给自动转存队列，粘贴处理器里不再自己占位、转存
    expect(editor).not.toContain(`mdImgRegex`)
    expect(editor).not.toContain(`转存中`)
  })

  it(`快捷键 Cmd/Ctrl+Shift+V 走纯文本，粘贴后给出撤销入口`, () => {
    expect(editor).toContain(`shiftKey`)
    expect(editor).toContain(`已转换为 Markdown`)
    expect(editor).toContain(`撤销转换`)
    expect(editor).toContain(`skippedImages`)
    expect(editor).toContain(`需要重新插入`)
  })
})
