import { describe, expect, it } from 'vitest'
import { fixWeChatLineHeightForClipboard } from '@/utils/wechat-line-height'

function mount(html: string) {
  const root = document.createElement(`div`)
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

function mixedMeasuredHosts(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(`p, div, section, h1, h2, h3, h4, h5, h6, li, td, a`)).filter((host) => {
    if (host.closest(`svg, code`))
      return false
    const nodes = Array.from(host.childNodes)
    return nodes.some(node => node.nodeType === Node.ELEMENT_NODE)
      && nodes.some(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))
  })
}

describe(`fixWeChatLineHeightForClipboard`, () => {
  it(`含文字且行高为 0 的节点不再是 0，纯图片父节点可以保持 0`, () => {
    const root = mount(`
      <p style="font-size:0; line-height:0;">&nbsp;</p>
      <section style="font-size:0; line-height:0;"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt=""></section>
    `)
    fixWeChatLineHeightForClipboard(root)
    const paragraph = root.querySelector(`p`)!
    const figure = root.querySelector(`section`)!
    expect(paragraph.style.lineHeight).not.toBe(`0`)
    expect(paragraph.style.lineHeight).not.toBe(`0px`)
    expect(Number.parseFloat(paragraph.style.fontSize)).toBeGreaterThanOrEqual(12)
    expect(figure.style.lineHeight === `0` || figure.style.lineHeight === `0px`).toBe(true)
    root.remove()
  })

  it(`行内格式保留自己的盒子：下划线、删除线、行内代码底色和内边距都在`, () => {
    const root = mount(`
      <p style="font-size:16px; line-height:1.8;">
        <strong style="font-weight:700; text-decoration: underline 2px rgb(15, 98, 254);">加粗</strong>
        <del>删除</del>
        <u>下划线</u>
        <a href="https://editor.example.com/" style="color:#175cd3;">链接</a>
        <code style="background:#f3f4f6; padding:0 4px; font-family:monospace;">code</code>
      </p>
    `)
    fixWeChatLineHeightForClipboard(root)
    const strong = root.querySelector(`strong`)!
    const code = root.querySelector(`code`)!
    ;[`strong`, `del`, `u`, `a`, `code`].forEach((tag) => {
      expect((root.querySelector(tag) as HTMLElement).style.display).not.toBe(`contents`)
    })
    expect(strong.style.textDecoration).toContain(`underline`)
    expect(strong.style.fontWeight).toBe(`700`)
    expect(root.querySelector(`a`)!.getAttribute(`href`)).toBe(`https://editor.example.com/`)
    expect(code.style.backgroundColor).toBe(`rgb(243, 244, 246)`)
    expect(code.style.paddingLeft).toBe(`4px`)
    root.remove()
  })

  it(`有多段格式的块，所有直接文字包进无样式 span[leaf]`, () => {
    const root = mount(`
      <ul><li>• 移动端画板：<strong>单段</strong>说明</li></ul>
      <h3><span style="display:inline-block; width:1.4em; border-top:1px solid #c4bbae;">&nbsp;</span>1. Markdown 写作<span style="display:inline-block; width:1.4em; border-top:1px solid #c4bbae;">&nbsp;</span></h3>
      <p>只有一段正文</p>
    `)
    fixWeChatLineHeightForClipboard(root)
    const item = root.querySelector(`li`)!
    const heading = root.querySelector(`h3`)!
    expect(Array.from(item.childNodes).some(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))).toBe(false)
    expect(Array.from(heading.childNodes).some(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))).toBe(false)
    expect(root.querySelector(`li strong`)!.textContent).toBe(`单段`)
    root.querySelectorAll(`span[leaf]`).forEach(span => expect(span.getAttribute(`style`)).toBeNull())
    expect(root.querySelector(`p`)!.children.length).toBe(0)
    root.remove()
  })

  it(`官方实测会判重叠的长混排段落包裸直接文字且不再补 padding`, () => {
    const root = mount(`
      <p style="font-size:16px; line-height:1.75;">In this article, you will learn how to design, scale, and secure <strong>tool calling</strong> in AI agents so that the layer connecting model reasoning to real-world action holds up in production. 在本文中，您将学习如何设计、扩展和保护工具调用，以便将模型推理与现实世界行动连接起来的层在生产环境中能够正常运行。</p>
    `)
    const host = root.querySelector(`p`)!
    fixWeChatLineHeightForClipboard(root)
    expect(Array.from(host.childNodes).filter(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))).toHaveLength(0)
    expect(host.querySelectorAll(`:scope > span[leaf]`)).toHaveLength(2)
    expect(root.innerHTML).not.toContain(`padding-top`)
    root.remove()
  })

  it(`列表圆点保留自己的元素和颜色`, () => {
    const root = mount(`
      <ul><li><span class="listitem-marker" style="color:#0f62fe;">• </span>列表正文</li></ul>
    `)
    fixWeChatLineHeightForClipboard(root)
    const marker = root.querySelector(`.listitem-marker`) as HTMLElement
    expect(marker.textContent).toBe(`• `)
    expect(marker.style.color).toBe(`rgb(15, 98, 254)`)
    expect(root.querySelector(`li`)!.textContent).toBe(`• 列表正文`)
    root.remove()
  })

  it(`墨笔列表项的圆点、正文和软换行包进同一个无样式 section`, () => {
    const root = mount(`
      <ul><li class="listitem"><span class="listitem-marker" style="color:#0f62fe;">• </span>English line<br>中文第二行</li>
      <li class="listitem"><span class="listitem-marker">• </span>单行中文列表项</li></ul>
    `)
    const textBefore = root.textContent
    fixWeChatLineHeightForClipboard(root)

    root.querySelectorAll(`li`).forEach((item) => {
      const blocks = Array.from(item.children)
      expect(blocks.every(child => child.tagName === `SECTION`)).toBe(true)
      expect(Array.from(item.childNodes).some(node => node.nodeType === Node.TEXT_NODE && /\S/.test(node.textContent || ``))).toBe(false)
      const first = blocks[0] as HTMLElement
      expect(first.style.margin).toBe(`0px`)
      expect(first.style.padding).toBe(`0px`)
      expect(first.firstElementChild!.classList.contains(`listitem-marker`)).toBe(true)
    })
    expect(root.querySelector(`li`)!.children).toHaveLength(1)
    expect(root.querySelector(`li section br`)).not.toBeNull()
    expect(root.querySelectorAll(`li section > span[leaf]`)).toHaveLength(3)
    expect(root.innerHTML).not.toMatch(/padding-top:\s*[\d.]+em/)
    expect(root.textContent).toBe(textBefore)
    root.remove()
  })

  it(`列表包裹可重复执行，非 listitem 的 li 不动`, () => {
    const root = mount(`
      <ul><li class="listitem"><span class="listitem-marker">• </span>项</li></ul>
      <ul><li><span>预设</span>正文</li></ul>
    `)
    fixWeChatLineHeightForClipboard(root)
    const once = root.innerHTML
    fixWeChatLineHeightForClipboard(root)
    expect(root.innerHTML).toBe(once)
    expect(root.querySelectorAll(`ul`)[1].querySelector(`section`)).toBeNull()
    root.remove()
  })

  it(`墨笔列表项包裹后圆点保留自己的元素和颜色`, () => {
    const root = mount(`
      <ul><li class="listitem"><span class="listitem-marker" style="color:#0f62fe;">• </span>列表正文</li></ul>
    `)
    fixWeChatLineHeightForClipboard(root)
    const marker = root.querySelector(`section > .listitem-marker`) as HTMLElement
    expect(marker.textContent).toBe(`• `)
    expect(marker.style.color).toBe(`rgb(15, 98, 254)`)
    expect(root.querySelector(`li`)!.textContent).toBe(`• 列表正文`)
    root.remove()
  })

  it(`标题装饰和引用标签留在宿主里，与预览位置一致`, () => {
    const root = mount(`
      <h1><span style="display:block; color:#686868; font-size:8px; line-height:1.2;">DRAWING / GENERAL</span>墨笔产品介绍</h1>
      <h2><span style="display:inline-block; padding:0.18em 0.48em; background:#111; color:#fff;">SECTION</span>产品简介</h2>
      <blockquote><span style="display:block;">EDITOR'S NOTE</span><p>引用正文</p></blockquote>
    `)
    fixWeChatLineHeightForClipboard(root)
    expect(root.querySelector(`h1`)!.firstElementChild?.textContent).toBe(`DRAWING / GENERAL`)
    expect(root.querySelector(`h1`)!.textContent).toBe(`DRAWING / GENERAL墨笔产品介绍`)
    expect(root.querySelector(`h2`)!.firstElementChild?.textContent).toBe(`SECTION`)
    expect(root.querySelector(`blockquote`)!.firstElementChild?.textContent).toBe(`EDITOR'S NOTE`)
    root.remove()
  })

  it(`悬挂标签落在标题左侧留白里就原样保留，放不下才收回成单独一行`, () => {
    const root = mount(`
      <h2 class="fits" style="margin-left:28px; border-left-width:0.3em; padding-left:0.72em; font-size:19.32px;"><span style="display:inline-block; width:3.2em; margin-left:-4.6em; font-size:8.68px;">FIG.1</span>产品简介</h2>
      <h2 class="tight" style="margin-left:0px; font-size:19.32px;"><span style="display:inline-block; width:3.2em; margin-left:-4.6em; font-size:8.68px;">FIG.2</span>核心能力</h2>
    `)
    fixWeChatLineHeightForClipboard(root)
    const kept = root.querySelector(`.fits span`) as HTMLElement
    const pulled = root.querySelector(`.tight span`) as HTMLElement
    expect(kept.style.marginLeft).toBe(`-4.6em`)
    expect(kept.style.width).toBe(`3.2em`)
    expect(kept.style.display).toBe(`inline-block`)
    expect(pulled.style.marginLeft === `0` || pulled.style.marginLeft === `0px`).toBe(true)
    expect(pulled.style.display).toBe(`block`)
    expect(pulled.textContent).toBe(`FIG.2`)
    root.remove()
  })

  it(`混排块保留祖先的 overflow，表格单元格文字也包进 span[leaf]`, () => {
    const root = mount(`
      <blockquote style="overflow:auto;"><p>前 <strong>一</strong> 后</p></blockquote>
      <section style="overflow-x:auto;"><table><tbody><tr><td>格 <strong>粗</strong> 子</td></tr></tbody></table></section>
    `)
    fixWeChatLineHeightForClipboard(root)
    const quote = root.querySelector(`blockquote`) as HTMLElement
    const scroller = root.querySelector(`section`) as HTMLElement
    expect(quote.style.overflow).toBe(`auto`)
    expect(root.querySelector(`p`)!.firstElementChild?.tagName).toBe(`SPAN`)
    expect(scroller.style.overflowX).toBe(`auto`)
    const cellLeaf = root.querySelector(`td`)!.firstElementChild as HTMLElement
    expect(cellLeaf.matches(`span[leaf]`)).toBe(true)
    expect(cellLeaf.textContent).toBe(`格 `)
    expect(cellLeaf.nextElementSibling?.tagName).toBe(`STRONG`)
    root.remove()
  })

  it(`混排块的裸文字都包进无样式 span[leaf]，公众号行高兜底检测不会再量到`, () => {
    const root = mount(`
      <p>前<strong>粗</strong>中<em>斜</em>后<a href="#">链</a>尾<code>c</code>完</p>
      <p>纯文字段落</p>
      <ul><li><span class="listitem-marker" style="color:#0f62fe;">• </span>项<a href="#">链</a>和 <code>c</code>尾</li></ul>
      <blockquote style="overflow:auto;"><p>引用<strong>粗</strong>和<a href="#">链</a>的段落。</p></blockquote>
      <section style="overflow-x:auto;"><table><tbody><tr><td>单元格 <strong>加粗</strong></td><td>单元格 <code>code</code></td></tr></tbody></table></section>
      <pre><code>const a = 1<span class="hljs-keyword">return</span> b</code></pre>
    `)
    const plainBefore = root.textContent
    fixWeChatLineHeightForClipboard(root)

    expect(mixedMeasuredHosts(root)).toHaveLength(0)
    expect(root.querySelectorAll(`span[leaf]`).length).toBeGreaterThan(0)
    root.querySelectorAll(`span[leaf]`).forEach(span => expect(span.getAttribute(`style`)).toBeNull())
    expect(root.querySelector(`p:nth-of-type(2)`)!.innerHTML).toBe(`纯文字段落`)
    expect(root.querySelector(`code span[leaf]`)).toBeNull()
    expect(root.innerHTML).not.toMatch(/padding-top:\s*[\d.]+em/)
    expect((root.querySelector(`blockquote`) as HTMLElement).style.overflow).toBe(`auto`)
    expect(root.textContent).toBe(plainBefore)
    root.remove()
  })

  it(`重复调用不会再包一层`, () => {
    const root = mount(`<p>前<strong>粗</strong>后</p>`)
    fixWeChatLineHeightForClipboard(root)
    const once = root.innerHTML
    fixWeChatLineHeightForClipboard(root)
    expect(root.innerHTML).toBe(once)
    root.remove()
  })

  it(`负右 margin 收回为 0，标题不探出容器右边`, () => {
    const root = mount(`<h2 style="margin: 26px -0.45em 13px 0px;">一、产品简介<span style="display:inline-block; width:0.65em; margin-left:0.55em;"></span></h2>`)
    fixWeChatLineHeightForClipboard(root)
    const heading = root.querySelector(`h2`)!
    expect(heading.style.marginRight === `0` || heading.style.marginRight === `0px`).toBe(true)
    expect(heading.style.marginTop).toBe(`26px`)
    root.remove()
  })

  it(`无文字装饰的固定宽度改为等值 min/max-width，有文字的不动`, () => {
    const root = mount(`
      <h2>一、产品简介<span class="sq" style="display:inline-block; width:0.65em; height:0.65em;"></span></h2>
      <span class="bar" style="display:inline-block; width:2px;">&nbsp;</span>
      <span class="label" style="display:inline-block; width:3em;">FIG.1</span>
    `)
    fixWeChatLineHeightForClipboard(root)
    const square = root.querySelector(`.sq`) as HTMLElement
    const bar = root.querySelector(`.bar`) as HTMLElement
    const label = root.querySelector(`.label`) as HTMLElement
    expect(square.style.width).toBe(``)
    expect(square.style.minWidth).toBe(`0.65em`)
    expect(square.style.maxWidth).toBe(`0.65em`)
    expect(bar.style.width).toBe(`2px`)
    expect(label.style.width).toBe(`3em`)
    root.remove()
  })

  it(`自带深色底的白字不被当成看不见的字改色`, () => {
    const root = mount(`
      <section style="background-color:#fbfaf6; color:#101418;">
        <h2><span style="display:block; background-color:#171b1f; color:#ffffff;">1</span>一、产品简介</h2>
      </section>
    `)
    fixWeChatLineHeightForClipboard(root)
    expect((root.querySelector(`h2 span`) as HTMLElement).style.color).toBe(`rgb(255, 255, 255)`)
    root.remove()
  })

  it(`带文字节点没有 line-height:0`, () => {
    const root = mount(`<p style="font-size:16px; line-height:0;">正文</p>`)
    fixWeChatLineHeightForClipboard(root)
    expect(root.querySelector(`p`)!.style.lineHeight).not.toBe(`0`)
    expect(root.querySelector(`p`)!.style.lineHeight).not.toBe(`0px`)
    root.remove()
  })

  it(`pre 换成 section，代码块各层都是 nowrap 并横向滚动，高亮颜色还在，行内 code 仍是 code`, () => {
    const root = mount(`
      <pre style="overflow:auto; color:#c9d1d9;"><code style="display:contents; white-space:pre;"><span style="color:#ff7b72;">const</span>\nvalue</code></pre>
      <pre class="code__pre"><code style="display:contents; white-space:pre;"><section class="code-scroll"><div class="lines" style="white-space:pre;line-height:1.75">p<br>q</div></section></code></pre>
      <p>行内 <code style="color:#0550ae;">alpha</code></p>
    `)
    fixWeChatLineHeightForClipboard(root)
    const block = root.querySelector(`section`)!
    expect(root.querySelector(`pre`)).toBeNull()
    // 公众号把 white-space: pre 改写成 pre-wrap，并把连续 &nbsp; 改成「&nbsp; 空格」交替，
    // 手机上长行在空格处折断。nowrap 会原样保留，交替的空格不相邻也不会被合并，对齐不变。
    expect(block.style.whiteSpace).toBe(`nowrap`)
    expect((block.querySelector(`code`) as HTMLElement).style.whiteSpace).toBe(`nowrap`)
    expect((root.querySelector(`.lines`) as HTMLElement).style.whiteSpace).toBe(`nowrap`)
    expect(root.innerHTML).not.toMatch(/white-space:\s*pre/)
    expect(block.style.wordBreak).toBe(`normal`)
    expect(block.style.overflowWrap).toBe(`normal`)
    expect(block.style.overflowX).toBe(`auto`)
    expect(block.querySelector(`span`)!.style.color).toBe(`rgb(255, 123, 114)`)
    expect(block.textContent).toContain(`\n`)
    expect(root.querySelector(`p code`)).not.toBeNull()
    root.remove()
  })

  it(`代码块按 br 拆成每行一个无样式 section，跨行的高亮 span 每行各留一份`, () => {
    const root = mount(`
      <pre class="code__pre"><section class="code__bar"></section><code style="display:contents;"><section class="code__body" style="padding:12px 14px;">a<br>b<span class="hljs-comment" style="color:#6a737d;">c<br>d</span><br><br>e</section></code></pre>
    `)
    fixWeChatLineHeightForClipboard(root)
    const body = root.querySelector(`.code__body`)!
    const lines = Array.from(body.children) as HTMLElement[]
    expect(body.querySelector(`br`)).toBeNull()
    expect(lines.map(line => line.tagName)).toEqual([`SECTION`, `SECTION`, `SECTION`, `SECTION`, `SECTION`])
    expect(lines.map(line => line.textContent)).toEqual([`a`, `bc`, `d`, ` `, `e`])
    expect(lines.every(line => line.classList.contains(`code__line`))).toBe(true)
    expect(lines[1].querySelector(`.hljs-comment`)!.textContent).toBe(`c`)
    expect((lines[2].querySelector(`.hljs-comment`) as HTMLElement).style.color).toBe(`rgb(106, 115, 125)`)
    expect(lines[0].style.margin).toBe(`0px`)
    expect(lines[0].style.padding).toBe(`0px`)
    root.remove()
  })

  it(`代码行里裸文字和高亮混排时包进 span[leaf]，代码区不再有直接文字`, () => {
    const root = mount(`
      <pre class="code__pre"><code style="display:contents;"><section class="code__body"><span class="hljs-bullet"><br>-</span> 第一条<br><span class="hljs-keyword">const</span> a = 1<br>纯文字行</section></code></pre>
    `)
    fixWeChatLineHeightForClipboard(root)
    const body = root.querySelector(`.code__body`)!
    const ownsText = (element: Element) => Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && /[^\t\n\r ]/.test(node.textContent || ``))
    expect(ownsText(body)).toBe(false)
    const mixed = Array.from(body.querySelectorAll(`.code__line`)).filter(line => line.children.length > 0 && ownsText(line))
    expect(mixed).toHaveLength(0)
    expect(body.querySelectorAll(`span[leaf]`).length).toBeGreaterThan(0)
    expect(body.querySelector(`.code__line:last-child`)!.innerHTML).toBe(`纯文字行`)
    expect(Array.from(body.querySelectorAll(`.code__line`)).map(line => line.textContent)).toEqual([` `, `- 第一条`, `const a = 1`, `纯文字行`])
    root.remove()
  })

  it(`没有外框的代码块和带行号的代码块也按行拆开`, () => {
    const root = mount(`
      <pre class="code__pre"><code style="display:contents;">x<br>y</code></pre>
      <pre class="code__pre"><code style="display:contents;"><section style="display:flex;"><section class="line-numbers"><section>1</section><section>2</section></section><section class="code-scroll"><div style="white-space:pre;line-height:1.75">p<br>q</div></section></section></code></pre>
    `)
    fixWeChatLineHeightForClipboard(root)
    const [plain, numbered] = Array.from(root.querySelectorAll(`code`))
    expect(Array.from(plain.children).map(line => line.textContent)).toEqual([`x`, `y`])
    const inner = numbered.querySelector(`.code-scroll > div`)!
    expect(inner.querySelector(`br`)).toBeNull()
    expect(Array.from(inner.children).map(line => line.textContent)).toEqual([`p`, `q`])
    expect(numbered.querySelectorAll(`.line-numbers > section`)).toHaveLength(2)
    root.remove()
  })

  it(`代码行拆分可重复执行，单行代码不动`, () => {
    const root = mount(`
      <pre class="code__pre"><code style="display:contents;"><section class="code__body">a<span class="hljs-string">"s"</span><br>b</section></code></pre>
      <pre class="code__pre"><code style="display:contents;">single <span class="hljs-keyword">line</span></code></pre>
    `)
    fixWeChatLineHeightForClipboard(root)
    const once = root.innerHTML
    fixWeChatLineHeightForClipboard(root)
    expect(root.innerHTML).toBe(once)
    expect(root.querySelectorAll(`code`)[1].innerHTML).toBe(`single <span class="hljs-keyword">line</span>`)
    root.remove()
  })

  it(`带外框的代码块只让代码区横向滚动，顶栏不动，外框仍裁切圆角`, () => {
    const root = mount(`
      <pre class="code__pre code__frame" style="border:1px solid #ccc; border-radius:10px; overflow:hidden; background-color:#fafafa;"><section class="code__bar" style="padding:9px 14px;">dots</section><code style="display:contents; white-space:pre;"><section class="code__body" style="padding:12px 14px; background-color:#fffefa;">a<br>b</section></code></pre>
      <pre class="code__pre" style="overflow:hidden;"><code style="display:contents; white-space:pre;"><section style="display:flex;"><section class="line-numbers"><section>1</section></section><section class="code-scroll" style="overflow-x:auto;"><div style="white-space:pre;">p</div></section></section></code></pre>
    `)
    fixWeChatLineHeightForClipboard(root)
    const [framed, numbered] = Array.from(root.children) as HTMLElement[]
    const body = framed.querySelector(`.code__body`) as HTMLElement
    expect(body.style.overflowX).toBe(`auto`)
    expect(framed.style.overflowX).not.toBe(`auto`)
    expect(framed.style.overflow).toBe(`hidden`)
    expect(numbered.style.overflowX).not.toBe(`auto`)
    expect((numbered.querySelector(`.code-scroll`) as HTMLElement).style.overflowX).toBe(`auto`)
    root.remove()
  })

  it(`剪贴板渐变改成纯色，已有的 background-color 保留`, () => {
    const root = mount(`
      <section style="background-image: linear-gradient(90deg, rgba(124, 183, 220, 0.07) 1px, transparent 1px); background-size: 24px 24px;"></section>
      <div style="background-color:#082842; background-image: linear-gradient(180deg, #082842, #081018); background-repeat: repeat;"></div>
    `)
    fixWeChatLineHeightForClipboard(root)
    const grid = root.querySelector(`section`)!
    const wash = root.querySelector(`div`)!
    expect(root.innerHTML.toLowerCase()).not.toContain(`gradient`)
    expect(grid.style.backgroundColor).toBe(`rgba(124, 183, 220, 0.07)`)
    expect(grid.style.backgroundSize).toBe(``)
    expect(wash.style.backgroundColor).toBe(`rgb(8, 40, 66)`)
    root.remove()
  })

  it(`外移装饰的颜色改成伪元素计算值`, () => {
    const root = mount(`
      <span style="color:#111; width:3.2em; background-color:#eee;">FIG.2</span>
      <h2 data-mobi-before="rgb(168, 221, 248)|rgba(0, 0, 0, 0)" style="width:3.2em;">二、核心能力</h2>
    `)
    fixWeChatLineHeightForClipboard(root)
    const label = root.querySelector(`span`)!
    expect(label.style.color).toBe(`rgb(168, 221, 248)`)
    expect(label.style.width).toBe(``)
    expect(label.style.whiteSpace).toBe(`nowrap`)
    root.remove()
  })

  it(`预览没有的伪元素不留在剪贴板`, () => {
    const root = mount(`
      <h1 data-mobi-before="none"><span>EDITORIAL / FINAL PROOF</span>墨笔产品介绍</h1>
    `)
    fixWeChatLineHeightForClipboard(root)
    expect(root.textContent).not.toContain(`EDITORIAL / FINAL PROOF`)
    expect(root.querySelector(`h1`)!.textContent).toBe(`墨笔产品介绍`)
    root.remove()
  })

  it(`负左 margin 的标题只收回边距，长标题照常换行`, () => {
    const root = mount(`<h2 style="margin: 26px -0.45em 13px; display:block; line-height:1.2; font-size:19.32px;">05. 真正有意思的地方：Project 正在成为 AI Coding 的基本单位<span style="display:inline-block; width:0.65em; margin-left:0.55em;"></span></h2>`)
    fixWeChatLineHeightForClipboard(root)
    const heading = root.querySelector(`h2`)!
    expect(heading.style.whiteSpace).not.toBe(`nowrap`)
    expect(heading.style.marginLeft === `0` || heading.style.marginLeft === `0px`).toBe(true)
    expect(heading.style.marginRight === `0` || heading.style.marginRight === `0px`).toBe(true)
    expect(heading.style.display).toBe(`block`)
    root.remove()
  })

  it(`外移 fig 装饰去掉固定宽度并不换行`, () => {
    const root = mount(`<span style="display:block; width:3.2em; margin-left:-4.6em;">FIG.2</span><h2>二、核心能力</h2>`)
    fixWeChatLineHeightForClipboard(root)
    const label = root.querySelector(`span`)!
    expect(label.style.width).toBe(``)
    expect(label.style.whiteSpace).toBe(`nowrap`)
    expect(label.textContent).toBe(`FIG.2`)
    root.remove()
  })
})
