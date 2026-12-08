import { describe, expect, it } from 'vitest'
import { chunkMasked, maskArticle, placeholderLineIndex, placeholderOf, unmaskArticle, WHOLE_CHUNK_CHARS } from '@/utils/ai/whole-mask'

const ARTICLE = [
  `# 咖啡店的一天`,
  ``,
  `清晨六点，店里还没有客人。`,
  ``,
  `## 准备`,
  ``,
  `\`\`\`js`,
  `const open = true`,
  ``,
  ``,
  `console.log(open)`,
  `\`\`\``,
  ``,
  `磨豆、烧水、擦桌子。`,
  ``,
  `![门口的招牌](https://example.com/sign.png)`,
  ``,
  `更多介绍见[官网](https://example.com)。`,
  ``,
  `| 品类 | 价格 |`,
  `| --- | --- |`,
  `| 美式 | 12 |`,
  ``,
  `- 第一条`,
  `- 第二条`,
  ``,
  `> 一句引用`,
].join(`\n`)

describe(`maskArticle`, () => {
  it(`没有受保护内容：原样返回，blocks 为空`, () => {
    const text = `# 标题\n\n第一段。\n\n## 小节\n\n- 条目一\n- 条目二\n\n> 引用`
    expect(maskArticle(text)).toEqual({ masked: text, blocks: [], hasTitle: true, prefix: `KEEP` })
  })

  it(`代码块、图片、含链接段落、表格各自换成占位符，blocks 按顺序存原文`, () => {
    const { masked, blocks } = maskArticle(ARTICLE)
    expect(blocks).toEqual([
      `\`\`\`js\nconst open = true\n\n\nconsole.log(open)\n\`\`\``,
      `![门口的招牌](https://example.com/sign.png)`,
      `更多介绍见[官网](https://example.com)。`,
      `| 品类 | 价格 |\n| --- | --- |\n| 美式 | 12 |`,
    ])
    expect(masked).toContain(`[[KEEP-1]]`)
    expect(masked).toContain(`[[KEEP-4]]`)
    expect(masked).not.toContain(`[[KEEP-5]]`)
    expect(masked).not.toContain(`example.com`)
    expect(masked).not.toContain(`console.log`)
    expect(masked).not.toContain(`| 美式 |`)
  })

  it(`普通文字原样保留，包括单元之间的空行`, () => {
    const { masked } = maskArticle(ARTICLE)
    expect(masked.startsWith(`# 咖啡店的一天\n\n清晨六点，店里还没有客人。\n\n## 准备\n\n[[KEEP-1]]\n\n磨豆、烧水、擦桌子。\n\n[[KEEP-2]]\n\n[[KEEP-3]]\n\n[[KEEP-4]]\n\n- 第一条\n- 第二条\n\n> 一句引用`)).toBe(true)
  })

  it(`一级标题不遮罩，交给 AI`, () => {
    const { masked, blocks } = maskArticle(`# 咖啡店的一天\n\n正文。`)
    expect(blocks).toEqual([])
    expect(masked.startsWith(`# 咖啡店的一天`)).toBe(true)
  })

  it(`占位符单独成行，前后各有空行`, () => {
    const { masked } = maskArticle(`## 小节\n![图](a.png)\n\n正文`)
    expect(masked).toBe(`## 小节\n\n[[KEEP-1]]\n\n正文`)
  })

  it(`相邻的受保护单元各自独立占位符`, () => {
    const { masked, blocks } = maskArticle(`![一](a.png)\n\n![二](b.png)\n\n正文`)
    expect(blocks).toEqual([`![一](a.png)`, `![二](b.png)`])
    expect(masked).toBe(`[[KEEP-1]]\n\n[[KEEP-2]]\n\n正文`)
  })

  it(`选区开头的空白行和结尾的空白被去掉`, () => {
    const { masked } = maskArticle(`\n\n第一段。\n\n![图](a.png)\n\n\n`)
    expect(masked).toBe(`第一段。\n\n[[KEEP-1]]`)
  })

  it(`选区两端只去掉开头的空白行和结尾空白，首个非空行的缩进保留`, () => {
    const { masked, blocks } = maskArticle(`\n\n    缩进的代码\n\n正文\n  `)
    expect(blocks).toEqual([`    缩进的代码`])
    expect(masked).toBe(`[[KEEP-1]]\n\n正文`)
    expect(maskArticle(`  缩进的段落\n\n正文`).masked).toBe(`  缩进的段落\n\n正文`)
  })

  it(`空文本`, () => {
    expect(maskArticle(``)).toEqual({ masked: ``, blocks: [], hasTitle: false, prefix: `KEEP` })
    expect(maskArticle(`  \n\n `)).toEqual({ masked: ``, blocks: [], hasTitle: false, prefix: `KEEP` })
  })
})

describe(`maskArticle：hasTitle`, () => {
  it(`范围内有没有一级标题行：没有、有、只有二级标题、#标签不算`, () => {
    expect(maskArticle(`正文。\n\n## 小节`).hasTitle).toBe(false)
    expect(maskArticle(`#标签 不是标题\n\n正文`).hasTitle).toBe(false)
    expect(maskArticle(`# 标题\n\n正文`).hasTitle).toBe(true)
    expect(maskArticle(`正文。\n\n# 中间的一级标题\n\n正文`).hasTitle).toBe(true)
    expect(maskArticle(`   # 缩进三格也是标题\n\n正文`).hasTitle).toBe(true)
  })

  it(`带 ++、$、链接的一级标题被遮罩，hasTitle 仍为真`, () => {
    for (const heading of [`# C++ 入门`, `# 花 $5 学会`, `# 看[官网](https://example.com)`, `# 带 <b>HTML</b>`]) {
      const { masked, blocks, hasTitle } = maskArticle(`${heading}\n\n正文。`)
      expect(blocks, heading).toEqual([heading])
      expect(masked, heading).toBe(`[[KEEP-1]]\n\n正文。`)
      expect(hasTitle, heading).toBe(true)
    }
  })

  it(`围栏代码块里的 # 注释行不算一级标题`, () => {
    expect(maskArticle(`\`\`\`py\n# 注释\nx = 1\n\`\`\`\n\n正文`).hasTitle).toBe(false)
  })
})

describe(`maskArticle：占位符前缀`, () => {
  it(`原文没有 [[KEEP 字样：前缀是 KEEP`, () => {
    expect(maskArticle(`![图](a.png)`).prefix).toBe(`KEEP`)
  })

  it(`原文含字面量 [[KEEP-1]]：换成不冲突的前缀，往返逐字相同，字面量原样留着`, () => {
    const text = `开头 [[KEEP-1]] 字面量。\n\n![图](a.png)\n\n[[KEEP-1]]`
    const { masked, blocks, prefix } = maskArticle(text)
    expect(prefix).toBe(`KEEP-x7`)
    expect(masked).toBe(`开头 [[KEEP-1]] 字面量。\n\n[[KEEP-x7-1]]\n\n[[KEEP-1]]`)
    expect(blocks).toEqual([`![图](a.png)`])
    expect(unmaskArticle(masked, blocks, prefix)).toBe(text)
    // 用错前缀还原：新前缀的占位符不会被认出来
    expect(unmaskArticle(`[[KEEP-x7-1]]`, blocks)).toBe(`[[KEEP-x7-1]]`)
  })

  it(`原文连 [[KEEP-x7 也有：继续往后换`, () => {
    const text = `[[KEEP-x7-1]] 和 [[keep 小写\n\n![图](a.png)`
    const { prefix, masked, blocks } = maskArticle(text)
    expect(prefix).toBe(`KEEP-x8`)
    expect(unmaskArticle(masked, blocks, prefix)).toBe(text)
  })

  it(`placeholderOf、placeholderLineIndex 按前缀工作`, () => {
    expect(placeholderOf(3)).toBe(`[[KEEP-3]]`)
    expect(placeholderOf(3, `KEEP-x7`)).toBe(`[[KEEP-x7-3]]`)
    expect(placeholderLineIndex(`[[KEEP-x7-3]]`, `KEEP-x7`)).toBe(3)
    expect(placeholderLineIndex(`[[KEEP-x7-3]]`)).toBe(null)
    expect(placeholderLineIndex(`[[KEEP-3]]`, `KEEP-x7`)).toBe(null)
  })
})

describe(`换行`, () => {
  it(`cRLF 先统一成 LF，往返结果就是换成 LF 的原文`, () => {
    const text = ARTICLE.replaceAll(`\n`, `\r\n`)
    const { masked, blocks } = maskArticle(text)
    expect(masked).not.toContain(`\r`)
    expect(unmaskArticle(masked, blocks)).toBe(ARTICLE)
  })
})

describe(`unmaskArticle`, () => {
  it(`两端：只去掉开头的空白行和结尾空白，首行缩进保留`, () => {
    expect(unmaskArticle(`\n\n  缩进行\n\n正文\n \n`, [])).toBe(`  缩进行\n\n正文`)
  })

  it(`遮罩后还原，与原文逐字相同`, () => {
    const { masked, blocks } = maskArticle(ARTICLE)
    expect(unmaskArticle(masked, blocks)).toBe(ARTICLE)
  })

  it(`没有标题的短文章、纯文字文章也逐字相同`, () => {
    const short = `今天去了一趟市场。\n\n买了三斤橘子。`
    const { masked, blocks } = maskArticle(short)
    expect(unmaskArticle(masked, blocks)).toBe(short)
  })

  it(`顺序被调整后，占位符对应的原文跟着走`, () => {
    const blocks = [`![一](a.png)`, `\`\`\`\ncode\n\`\`\``]
    expect(unmaskArticle(`# 标题\n\n[[KEEP-2]]\n\n正文\n\n[[KEEP-1]]`, blocks)).toBe(`# 标题\n\n\`\`\`\ncode\n\`\`\`\n\n正文\n\n![一](a.png)`)
  })

  it(`占位符前后没有空行时补上`, () => {
    expect(unmaskArticle(`上文\n[[KEEP-1]]\n下文`, [`![图](a.png)`])).toBe(`上文\n\n![图](a.png)\n\n下文`)
  })

  it(`三个以上连续换行压成两个，但受保护内容里面的空行不动`, () => {
    const code = `\`\`\`\na\n\n\n\nb\n\`\`\``
    expect(unmaskArticle(`甲\n\n\n\n乙\n\n[[KEEP-1]]\n\n\n\n丙`, [code])).toBe(`甲\n\n乙\n\n${code}\n\n丙`)
  })

  it(`占位符行两侧的空格和回车不影响识别`, () => {
    expect(unmaskArticle(`甲\n\n  [[KEEP-1]] \r\n\n乙`, [`![图](a.png)`])).toBe(`甲\n\n![图](a.png)\n\n乙`)
  })

  it(`行内出现的占位符、编号超出范围的占位符不替换`, () => {
    expect(unmaskArticle(`见 [[KEEP-1]] 这里`, [`X`])).toBe(`见 [[KEEP-1]] 这里`)
    expect(unmaskArticle(`甲\n\n[[KEEP-9]]\n\n乙`, [`X`])).toBe(`甲\n\n[[KEEP-9]]\n\n乙`)
  })

  it(`两端的空白被去掉`, () => {
    expect(unmaskArticle(`\n\n# 标题\n\n[[KEEP-1]]\n\n`, [`![图](a.png)`])).toBe(`# 标题\n\n![图](a.png)`)
  })
})

describe(`chunkMasked`, () => {
  it(`wHOLE_CHUNK_CHARS 是 3500`, () => {
    expect(WHOLE_CHUNK_CHARS).toBe(3500)
  })

  it(`不超过上限：整篇一块`, () => {
    expect(chunkMasked(`甲\n\n乙\n\n丙`, 100)).toEqual([`甲\n\n乙\n\n丙`])
  })

  it(`空文本没有块`, () => {
    expect(chunkMasked(``, 100)).toEqual([])
    expect(chunkMasked(`\n\n  \n`, 100)).toEqual([])
  })

  it(`贪心合并，不拆段落，块之间用空行连接后与原文一致`, () => {
    const paragraphs = [`一`.repeat(40), `二`.repeat(40), `三`.repeat(40), `四`.repeat(10)]
    const masked = paragraphs.join(`\n\n`)
    const chunks = chunkMasked(masked, 90)
    expect(chunks).toEqual([`${paragraphs[0]}\n\n${paragraphs[1]}`, `${paragraphs[2]}\n\n${paragraphs[3]}`])
    expect(chunks.join(`\n\n`)).toBe(masked)
    expect(chunks.every(chunk => chunk.length <= 90)).toBe(true)
  })

  it(`刚好等于上限可以放进同一块，多一个字就换块`, () => {
    const a = `甲`.repeat(10)
    const b = `乙`.repeat(10)
    expect(chunkMasked(`${a}\n\n${b}`, 22)).toEqual([`${a}\n\n${b}`])
    expect(chunkMasked(`${a}\n\n${b}`, 21)).toEqual([a, b])
  })

  it(`超长的单个段落独占一块，不被拆开`, () => {
    const long = `长`.repeat(200)
    const chunks = chunkMasked(`短一\n\n${long}\n\n短二`, 50)
    expect(chunks).toEqual([`短一`, long, `短二`])
  })

  it(`占位符行就是一个段落，跟着前后文一起分块`, () => {
    const { masked } = maskArticle(ARTICLE)
    const chunks = chunkMasked(masked, 60)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.join(`\n\n`)).toBe(masked)
    for (const chunk of chunks)
      expect(chunk.split(`\n\n`).every(part => !/\[\[KEEP-\d+\]\]/u.test(part) || /^\[\[KEEP-\d+\]\]$/u.test(part))).toBe(true)
  })

  it(`很长的单段文章：只有一块，原文不丢`, () => {
    const text = `这是一个没有换行的很长的段落。`.repeat(500)
    const { masked, blocks } = maskArticle(text)
    const chunks = chunkMasked(masked, WHOLE_CHUNK_CHARS)
    expect(chunks).toEqual([text])
    expect(unmaskArticle(chunks.join(`\n\n`), blocks)).toBe(text)
  })

  it(`遮罩、分块、还原的整条路逐字相同`, () => {
    const body = Array.from({ length: 40 }, (_, index) => `第 ${index + 1} 段：${`内容`.repeat(60)}`).join(`\n\n`)
    const text = `${ARTICLE}\n\n${body}`
    const { masked, blocks } = maskArticle(text)
    const chunks = chunkMasked(masked, WHOLE_CHUNK_CHARS)
    expect(chunks.length).toBeGreaterThan(1)
    expect(unmaskArticle(chunks.join(`\n\n`), blocks)).toBe(text)
  })
})

function random(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FRAGMENTS = [
  `# 标题`,
  `# C++ 与 $ 的故事`,
  `# 看[官网](https://example.com)`,
  `## 小节`,
  `普通段落，没有任何标记。`,
  `第一行\n第二行，同一段。`,
  `- 条目一\n- 条目二`,
  `> 一句引用`,
  `\`\`\`js\nconst a = 1\n\n\n# 不是标题\nconst b = 2\n\`\`\``,
  `![图](a.png)`,
  `见[官网](https://example.com)。`,
  `| a | b |\n| --- | --- |\n| 1 | 2 |`,
  `:::tip\n提示内容\n:::`,
  `价格 $5，范围 5~10。`,
  `[[KEEP-1]]`,
  `见 [[KEEP-2]] 这里`,
  `    缩进的代码`,
  `---`,
]

describe(`随机往返（固定种子）`, () => {
  it(`几百篇随机文章：遮罩、分块、还原后逐字相同（CRLF 换成 LF）`, () => {
    const next = random(20261012)
    const pick = <T>(items: T[]) => items[Math.floor(next() * items.length)]
    for (let round = 0; round < 400; round++) {
      const parts = Array.from({ length: 1 + Math.floor(next() * 8) }, () => pick(FRAGMENTS))
      if (next() < 0.1)
        parts.push(`\`\`\`js\n没有闭合的围栏\n\n还有一段`)
      if (next() < 0.2)
        parts[0] = `  ${parts[0]}`
      let text = parts.join(`\n\n`)
      if (next() < 0.25)
        text = text.replaceAll(`\n`, `\r\n`)
      const { masked, blocks, prefix } = maskArticle(text)
      const chunks = chunkMasked(masked, 30 + Math.floor(next() * 300))
      expect(unmaskArticle(chunks.join(`\n\n`), blocks, prefix), JSON.stringify(text)).toBe(text.replaceAll(`\r\n`, `\n`))
    }
  })
})
