import type { DiffPiece } from '@/utils/ai/char-diff'
import { describe, expect, it } from 'vitest'
import { changeRatio, diffChars, INLINE_MARK_MAX_RATIO, MIN_SAME_RUN, planInlineMarks, sidePieces } from '@/utils/ai/char-diff'

/** 原文 = same + del 按顺序拼回；改后 = same + ins 按顺序拼回 */
function expectRoundTrip(original: string, revised: string, pieces: DiffPiece[]) {
  expect(pieces.filter(piece => piece.op !== `ins`).map(piece => piece.text).join(``)).toBe(original)
  expect(pieces.filter(piece => piece.op !== `del`).map(piece => piece.text).join(``)).toBe(revised)
}

describe(`diffChars`, () => {
  it(`两边一样时只有一段相同的文字`, () => {
    expect(diffChars(`今天天气不错`, `今天天气不错`)).toEqual([{ op: `same`, text: `今天天气不错` }])
  })

  it(`两边都为空时没有片段`, () => {
    expect(diffChars(``, ``)).toEqual([])
  })

  it(`原文为空：整段都是新增`, () => {
    expect(diffChars(``, `新来的一段`)).toEqual([{ op: `ins`, text: `新来的一段` }])
  })

  it(`改后为空：整段都是删除`, () => {
    expect(diffChars(`被删的一段`, ``)).toEqual([{ op: `del`, text: `被删的一段` }])
  })

  it(`只改中间几个字：前后相同，中间先删后加`, () => {
    expect(diffChars(`先看成稿，再动手改`, `先看成品，再动手改`)).toEqual([
      { op: `same`, text: `先看成` },
      { op: `del`, text: `稿` },
      { op: `ins`, text: `品` },
      { op: `same`, text: `，再动手改` },
    ])
  })

  it(`纯插入和纯删除各自成一段`, () => {
    expect(diffChars(`我喜欢咖啡`, `我非常喜欢咖啡`)).toEqual([
      { op: `same`, text: `我` },
      { op: `ins`, text: `非常` },
      { op: `same`, text: `喜欢咖啡` },
    ])
    expect(diffChars(`我非常喜欢咖啡`, `我喜欢咖啡`)).toEqual([
      { op: `same`, text: `我` },
      { op: `del`, text: `非常` },
      { op: `same`, text: `喜欢咖啡` },
    ])
  })

  it(`夹在两处改动之间的零星相同字不单独留着，并进两边的改动`, () => {
    // 「的」是两句话碰巧都有的字，单独标成「没改」只会把一处改动切碎
    const original = `他走进了一家很旧的书店`
    const revised = `她踏入一间破旧的小店`
    const pieces = diffChars(original, revised)
    expectRoundTrip(original, revised, pieces)
    const inner = pieces.slice(1, -1)
    expect(inner.some(piece => piece.op === `same` && Array.from(piece.text).length < MIN_SAME_RUN)).toBe(false)
  })

  it(`首尾的短相同段保留，不被当成零星相同字`, () => {
    const pieces = diffChars(`的苹果很甜的`, `的香蕉很酸的`)
    expect(pieces[0]).toEqual({ op: `same`, text: `的` })
    expect(pieces[pieces.length - 1]).toEqual({ op: `same`, text: `的` })
  })

  it(`保留超过下限的相同段`, () => {
    const pieces = diffChars(`打开编辑器就能看见成品`, `一打开编辑器，成品就在眼前`)
    expect(pieces.some(piece => piece.op === `same` && piece.text === `打开编辑器`)).toBe(true)
  })

  it(`任何输入都能拼回两边的原文（含换行、标记、emoji）`, () => {
    const cases: Array<[string, string]> = [
      [`## 先看成稿\n\n正文一段`, `## 先看成品\n\n正文一段，补一句`],
      [`**加粗**的字`, `加粗的字`],
      [`😀笑脸和😅汗`, `😀笑脸和😂笑哭`],
      [`a b c`, `a  c d`],
    ]
    for (const [original, revised] of cases)
      expectRoundTrip(original, revised, diffChars(original, revised))
  })

  it(`按字符（码点）切分，不会把 emoji 切成半个`, () => {
    const pieces = diffChars(`😀`, `😂`)
    expect(pieces).toEqual([{ op: `del`, text: `😀` }, { op: `ins`, text: `😂` }])
  })

  it(`文字很长时放弃逐字比较：只留相同的头尾，中间整段替换`, () => {
    const head = `开头相同。`
    const tail = `结尾相同。`
    const original = `${head}${`甲`.repeat(1500)}${tail}`
    const revised = `${head}${`乙`.repeat(1500)}${tail}`
    const pieces = diffChars(original, revised)
    expect(pieces).toEqual([
      { op: `same`, text: head },
      { op: `del`, text: `甲`.repeat(1500) },
      { op: `ins`, text: `乙`.repeat(1500) },
      { op: `same`, text: tail },
    ])
  })

  it(`相邻的同类片段会合并，不出现连续两个相同类型`, () => {
    const pieces = diffChars(`第一句话。第二句话。`, `完全不同的内容在这里。`)
    for (let i = 1; i < pieces.length; i++)
      expect(pieces[i].op).not.toBe(pieces[i - 1].op)
  })
})

describe(`changeRatio`, () => {
  it(`没有改动是 0，全部不同是 1`, () => {
    expect(changeRatio(diffChars(`一样的文字`, `一样的文字`))).toBe(0)
    expect(changeRatio(diffChars(`甲乙丙丁`, `戊己庚辛`))).toBe(1)
  })

  it(`没有任何文字时是 0`, () => {
    expect(changeRatio([])).toBe(0)
  })

  it(`占比 =（删掉的字 + 新增的字）/（原文字数 + 改后字数）`, () => {
    // 原文 9 字、改后 9 字，各改 1 字：2 / 18
    expect(changeRatio(diffChars(`先看成稿，再动手改`, `先看成品，再动手改`))).toBeCloseTo(2 / 18, 5)
  })

  it(`纯新增一段占比是 1`, () => {
    expect(changeRatio(diffChars(``, `新增的内容`))).toBe(1)
  })
})

describe(`planInlineMarks`, () => {
  it(`阈值是 0.5（暂定，见样例测试）`, () => {
    expect(INLINE_MARK_MAX_RATIO).toBe(0.5)
  })

  it(`改动少：逐字标注`, () => {
    const plan = planInlineMarks(`先看成稿，再动手改`, `先看成品，再动手改`)
    expect(plan.mode).toBe(`chars`)
    expect(plan.pieces.some(piece => piece.op === `ins`)).toBe(true)
  })

  it(`改动超过阈值：整段显示改后文字，不逐字标`, () => {
    const plan = planInlineMarks(`最后，别忘了给文章留一个收尾。`, `结尾常被忽略，不如回到读者最在意的问题上。`)
    expect(plan.mode).toBe(`whole`)
    expect(plan.ratio).toBeGreaterThan(INLINE_MARK_MAX_RATIO)
  })

  it(`可以传入别的阈值`, () => {
    const original = `先看成稿，再动手改`
    const revised = `先看成品，再动手改`
    expect(planInlineMarks(original, revised, 0.05).mode).toBe(`whole`)
    expect(planInlineMarks(original, revised, 0.5).mode).toBe(`chars`)
  })

  it(`原文为空（新增的段）或改后为空（删除的段）不逐字标：本来就是整段`, () => {
    expect(planInlineMarks(``, `新增的一段`).mode).toBe(`whole`)
    expect(planInlineMarks(`被删的一段`, ``).mode).toBe(`whole`)
  })

  it(`占比刚好等于阈值时仍逐字标（超过才放弃）`, () => {
    // 原文 2 字、改后 2 字，改了 1 字各：2 / 4 = 0.5
    expect(planInlineMarks(`甲乙`, `甲丙`).mode).toBe(`chars`)
  })
})

describe(`sidePieces`, () => {
  const pieces = diffChars(`先看成稿，再动手改`, `先看成品，再动手改`)

  it(`原文一侧：保留相同的字和删掉的字（带标记），不含新增的字`, () => {
    expect(sidePieces(pieces, `original`)).toEqual([
      { text: `先看成`, mark: false },
      { text: `稿`, mark: true },
      { text: `，再动手改`, mark: false },
    ])
  })

  it(`改后一侧：保留相同的字和新增的字（带标记），不含删掉的字`, () => {
    expect(sidePieces(pieces, `revised`)).toEqual([
      { text: `先看成`, mark: false },
      { text: `品`, mark: true },
      { text: `，再动手改`, mark: false },
    ])
  })

  it(`两侧各自拼回原文 / 改后文字`, () => {
    const a = `这是一篇示例成稿。打开编辑器就能看见成品：宽屏时编辑与预览并排。`
    const b = `这是一篇示例成稿。一打开编辑器，成品就在眼前：宽屏时左写右看。`
    const diff = diffChars(a, b)
    expect(sidePieces(diff, `original`).map(piece => piece.text).join(``)).toBe(a)
    expect(sidePieces(diff, `revised`).map(piece => piece.text).join(``)).toBe(b)
  })

  it(`没有片段时返回空`, () => {
    expect(sidePieces([], `original`)).toEqual([])
  })
})
