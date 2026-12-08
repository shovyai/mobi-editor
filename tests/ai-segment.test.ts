import { describe, expect, it } from 'vitest'
import { hasRiskyMarkup, segmentContent, stripInline } from '@/utils/ai/segment'
import { buildBlockMarkup, getBlockCategory, getBlockPreset } from '@/utils/blocks/registry'

function kinds(content: string) {
  return segmentContent(content).map(unit => unit.kind)
}

describe(`stripInline`, () => {
  it(`去掉加粗、斜体、删除线、行内代码标记`, () => {
    expect(stripInline(`这是**重点**内容`)).toBe(`这是重点内容`)
    expect(stripInline(`这是__重点__内容`)).toBe(`这是重点内容`)
    expect(stripInline(`这是*斜体*内容`)).toBe(`这是斜体内容`)
    expect(stripInline(`这是~~删掉~~内容`)).toBe(`这是删掉内容`)
    expect(stripInline(`用 \`npm i\` 安装`)).toBe(`用 npm i 安装`)
  })
  it(`单词里的星号和下划线不动`, () => {
    expect(stripInline(`a*b*c 和 snake_case_name`)).toBe(`a*b*c 和 snake_case_name`)
  })
})

describe(`segmentContent`, () => {
  const content = `# 文章标题\n\n第一段。\n\n## 小节\n\n- 甲\n- 乙\n\n> 一句引文\n\n结尾。`

  it(`标题、段落、列表、引用各归各类，一级标题受保护`, () => {
    expect(kinds(content)).toEqual([`protected`, `paragraph`, `heading`, `list`, `quote`, `paragraph`])
  })

  it(`from/to 和原文切片一致，序号从 0 连续`, () => {
    const units = segmentContent(content)
    units.forEach((unit, index) => {
      expect(unit.index).toBe(index)
      expect(content.slice(unit.from, unit.to)).toBe(unit.raw)
    })
  })

  it(`纯文本：标题去掉 #，列表按条，引用去掉 >，行内标记拉平`, () => {
    const units = segmentContent(`## **小节**标题\n\n- 甲\n- 乙\n\n> 引文\n> 第二行\n\n带**加粗**的段落`)
    expect(units[0]).toMatchObject({ kind: `heading`, text: `小节标题` })
    expect(units[1]).toMatchObject({ kind: `list`, items: [`甲`, `乙`], text: `甲\n乙` })
    expect(units[2]).toMatchObject({ kind: `quote`, text: `引文\n第二行` })
    expect(units[3]).toMatchObject({ kind: `paragraph`, text: `带加粗的段落` })
  })

  it(`标题和段落之间没有空行也会分开`, () => {
    expect(kinds(`## 小节\n正文紧跟着标题`)).toEqual([`heading`, `paragraph`])
  })

  it(`代码块、表格、分隔线、图片、链接、行内 HTML 都受保护`, () => {
    expect(kinds('```js\nconst a = 1\n\nconst b = 2\n```')).toEqual([`protected`])
    expect(kinds(`| a | b |\n| - | - |\n| 1 | 2 |`)).toEqual([`protected`])
    expect(kinds(`---`)).toEqual([`protected`])
    expect(kinds(`![图](https://x.com/a.png)`)).toEqual([`protected`])
    expect(kinds(`看[这个链接](https://x.com)吧`)).toEqual([`protected`])
    expect(kinds(`带 <span>行内</span> HTML`)).toEqual([`protected`])
  })

  it(`代码块里的空行不会把它切开`, () => {
    const units = segmentContent('前文\n\n```\na\n\nb\n```\n\n后文')
    expect(units.map(unit => unit.kind)).toEqual([`paragraph`, `protected`, `paragraph`])
  })

  it(`嵌套列表、混合内容受保护`, () => {
    expect(kinds(`- 甲\n  - 乙`)).toEqual([`protected`])
    expect(kinds(`- 甲\n文字接着列表`)).toEqual([`protected`])
  })

  it(`已有的板块整体受保护，旁边的段落照常切分`, () => {
    const preset = getBlockPreset(`quote-paper-card`)!
    const category = getBlockCategory(preset.category)!
    const block = buildBlockMarkup(preset, category.createDefaultState(preset))
    const units = segmentContent(`前面一段\n\n${block}\n\n后面一段`)
    expect(units.map(unit => unit.kind)).toEqual([`paragraph`, `protected`, `paragraph`])
    expect(units[1].raw).toBe(block)
  })

  it(`空正文没有单元`, () => {
    expect(segmentContent(``)).toEqual([])
    expect(segmentContent(`\n\n\n`)).toEqual([])
  })

  it(`标题末尾的闭合 # 去掉，C# 这种不动`, () => {
    expect(segmentContent(`## 小节 ##`)[0]).toMatchObject({ kind: `heading`, text: `小节` })
    expect(segmentContent(`## C#`)[0]).toMatchObject({ kind: `heading`, text: `C#` })
    expect(segmentContent(`### 带 #号 的标题`)[0]).toMatchObject({ kind: `heading`, text: `带 #号 的标题` })
  })
})

describe(`墨笔扩展语法与特殊写法受保护`, () => {
  const protectedCases = [
    `这是==重点==文字`,
    `这是++下划线++文字`,
    `这是~波浪~文字`,
    `行内公式 $E=mc^2$ 结束`,
    `脚注[^1]引用`,
    `[漢字]{han}`,
    `[漢字]^(han)`,
    `[TOC]`,
    `::: tip\n内容\n:::`,
    `a | b\n--- | ---\n1 | 2`,
    `\t缩进的代码`,
    `5 \\* 3 等于 15`,
    `> [!NOTE]\n> 提示内容`,
    `<![图一](https://x.com/1.png),![图二](https://x.com/2.png)>`,
  ]
  for (const body of protectedCases) {
    it(`受保护：${JSON.stringify(body)}`, () => {
      expect(kinds(`## 小节\n\n${body}`)).toEqual([`heading`, `protected`])
    })
  }

  it(`加粗、删除线、斜体仍是普通段落`, () => {
    expect(kinds(`这是**加粗**文字`)).toEqual([`paragraph`])
    expect(kinds(`这是~~删除线~~文字`)).toEqual([`paragraph`])
    expect(kinds(`这是*斜体*文字`)).toEqual([`paragraph`])
  })

  it(`hasRiskyMarkup`, () => {
    expect(hasRiskyMarkup(`纯文字`)).toBe(false)
    expect(hasRiskyMarkup(`a==b`)).toBe(true)
  })
})

describe(`换行符是 CRLF 时`, () => {
  it(`标题和段落正常切分，单元不以回车结尾`, () => {
    const content = `## 小节\r\n正文第一行\r\n正文第二行`
    const units = segmentContent(content)
    expect(units.map(unit => unit.kind)).toEqual([`heading`, `paragraph`])
    expect(units[0].text).toBe(`小节`)
    for (const unit of units) {
      expect(content.slice(unit.from, unit.to)).toBe(unit.raw)
      expect(unit.raw.endsWith(`\r`)).toBe(false)
      expect(unit.text).not.toContain(`\r`)
    }
  })

  it(`引用和列表`, () => {
    const quote = segmentContent(`> 引文\r\n> 第二行`)
    expect(quote.map(unit => unit.kind)).toEqual([`quote`])
    const list = segmentContent(`- 甲\r\n- 乙`)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: `list`, items: [`甲`, `乙`] })
  })
})
