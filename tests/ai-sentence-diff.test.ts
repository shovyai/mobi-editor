import { describe, expect, it } from 'vitest'
import { diffSentences, splitSentences } from '@/utils/ai/sentence-diff'

const texts = (text: string) => splitSentences(text).map(item => item.text)

describe(`splitSentences`, () => {
  it(`按中文句末标点和换行断句，位置能切回原文`, () => {
    const text = `第一句。第二句！第三句？\n- 列表行；后半句`
    expect(texts(text)).toEqual([`第一句。`, `第二句！`, `第三句？`, `- 列表行；`, `后半句`])
    for (const item of splitSentences(text))
      expect(text.slice(item.from, item.to)).toBe(item.text)
  })

  it(`句末标点后面的引号、括号和加粗标记跟着前一句`, () => {
    expect(texts(`他说：“好。”然后走了。`)).toEqual([`他说：“好。”`, `然后走了。`])
    expect(texts(`**重点。**接着说。`)).toEqual([`**重点。**`, `接着说。`])
  })

  it(`英文句点后面跟空白才算句末，小数点不算`, () => {
    expect(texts(`Hi. Yes!`)).toEqual([`Hi.`, `Yes!`])
    expect(texts(`3.14 很大。`)).toEqual([`3.14 很大。`])
  })
})

describe(`diffSentences`, () => {
  it(`完全相同：没有改动`, () => {
    expect(diffSentences(`甲。乙。`, `甲。乙。`)).toEqual([])
  })

  it(`改了中间一句：只有这一句`, () => {
    expect(diffSentences(`甲。乙。丙。`, `甲。乙改。丙。`)).toEqual([
      { originalText: `乙。`, revisedText: `乙改。`, revisedFrom: 2, revisedTo: 5 },
    ])
  })

  it(`连着改的几句合成一处`, () => {
    expect(diffSentences(`甲。乙。丙。`, `甲改。乙改。丙。`)).toEqual([
      { originalText: `甲。乙。`, revisedText: `甲改。乙改。`, revisedFrom: 0, revisedTo: 6 },
    ])
  })

  it(`两句合成一句`, () => {
    expect(diffSentences(`甲。乙。`, `甲乙合一。`)).toEqual([
      { originalText: `甲。乙。`, revisedText: `甲乙合一。`, revisedFrom: 0, revisedTo: 5 },
    ])
  })

  it(`删掉一句：并到前一句里，原句不为空，还原时能找回`, () => {
    expect(diffSentences(`甲。乙。丙。`, `甲。丙。`)).toEqual([
      { originalText: `甲。乙。`, revisedText: `甲。`, revisedFrom: 0, revisedTo: 2 },
    ])
  })

  it(`删掉开头一句：前面没有句子，就并到后一句`, () => {
    expect(diffSentences(`甲。乙。`, `乙。`)).toEqual([
      { originalText: `甲。乙。`, revisedText: `乙。`, revisedFrom: 0, revisedTo: 2 },
    ])
  })

  it(`新加一句：也并到前一句，原句不为空`, () => {
    expect(diffSentences(`甲。丙。`, `甲。乙。丙。`)).toEqual([
      { originalText: `甲。`, revisedText: `甲。乙。`, revisedFrom: 0, revisedTo: 4 },
    ])
  })

  it(`标题整行是一句；列表按行`, () => {
    expect(diffSentences(`## 小节`, `## 新小节`)).toEqual([
      { originalText: `## 小节`, revisedText: `## 新小节`, revisedFrom: 0, revisedTo: 6 },
    ])
    expect(diffSentences(`- 甲\n- 乙`, `- 甲\n- 乙好`)).toEqual([
      { originalText: `- 乙`, revisedText: `- 乙好`, revisedFrom: 4, revisedTo: 8 },
    ])
  })

  it(`处的位置切回新文本正好是 revisedText`, () => {
    const revised = `开头不变。中间改了！结尾也改了。`
    for (const hunk of diffSentences(`开头不变。中间。结尾。`, revised))
      expect(revised.slice(hunk.revisedFrom, hunk.revisedTo)).toBe(hunk.revisedText)
  })

  it(`还原不变量：用 originalText 换回各处，去掉空白后等于原文`, () => {
    const stripSpace = (text: string) => text.replace(/\s/gu, ``)
    const restore = (revised: string, hunks: ReturnType<typeof diffSentences>) => {
      let result = revised
      for (const hunk of [...hunks].sort((x, y) => y.revisedFrom - x.revisedFrom))
        result = result.slice(0, hunk.revisedFrom) + hunk.originalText + result.slice(hunk.revisedTo)
      return result
    }
    const cases: Array<[string, string]> = [
      [`甲。乙。丙。丁。戊。`, `甲。丙。戊。`],
      [`甲。乙。丙。`, `甲改。乙。丙改。`],
      [`重复。重复。尾。`, `重复。尾改。`],
      [`## 标题\n\n第一句。第二句。`, `## 新标题\n\n第二句。`],
      [`He said hi. Then left.`, `He greeted. Then left.`],
      [`丁？\n戊！`, `戊！`],
    ]
    for (const [original, revised] of cases) {
      const hunks = diffSentences(original, revised)
      expect(stripSpace(restore(revised, hunks))).toBe(stripSpace(original))
      for (const [index, hunk] of hunks.entries()) {
        expect(revised.slice(hunk.revisedFrom, hunk.revisedTo)).toBe(hunk.revisedText)
        if (index + 1 < hunks.length)
          expect(hunk.revisedTo).toBeLessThanOrEqual(hunks[index + 1].revisedFrom)
      }
    }
  })

  it(`原文为空：整段新文本是一处，原句为空`, () => {
    expect(diffSentences(``, `甲。`)).toEqual([
      { originalText: ``, revisedText: `甲。`, revisedFrom: 0, revisedTo: 2 },
    ])
  })

  it(`新文本为空或全空白：返回空数组（已知前置条件，由调用方保证不会传入）`, () => {
    expect(diffSentences(`甲。`, ``)).toEqual([])
    expect(diffSentences(`甲。`, ` \n`)).toEqual([])
  })

  it(`两处独立的改动，中间夹着未改的句子：得到两处`, () => {
    const hunks = diffSentences(`甲。乙。丙。`, `甲改。乙。丙改。`)
    expect(hunks).toHaveLength(2)
    expect(hunks.map(hunk => hunk.originalText)).toEqual([`甲。`, `丙。`])
  })
})
