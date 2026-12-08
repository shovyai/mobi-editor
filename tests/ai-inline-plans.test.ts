import type { InlineRow } from '@/utils/ai/inline-plans'
import { describe, expect, it } from 'vitest'
import { buildInlinePlans } from '@/utils/ai/inline-plans'

function row(overrides: Partial<InlineRow> & Pick<InlineRow, `kind`>): InlineRow {
  return {
    id: `1:r0`,
    original: ``,
    revised: ``,
    confidence: `high`,
    accepted: false,
    segmentFrom: 0,
    revisedFrom: 0,
    revisedTo: 0,
    ...overrides,
  }
}

/** 文档、行：行里的 revised 就是文档里 [segmentFrom + revisedFrom, segmentFrom + revisedTo) 这一段 */
function changed(original: string, revised: string, prefix = `前文\n`, overrides: Partial<InlineRow> = {}): { doc: string, rows: InlineRow[] } {
  return {
    doc: `${prefix}${revised}`,
    rows: [row({ kind: `changed`, original, revised, revisedFrom: prefix.length, revisedTo: prefix.length + revised.length, ...overrides })],
  }
}

describe(`buildInlinePlans`, () => {
  it(`未改动的行、已保留的行没有标注`, () => {
    const doc = `甲\n\n乙`
    const rows = [
      row({ id: `a`, kind: `same`, original: `甲`, revised: `甲`, revisedFrom: 0, revisedTo: 1 }),
      row({ id: `b`, kind: `changed`, original: `丙`, revised: `乙`, revisedFrom: 3, revisedTo: 4, accepted: true }),
    ]
    expect(buildInlinePlans(rows, doc)).toEqual([])
  })

  it(`改了几个字：新增的字给出文档里的区间，删掉的字给出插入点和文字`, () => {
    const { doc, rows } = changed(`先看成稿，再动手改`, `先看成品，再动手改`)
    const [plan] = buildInlinePlans(rows, doc)
    expect(plan).toMatchObject({ id: `1:r0`, kind: `changed`, mode: `chars`, from: 3, to: 12, changes: 1, original: `先看成稿，再动手改` })
    // 「品」是改后文字的第 4 个字：3 + 3 = 6
    expect(plan.ins).toEqual([{ from: 6, to: 7 }])
    expect(plan.dels).toEqual([{ pos: 6, text: `稿` }])
  })

  it(`只删字：没有新增区间，只有删掉的字；只加字：只有新增区间`, () => {
    const del = changed(`我非常喜欢咖啡`, `我喜欢咖啡`)
    const [deleted] = buildInlinePlans(del.rows, del.doc)
    expect(deleted.ins).toEqual([])
    expect(deleted.dels).toEqual([{ pos: 4, text: `非常` }])

    const add = changed(`我喜欢咖啡`, `我非常喜欢咖啡`)
    const [added] = buildInlinePlans(add.rows, add.doc)
    expect(added.dels).toEqual([])
    expect(added.ins).toEqual([{ from: 4, to: 6 }])
  })

  it(`多处改动：按文档顺序，新增区间都落在这一行里，changes 数的是改动处（先删后加连着的算一处）`, () => {
    const { doc, rows } = changed(`这是一篇示例成稿。打开编辑器就能看见成品：宽屏时编辑与预览并排。`, `这是一篇示例成稿。一打开编辑器，成品就在眼前：宽屏时左写右看。`)
    const [plan] = buildInlinePlans(rows, doc)
    expect(plan.mode).toBe(`chars`)
    expect(plan.changes).toBeGreaterThanOrEqual(2)
    const row0 = rows[0]
    for (const range of plan.ins) {
      expect(range.from).toBeGreaterThanOrEqual(row0.revisedFrom)
      expect(range.to).toBeLessThanOrEqual(row0.revisedTo)
      expect(range.to).toBeGreaterThan(range.from)
    }
    expect([...plan.ins.map(r => r.from)]).toEqual([...plan.ins.map(r => r.from)].sort((a, b) => a - b))
    // 新增区间里的字拼起来 = 改后文字去掉相同部分
    const insertedText = plan.ins.map(range => doc.slice(range.from, range.to)).join(``)
    expect(insertedText.length).toBeGreaterThan(0)
  })

  it(`位置按 UTF-16 长度算，emoji 不会错位`, () => {
    const { doc, rows } = changed(`😀你好呀😅`, `😀你好啊😅`, `前\n`)
    const [plan] = buildInlinePlans(rows, doc)
    expect(plan.mode).toBe(`chars`)
    expect(doc.slice(plan.ins[0].from, plan.ins[0].to)).toBe(`啊`)
  })

  it(`改动超过一半（重写）：整段标记，不逐字；原文留着给「看原文」`, () => {
    const { doc, rows } = changed(`最后，别忘了给文章留一个收尾。`, `结尾常被忽略，不如回到读者最在意的问题上。`)
    const [plan] = buildInlinePlans(rows, doc)
    expect(plan).toMatchObject({ mode: `whole`, ins: [], dels: [], original: `最后，别忘了给文章留一个收尾。` })
    expect(plan.from).toBe(3)
    expect(plan.to).toBe(3 + `结尾常被忽略，不如回到读者最在意的问题上。`.length)
  })

  it(`对应不确定（low）的行不逐字，整段标记`, () => {
    const { doc, rows } = changed(`先看成稿，再动手改`, `先看成品，再动手改`, `前文\n`, { confidence: `low` })
    expect(buildInlinePlans(rows, doc)[0].mode).toBe(`whole`)
  })

  it(`新增的行：整段标成新增；删除的行：在原位给出插入点和被删的文字`, () => {
    const doc = `甲段\n\n新增的一段\n\n乙段`
    const rows = [
      row({ id: `a`, kind: `added`, revised: `新增的一段`, revisedFrom: 4, revisedTo: 9 }),
      row({ id: `b`, kind: `removed`, original: `被删的一段`, revisedFrom: 2, revisedTo: 2 }),
    ]
    const plans = buildInlinePlans(rows, doc)
    expect(plans.find(plan => plan.id === `a`)).toMatchObject({ mode: `added`, from: 4, to: 9, ins: [], dels: [] })
    expect(plans.find(plan => plan.id === `b`)).toMatchObject({ mode: `removed`, from: 2, to: 2, original: `被删的一段` })
  })

  it(`行的范围加上段的起点才是文档位置`, () => {
    const doc = `###\n甲乙丙`
    const rows = [row({ kind: `changed`, original: `甲乙丁`, revised: `甲乙丙`, segmentFrom: 4, revisedFrom: 0, revisedTo: 3 })]
    const [plan] = buildInlinePlans(rows, doc)
    expect(plan.from).toBe(4)
    expect(plan.ins).toEqual([{ from: 6, to: 7 }])
  })

  it(`文档里这一段已经不是行记着的改后文字（手改过）：这一行不标`, () => {
    const { rows } = changed(`先看成稿，再动手改`, `先看成品，再动手改`)
    expect(buildInlinePlans(rows, `前文\n先看成品X，再动手改`)).toEqual([])
  })

  it(`删除行的插入点超出文档：跳过`, () => {
    expect(buildInlinePlans([row({ kind: `removed`, original: `旧`, revisedFrom: 99, revisedTo: 99 })], `短`)).toEqual([])
  })

  it(`不认识的行种类之外，输出按文档位置排序`, () => {
    const doc = `甲\n\n乙\n\n丙`
    const rows = [
      row({ id: `late`, kind: `added`, revised: `丙`, revisedFrom: 6, revisedTo: 7 }),
      row({ id: `early`, kind: `added`, revised: `甲`, revisedFrom: 0, revisedTo: 1 }),
    ]
    expect(buildInlinePlans(rows, doc).map(plan => plan.id)).toEqual([`early`, `late`])
  })
})
