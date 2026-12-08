import type { AlignRow } from '@/utils/ai/paragraph-align'
import { describe, expect, it } from 'vitest'
import { compareToggleAction, restoreRowEdit } from '@/utils/ai/compare-edits'
import { alignParagraphs } from '@/utils/ai/paragraph-align'

const compact = (text: string) => text.replace(/\s+/g, ``)

function apply(text: string, edit: { from: number, to: number, insert: string }) {
  return `${text.slice(0, edit.from)}${edit.insert}${text.slice(edit.to)}`
}

function restoreAll(rows: AlignRow[], revised: string) {
  let text = revised
  for (const row of [...rows].reverse())
    text = apply(text, restoreRowEdit(row, text))
  return text
}

const kinds = (rows: AlignRow[]) => rows.map(row => row.kind)

describe(`restoreRowEdit 四种行`, () => {
  const original = `开头保持不变的一段话。\n\n我们周末去了郊外的农场，摘了新鲜的草莓和蓝莓。\n\n结尾保持不变的一段话。`

  it(`changed：改后范围换成原文`, () => {
    const revised = `开头保持不变的一段话。\n\n周末我们去郊外的农场采摘，摘到新鲜的草莓和蓝莓。\n\n结尾保持不变的一段话。`
    const rows = alignParagraphs(original, revised)
    const row = rows.find(item => item.kind === `changed`)!
    const edit = restoreRowEdit(row, revised)
    expect(edit).toEqual({ from: row.revisedFrom, to: row.revisedTo, insert: row.original })
    expect(apply(revised, edit)).toBe(original)
  })

  it(`只差空白的行（exact / changed）：也换成原文的写法`, () => {
    const rows = alignParagraphs(`甲乙 丙丁戊己`, `甲乙丙丁戊己`)
    expect(rows[0]).toMatchObject({ kind: `changed`, confidence: `exact` })
    expect(apply(`甲乙丙丁戊己`, restoreRowEdit(rows[0], `甲乙丙丁戊己`))).toBe(`甲乙 丙丁戊己`)
  })

  it(`added：删掉这一段连同后面的空行`, () => {
    const revised = `开头保持不变的一段话。\n\n全新写入的一段内容ABCXYZ。\n\n我们周末去了郊外的农场，摘了新鲜的草莓和蓝莓。\n\n结尾保持不变的一段话。`
    const rows = alignParagraphs(original, revised)
    const row = rows.find(item => item.kind === `added`)!
    const edit = restoreRowEdit(row, revised)
    expect(edit.insert).toBe(``)
    expect(revised.slice(edit.from, edit.to)).toBe(`全新写入的一段内容ABCXYZ。\n\n`)
    expect(apply(revised, edit)).toBe(original)
  })

  it(`added 在最后：连同前面的空白一起删，不留多余空行`, () => {
    const text = `前面一段保持原样的话。\n\n新增在结尾的内容ABCXYZ。\n`
    const rows = alignParagraphs(`前面一段保持原样的话。`, text)
    const row = rows.find(item => item.kind === `added`)!
    expect(apply(text, restoreRowEdit(row, text))).toBe(`前面一段保持原样的话。\n`)
  })

  it(`removed：在插入点放回原文，前后补成段间空行`, () => {
    const revised = `开头保持不变的一段话。\n\n结尾保持不变的一段话。`
    const source = `开头保持不变的一段话。\n\n被删掉的一段内容QWERTY。\n\n结尾保持不变的一段话。`
    const removed = alignParagraphs(source, revised).find(item => item.kind === `removed`)!
    const edit = restoreRowEdit(removed, revised)
    expect(edit.from).toBe(edit.to)
    expect(apply(revised, edit)).toBe(source)
  })

  it(`removed 在开头与末尾：只在有内容的一侧补空行`, () => {
    const headText = `留下的内容很长很长。`
    const head = alignParagraphs(`被删掉的开头QWERTY。\n\n留下的内容很长很长。`, headText)
    const headRow = head.find(item => item.kind === `removed`)!
    expect(apply(headText, restoreRowEdit(headRow, headText))).toBe(`被删掉的开头QWERTY。\n\n留下的内容很长很长。`)

    const tailText = `留下的内容很长很长。\n`
    const tail = alignParagraphs(`留下的内容很长很长。\n\n被删掉的结尾QWERTY。`, tailText)
    const tailRow = tail.find(item => item.kind === `removed`)!
    expect(apply(tailText, restoreRowEdit(tailRow, tailText))).toBe(`留下的内容很长很长。\n\n被删掉的结尾QWERTY。\n`)
  })
})

describe(`restoreRowEdit 还原后再对齐`, () => {
  it(`逐行还原：每还原一行，不是 same 的行就少一行`, () => {
    const original = `开头保持不变的一段话。\n\n我们周末去了郊外的农场，摘了新鲜的草莓和蓝莓。\n\n被删掉的一段内容QWERTY。\n\n结尾保持不变的一段话。\n\n另一段被改写的内容在这里，用来测试还原。`
    const revised = `开头保持不变的一段话。\n\n周末我们去郊外的农场采摘，摘到新鲜的草莓和蓝莓。\n\n全新写入的一段内容ABCXYZ。\n\n结尾保持不变的一段话。\n\n另一段被改写的内容在这儿，用来测试还原的效果。\n\n末尾新增的一段ZZZ。`
    const rows = alignParagraphs(original, revised)
    const dirty = (list: AlignRow[]) => list.filter(row => row.kind !== `same`).length
    expect(dirty(rows)).toBeGreaterThan(2)
    for (const row of rows.filter(item => item.kind !== `same`)) {
      const next = apply(revised, restoreRowEdit(row, revised))
      expect(dirty(alignParagraphs(original, next))).toBeLessThan(dirty(rows))
    }
  })

  it(`所有行从后往前依次还原：去空白后等于原文`, () => {
    const samples: Array<[string, string]> = [
      [
        `甲段落内容保持不变。\n\n乙段落内容将被改写掉。\n\n丙段落将被整个删除QQQ。\n\n丁段落内容保持不变。`,
        `甲段落内容保持不变。\n\n乙段落内容被改写了。\n\n丁段落内容保持不变。\n\n戊是新增的段落ZZZ。`,
      ],
      [
        `# 标题\n正文第一段的内容。\n\n正文第二段的内容。`,
        `# 新标题\n\n完全不同的开场白XYZ。\n\n正文第一段的内容。`,
      ],
      [
        `删光了的第一段AAA。\n\n删光了的第二段BBB。\n\n删光了的第三段CCC。`,
        ``,
      ],
      [
        ``,
        `全是新增的第一段AAA。\n\n全是新增的第二段BBB。`,
      ],
      [
        `甲乙丙丁戊己庚辛壬癸\n\n子丑寅卯辰巳午未申酉`,
        `ABCDEFGHIJKLMN\n\nOPQRSTUVWXYZ\n\n1234567890`,
      ],
      [
        `前言保持不变。\n\n春天的早晨，湖面上飘着薄薄的雾气，岸边的柳树刚刚抽出嫩绿的新芽。\n\n渔夫划着小船缓缓而来，网里装满了闪着银光的小鱼。\n\n后记保持不变。`,
        `前言保持不变。\n\n春天的早晨，湖面上飘着薄薄的雾气，岸边的柳树刚刚抽出嫩绿的新芽。渔夫划着小船缓缓而来，网里装满了闪着银光的小鱼。\n\n后记保持不变。`,
      ],
    ]
    for (const [original, revised] of samples) {
      const rows = alignParagraphs(original, revised)
      expect(kinds(rows).length).toBeGreaterThan(0)
      const restored = restoreAll(rows, revised)
      expect(compact(restored)).toBe(compact(original))
      // 全部还原后再对齐，只剩 same
      expect(kinds(alignParagraphs(original, restored)).every(kind => kind === `same`)).toBe(true)
    }
  })
})

describe(`compareToggleAction 修订栏「对照」按钮`, () => {
  it(`对照栏没开：点击是打开`, () => {
    expect(compareToggleAction(false, `edit`)).toBe(`open`)
    expect(compareToggleAction(false, `split`)).toBe(`open`)
    expect(compareToggleAction(false, `preview`)).toBe(`open`)
  })

  it(`对照栏开着、编辑区看得见（编辑或双屏）：点击是关闭`, () => {
    expect(compareToggleAction(true, `edit`)).toBe(`close`)
    expect(compareToggleAction(true, `split`)).toBe(`close`)
  })

  it(`对照栏开着、编辑区却折叠了（纯预览模式）：点击是显示，不是关闭`, () => {
    expect(compareToggleAction(true, `preview`)).toBe(`reveal`)
  })
})
