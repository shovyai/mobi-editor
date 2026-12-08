import { describe, expect, it } from 'vitest'
import {
  collectDirectTextCandidates,
  judgeOverlap,
  pickInlineCandidate,
  shouldScanParagraph,
  splitParagraphs,
} from '../scripts/lib/wechat-line-height-detector.mjs'

function root(html: string) {
  const element = document.createElement(`div`)
  element.innerHTML = html
  return element
}

describe(`splitParagraphs`, () => {
  it(`descends into containers that hold block children and keeps leaf blocks in order`, () => {
    const element = root(`<section><p>一</p><section><h2>二</h2><p>三</p></section></section><p>四</p>`)
    expect(splitParagraphs(element).map(node => node.textContent)).toEqual([`一`, `二`, `三`, `四`])
  })

  it(`keeps blockquote and js_blockquote_wrap containers whole`, () => {
    const element = root(`<blockquote><p>甲</p><p>乙</p></blockquote><section class="js_blockquote_wrap"><p>丙</p></section>`)
    expect(splitParagraphs(element).map(node => node.tagName)).toEqual([`BLOCKQUOTE`, `SECTION`])
  })

  it(`treats a container whose children are only inline as one paragraph`, () => {
    const element = root(`<section><span>甲</span><code>乙</code></section>`)
    expect(splitParagraphs(element).map(node => node.tagName)).toEqual([`SECTION`])
  })

  it(`skips WeChat mark nodes`, () => {
    const element = root(`<mpchecktext>x</mpchecktext><span id="_baidu_bookmark_start_1"></span><p>正文</p>`)
    expect(splitParagraphs(element).map(node => node.tagName)).toEqual([`P`])
  })
})

describe(`shouldScanParagraph`, () => {
  it(`skips empty and br-only paragraphs`, () => {
    const [empty, brOnly] = Array.from(root(`<p style="line-height:0"></p><p style="line-height:0"><br></p>`).children)
    expect(shouldScanParagraph(empty)).toBe(false)
    expect(shouldScanParagraph(brOnly)).toBe(false)
  })

  it(`only scans paragraphs whose outerHTML mentions a watched keyword or a pre tag`, () => {
    const [plain, styled, pre] = Array.from(root(`<p>普通</p><p style="line-height: 1.75">有行高</p><section><pre>x</pre></section>`).children)
    expect(shouldScanParagraph(plain)).toBe(false)
    expect(shouldScanParagraph(styled)).toBe(true)
    expect(shouldScanParagraph(pre)).toBe(true)
  })

  it(`matches keywords in text as well, because the gate is a plain regex over outerHTML`, () => {
    const [node] = Array.from(root(`<p>设置 width 属性</p>`).children)
    expect(shouldScanParagraph(node)).toBe(true)
  })

  it(`ignores keywords that only appear inside comments`, () => {
    const [node] = Array.from(root(`<p><!-- line-height -->普通</p>`).children)
    expect(shouldScanParagraph(node)).toBe(false)
  })
})

describe(`pickInlineCandidate`, () => {
  it(`returns the last element with text in breadth-first order, whatever its tag`, () => {
    const [paragraph] = Array.from(root(`<p style="line-height:1.75">前 <code>a</code> 中 <span>b<em>c</em></span> 后</p>`).children)
    expect(pickInlineCandidate(paragraph)?.tagName).toBe(`EM`)
  })

  it(`falls back to the paragraph itself when no descendant has text`, () => {
    const [paragraph] = Array.from(root(`<p style="line-height:1.75">正文<span>​</span><span>  </span></p>`).children)
    expect(pickInlineCandidate(paragraph)).toBe(paragraph)
  })

  it(`skips svg elements but still visits their children`, () => {
    const [paragraph] = Array.from(root(`<section style="width:10px"><svg><text>图</text></svg></section>`).children)
    expect(pickInlineCandidate(paragraph)?.tagName.toLowerCase()).toBe(`text`)
  })

  it(`returns null when the paragraph has no visible text`, () => {
    const [paragraph] = Array.from(root(`<p style="line-height:0"><span>​</span></p>`).children)
    expect(pickInlineCandidate(paragraph)).toBeNull()
  })
})

describe(`collectDirectTextCandidates`, () => {
  it(`keeps only listed block tags that own a non-empty text node`, () => {
    const element = root([
      `<section>容器直接文本</section>`,
      `<section><span>只有后代文本</span></section>`,
      `<blockquote>引用不在名单里</blockquote>`,
      `<pre>pre 不在名单里</pre>`,
      `<p><code>代码</code></p>`,
      `<li>列表</li>`,
      `<a>链接</a>`,
      `<span>行内</span>`,
    ].join(``))
    expect(collectDirectTextCandidates(element).map(node => node.tagName)).toEqual([`SECTION`, `LI`, `A`])
  })
})

describe(`judgeOverlap`, () => {
  it(`flags line-height 0 regardless of rect count`, () => {
    expect(judgeOverlap({ fontSize: 14, lineHeight: 0, rectCount: 1, height: 0 })).toBe(true)
  })

  it(`needs at least two rects before applying the 0.95 rule`, () => {
    expect(judgeOverlap({ fontSize: 17, lineHeight: 10, rectCount: 1, height: 10 })).toBe(false)
    expect(judgeOverlap({ fontSize: 17, lineHeight: 10, rectCount: 2, height: 32 })).toBe(true)
    expect(judgeOverlap({ fontSize: 17, lineHeight: 30, rectCount: 3, height: 60 })).toBe(false)
  })
})
