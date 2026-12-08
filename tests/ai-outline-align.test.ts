import type { OutlinePair } from '@/utils/ai/outline-align'
import { describe, expect, it } from 'vitest'
import { alignOutlines, rowForHeading } from '@/utils/ai/outline-align'

const titles = (pairs: OutlinePair[]) => pairs.map(pair => [pair.kind, pair.original?.title ?? null, pair.revised?.title ?? null])

describe(`alignOutlines`, () => {
  it(`标题都没变：一一对应，种类是 same`, () => {
    const md = `# 总题\n\n正文\n\n## 第一节\n\n正文\n\n## 第二节`
    expect(titles(alignOutlines(md, md))).toEqual([
      [`same`, `总题`, `总题`],
      [`same`, `第一节`, `第一节`],
      [`same`, `第二节`, `第二节`],
    ])
  })

  it(`改了几个字的标题配成一行，种类是 changed`, () => {
    const pairs = alignOutlines(`## 先看成稿，再动手改`, `## 先看成品，再动手改`)
    expect(titles(pairs)).toEqual([[`changed`, `先看成稿，再动手改`, `先看成品，再动手改`]])
  })

  it(`只改了标题级别、字没变：仍是 changed，两边的 level 各自保留`, () => {
    const [pair] = alignOutlines(`## 收尾`, `### 收尾`)
    expect(pair.kind).toBe(`changed`)
    expect(pair.original?.level).toBe(2)
    expect(pair.revised?.level).toBe(3)
  })

  it(`新增的标题：原文一侧为空`, () => {
    const pairs = alignOutlines(`## 开头\n\n## 收尾`, `## 开头\n\n## 改坏了怎么办\n\n## 收尾`)
    expect(titles(pairs)).toEqual([
      [`same`, `开头`, `开头`],
      [`added`, null, `改坏了怎么办`],
      [`same`, `收尾`, `收尾`],
    ])
  })

  it(`删掉的标题：改后一侧为空`, () => {
    const pairs = alignOutlines(`## 开头\n\n## 最后一步\n\n## 收尾`, `## 开头\n\n## 收尾`)
    expect(titles(pairs)).toEqual([
      [`same`, `开头`, `开头`],
      [`removed`, `最后一步`, null],
      [`same`, `收尾`, `收尾`],
    ])
  })

  it(`对不上的标题按一删一增显示，不硬配成「改」`, () => {
    // 两个标题没有共同的字，只是位置相同
    const pairs = alignOutlines(`## 修改的办法`, `## 改稿的三个小招`)
    expect(titles(pairs)).toEqual([
      [`removed`, `修改的办法`, null],
      [`added`, null, `改稿的三个小招`],
    ])
  })

  it(`多对多、对应不确定的一片：全部拆成删 + 增`, () => {
    const pairs = alignOutlines(`## 甲甲甲\n\n## 乙乙乙`, `## 丙丙丙\n\n## 丁丁丁\n\n## 戊戊戊`)
    expect(pairs.every(pair => pair.kind === `removed` || pair.kind === `added`)).toBe(true)
    expect(pairs.filter(pair => pair.kind === `removed`)).toHaveLength(2)
    expect(pairs.filter(pair => pair.kind === `added`)).toHaveLength(3)
  })

  it(`代码块里的 # 不算标题`, () => {
    const md = `## 真标题\n\n\`\`\`\n# 注释\n\`\`\``
    expect(titles(alignOutlines(md, md))).toEqual([[`same`, `真标题`, `真标题`]])
  })

  it(`每个原文标题和改后标题恰好出现一次，顺序不乱`, () => {
    const original = `# A题\n\n## 先看成稿\n\n## 放一张封面\n\n## 最后一步`
    const revised = `# A题\n\n## 先看成品\n\n## 放一张封面\n\n## 改坏了怎么办`
    const pairs = alignOutlines(original, revised)
    expect(pairs.flatMap(pair => pair.original ? [pair.original.title] : [])).toEqual([`A题`, `先看成稿`, `放一张封面`, `最后一步`])
    expect(pairs.flatMap(pair => pair.revised ? [pair.revised.title] : [])).toEqual([`A题`, `先看成品`, `放一张封面`, `改坏了怎么办`])
  })

  it(`两边都没有标题：空`, () => {
    expect(alignOutlines(`只有正文`, `还是正文`)).toEqual([])
  })

  it(`原文有标题、改后一个都没有：全部是删除`, () => {
    expect(titles(alignOutlines(`## 甲\n\n## 乙`, `只剩正文`))).toEqual([[`removed`, `甲`, null], [`removed`, `乙`, null]])
  })

  it(`原文没有标题、改后补了：全部是新增（整篇重写常见）`, () => {
    expect(titles(alignOutlines(`只有正文`, `# 补的大标题\n\n## 补的小标题`))).toEqual([[`added`, null, `补的大标题`], [`added`, null, `补的小标题`]])
  })

  it(`key 唯一`, () => {
    const pairs = alignOutlines(`## 甲\n\n## 乙\n\n## 丙`, `## 甲\n\n## 丁`)
    expect(new Set(pairs.map(pair => pair.key)).size).toBe(pairs.length)
  })
})

describe(`rowForHeading：目录里的一行对应对照栏的哪一行`, () => {
  const row = (id: string, original: string, revised: string, kind: `same` | `changed` | `added` | `removed`) => ({ id, original, revised, kind })
  const rows = [
    row(`a`, `# 总题`, `# 总题`, `same`),
    row(`b`, `正文一段`, `正文一段改了`, `changed`),
    row(`c`, `## 先看成稿`, `## 先看成品`, `changed`),
    row(`d`, ``, `## 补的小标题`, `added`),
    row(`e`, `## 最后一步`, ``, `removed`),
  ]

  it(`配成一行的标题：按改后标题找行`, () => {
    const [, changed] = alignOutlines(`# 总题\n\n## 先看成稿`, `# 总题\n\n## 先看成品`)
    expect(rowForHeading(rows, changed)).toBe(`c`)
  })

  it(`新增的标题找改后那行；删掉的标题找原文那行`, () => {
    const pairs = alignOutlines(`## 最后一步`, `## 补的小标题`)
    expect(rowForHeading(rows, pairs.find(pair => pair.kind === `added`)!)).toBe(`d`)
    expect(rowForHeading(rows, pairs.find(pair => pair.kind === `removed`)!)).toBe(`e`)
  })

  it(`没改的标题也能找到`, () => {
    const [same] = alignOutlines(`# 总题`, `# 总题`)
    expect(rowForHeading(rows, same)).toBe(`a`)
  })

  it(`找不到时返回 null（比如那一行已经被还原）`, () => {
    const [pair] = alignOutlines(`## 不存在的标题`, `## 不存在的标题`)
    expect(rowForHeading(rows, pair)).toBeNull()
  })
})
