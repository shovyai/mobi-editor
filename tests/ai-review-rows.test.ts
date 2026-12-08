import { describe, expect, it } from 'vitest'
import { countRows, describeReviewChange, formatReviewStats, reviewPosition, stepRow } from '@/utils/ai/review-rows'

type Kind = `same` | `changed` | `added` | `removed`
const rows = (...kinds: Kind[]) => kinds.map((kind, index) => ({ id: `0:r${index}`, kind }))

describe(`countRows`, () => {
  it(`按种类数行，total 是有改动的行（不含未改动）`, () => {
    expect(countRows(rows(`same`, `changed`, `changed`, `added`, `removed`, `same`))).toEqual({ changed: 2, added: 1, removed: 1, same: 2, total: 4 })
  })

  it(`没有行时全是 0`, () => {
    expect(countRows([])).toEqual({ changed: 0, added: 0, removed: 0, same: 0, total: 0 })
  })

  it(`保留过的行仍按原种类数（保留只是不再催你处理，改动还在）`, () => {
    const list = [{ id: `a`, kind: `changed` as const, accepted: true }, { id: `b`, kind: `changed` as const }]
    expect(countRows(list).changed).toBe(2)
  })
})

describe(`formatReviewStats`, () => {
  it(`头部：AI 改了 N 处，分类里把 0 的省掉`, () => {
    expect(formatReviewStats({ changed: 5, added: 1, removed: 1, same: 3, total: 7 })).toEqual({ headline: `AI 改了 7 处`, detail: `改写 5 · 新增 1 · 删除 1` })
    expect(formatReviewStats({ changed: 3, added: 0, removed: 0, same: 9, total: 3 })).toEqual({ headline: `AI 改了 3 处`, detail: `改写 3` })
  })

  it(`没有改动时不写「改了 0 处」`, () => {
    expect(formatReviewStats({ changed: 0, added: 0, removed: 0, same: 4, total: 0 })).toEqual({ headline: `AI 没有改动`, detail: `` })
  })
})

describe(`stepRow / reviewPosition`, () => {
  const list = rows(`same`, `changed`, `same`, `added`, `removed`, `same`)
  const [, c1, , a1, r1] = list

  it(`只在有改动的行之间走，跳过未改动的`, () => {
    expect(stepRow(list, c1.id, 1)).toBe(a1.id)
    expect(stepRow(list, a1.id, 1)).toBe(r1.id)
    expect(stepRow(list, r1.id, -1)).toBe(a1.id)
  })

  it(`走到头会绕回另一头`, () => {
    expect(stepRow(list, r1.id, 1)).toBe(c1.id)
    expect(stepRow(list, c1.id, -1)).toBe(r1.id)
  })

  it(`还没选中任何一行：下一处是第一处，上一处是最后一处`, () => {
    expect(stepRow(list, null, 1)).toBe(c1.id)
    expect(stepRow(list, null, -1)).toBe(r1.id)
  })

  it(`当前选中的是未改动的行：从它的位置往前后找最近的改动行`, () => {
    // list[2] 是未改动，前面最近的改动是 c1，后面是 a1
    expect(stepRow(list, list[2].id, 1)).toBe(a1.id)
    expect(stepRow(list, list[2].id, -1)).toBe(c1.id)
  })

  it(`选中的行已经不在列表里（被还原后消失）：当作没选中`, () => {
    expect(stepRow(list, `gone`, 1)).toBe(c1.id)
  })

  it(`没有任何改动行时返回 null`, () => {
    expect(stepRow(rows(`same`, `same`), null, 1)).toBeNull()
    expect(stepRow([], null, 1)).toBeNull()
  })

  it(`只有一处改动时，上一处下一处都回到它`, () => {
    const one = rows(`same`, `changed`)
    expect(stepRow(one, one[1].id, 1)).toBe(one[1].id)
    expect(stepRow(one, one[1].id, -1)).toBe(one[1].id)
  })

  it(`位置：第几处 / 共几处（从 1 数起），没选中时是 0`, () => {
    expect(reviewPosition(list, a1.id)).toEqual({ index: 2, total: 3 })
    expect(reviewPosition(list, null)).toEqual({ index: 0, total: 3 })
    // 选中未改动行：不算在改动序列里
    expect(reviewPosition(list, list[0].id)).toEqual({ index: 0, total: 3 })
  })
})

describe(`describeReviewChange：审阅卡里「这一处改了什么」的一句话`, () => {
  it(`改了几个字：「改了 N 处词句」`, () => {
    expect(describeReviewChange({ kind: `changed`, original: `先看成稿，再动手改`, revised: `先看成品，再动手改` })).toBe(`改了 1 处词句`)
    expect(describeReviewChange({ kind: `changed`, original: `这是一篇示例成稿。打开编辑器就能看见成品：宽屏时编辑与预览并排。`, revised: `这是一篇示例成稿。一打开编辑器，成品就在眼前：宽屏时左写右看。` })).toMatch(/^改了 \d+ 处词句$/u)
  })

  it(`改动超过一半：整段改写`, () => {
    expect(describeReviewChange({ kind: `changed`, original: `最后，别忘了给文章留一个收尾。`, revised: `结尾常被忽略，不如回到读者最在意的问题上。` })).toBe(`整段改写`)
  })

  it(`新增、删除的段`, () => {
    expect(describeReviewChange({ kind: `added`, original: ``, revised: `新补的一段` })).toBe(`新增的段`)
    expect(describeReviewChange({ kind: `removed`, original: `被删的一段`, revised: `` })).toBe(`删除的段`)
  })
})
