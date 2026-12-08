import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { Annotation, EditorState, StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { undoAction } from '@mobi/shared/editor'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTextEdits, insertedRanges, planEdits, shiftEdit } from '@/utils/ai/edits'
import { editorHistory } from '../packages/shared/src/editor/history-join'

// pinia 和 vue 装在 apps/web 下；editor store 里的 defineStore / ref / toRaw 是自动导入的，测试里手动补上
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { ref, toRaw } = requireFromWeb(`vue`) as typeof import('vue')

vi.mock(`@/stores/post`, () => ({ usePostStore: () => ({ currentPostId: `one`, currentPost: null }) }))
vi.stubGlobal(`defineStore`, defineStore)
vi.stubGlobal(`ref`, ref)
vi.stubGlobal(`toRaw`, toRaw)
const { useEditorStore } = await import(`@/stores/editor`)

const doc = `第一段。\n\n第二段。\n\n第三段。`

function edit(from: number, to: number, insert: string) {
  return { from, to, expected: doc.slice(from, to), insert }
}

describe(`planEdits`, () => {
  it(`原文都没变时全部可应用，按位置排序`, () => {
    const plan = planEdits(doc, [edit(6, 10, `乙`), edit(0, 4, `甲`)])
    expect(plan.applicable.map(item => item.from)).toEqual([0, 6])
    expect(plan.stale).toEqual([])
  })

  it(`原文已变的标为过期`, () => {
    const stale = { from: 0, to: 4, expected: `被改过的`, insert: `甲` }
    const plan = planEdits(doc, [stale, edit(6, 10, `乙`)])
    expect(plan.applicable).toHaveLength(1)
    expect(plan.stale).toEqual([stale])
  })

  it(`重叠的编辑里，后面的标为过期`, () => {
    const plan = planEdits(doc, [edit(0, 8, `甲乙`), edit(4, 10, `丙`)])
    expect(plan.applicable).toHaveLength(1)
    expect(plan.stale).toHaveLength(1)
  })

  it(`超出文档长度的标为过期`, () => {
    const plan = planEdits(doc, [{ from: 0, to: 999, expected: doc, insert: `x` }])
    expect(plan.stale).toHaveLength(1)
  })

  it(`同一位置的插入和紧邻的替换都能应用，插入落在两处替换之间`, () => {
    const plan = planEdits(doc, [edit(4, 4, `【插入】`), edit(0, 4, `甲`), edit(4, 8, `乙`)])
    expect(plan.stale).toEqual([])
    expect(applyTextEdits(doc, plan.applicable)).toBe(`甲【插入】乙段。\n\n第三段。`)
  })

  it(`before 匹配时可应用、不匹配时标为过期、from < before.length 时标为过期`, () => {
    const withBefore = { from: 4, to: 4, expected: ``, before: `第一段。`, insert: `X` }
    const plan = planEdits(doc, [withBefore])
    expect(plan.applicable).toHaveLength(1)
    expect(plan.stale).toEqual([])
  })

  it(`before 不匹配时标为过期`, () => {
    const withWrongBefore = { from: 4, to: 4, expected: ``, before: `不匹配`, insert: `X` }
    const plan = planEdits(doc, [withWrongBefore])
    expect(plan.applicable).toEqual([])
    expect(plan.stale).toHaveLength(1)
  })

  it(`from < before.length 时标为过期`, () => {
    const withOutOfBounds = { from: 2, to: 2, expected: ``, before: `第一段。`, insert: `X` }
    const plan = planEdits(doc, [withOutOfBounds])
    expect(plan.applicable).toEqual([])
    expect(plan.stale).toHaveLength(1)
  })

  it(`过期例子：文首多一个字，分隔线编辑标为过期`, () => {
    const edits = [{ from: 4, to: 4, expected: ``, before: `第一段。`, insert: `X` }]
    const modified = `多${doc}`
    const plan = planEdits(modified, edits)
    expect(plan.stale).toHaveLength(1)
    expect(plan.applicable).toEqual([])
  })
})

describe(`applyTextEdits`, () => {
  it(`从后往前替换，坐标不会错位`, () => {
    expect(applyTextEdits(doc, [edit(0, 4, `甲`), edit(6, 10, `乙乙乙`), edit(12, 16, `丙`)])).toBe(`甲\n\n乙乙乙\n\n丙`)
  })
})

describe(`editor store 的 applyEdits`, () => {
  beforeEach(() => setActivePinia(createPinia()))

  it(`多处修改写在一个事务里，撤销一次全部还原`, () => {
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [editorHistory()] }) })
    const store = useEditorStore()
    store.editor = view
    const result = store.applyEdits([edit(0, 4, `甲`), edit(6, 10, `乙`), edit(12, 16, `丙`)])
    expect(result.applied).toHaveLength(3)
    expect(result.stale).toHaveLength(0)
    expect(view.state.doc.toString()).toBe(`甲\n\n乙\n\n丙`)
    undoAction(view)
    expect(view.state.doc.toString()).toBe(doc)
    view.destroy()
  })

  it(`原文已变的不写，其余照写`, () => {
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [editorHistory()] }) })
    const store = useEditorStore()
    store.editor = view
    const stale = { from: 0, to: 4, expected: `不是这段`, insert: `甲` }
    const result = store.applyEdits([stale, edit(6, 10, `乙`)])
    expect(result.applied).toHaveLength(1)
    expect(result.stale).toEqual([stale])
    expect(view.state.doc.toString()).toBe(`第一段。\n\n乙\n\n第三段。`)
    view.destroy()
  })

  it(`编辑器还没挂载时全部算过期`, () => {
    const store = useEditorStore()
    store.editor = null
    const result = store.applyEdits([edit(0, 4, `甲`)])
    expect(result.applied).toEqual([])
    expect(result.stale).toHaveLength(1)
  })
})

describe(`shiftEdit`, () => {
  it(`前面有替换或插入落地后，后面的编辑按长度差整体平移`, () => {
    const applied = [edit(0, 4, `甲`)]
    const later = edit(6, 10, `乙`)
    const shifted = shiftEdit(later, applied)
    expect(shifted.from).toBe(6 - 3)
    expect(shifted.to).toBe(10 - 3)
    expect(shifted.expected).toBe(later.expected)
    expect(shifted.insert).toBe(`乙`)
  })

  it(`在后面的编辑之后落地的，不影响它的位置`, () => {
    const applied = [edit(12, 16, `丙丙丙丙丙丙`)]
    const earlier = edit(0, 4, `甲`)
    expect(shiftEdit(earlier, applied)).toEqual(earlier)
  })

  it(`多处已落地的长度差累加；落在同一位置的插入算在它前面`, () => {
    const applied = [edit(0, 4, `甲`), edit(4, 4, `【插入】`)]
    const later = edit(4, 8, `乙`)
    const shifted = shiftEdit(later, applied)
    expect(shifted.from).toBe(4 - 3 + 4)
  })
})

describe(`insertedRanges`, () => {
  it(`按位置排好的一批编辑写入后，各自插入内容在新正文里的位置`, () => {
    const applied = [edit(0, 4, `甲`), edit(6, 10, `乙乙乙乙乙乙`), edit(12, 16, ``)]
    expect(insertedRanges(applied)).toEqual([{ from: 0, to: 1 }, { from: 3, to: 9 }, { from: 11, to: 11 }])
  })
})

describe(`applyEdits 的注解和 effects`, () => {
  beforeEach(() => setActivePinia(createPinia()))

  it(`注解和 effects 进同一个事务，effects 只拿到实际写入的编辑`, () => {
    const marker = Annotation.define<boolean>()
    const effect = StateEffect.define<number>()
    const seen: Array<{ annotated: boolean, values: number[] }> = []
    const view = new EditorView({
      state: EditorState.create({
        doc,
        extensions: [editorHistory(), EditorView.updateListener.of((update) => {
          for (const transaction of update.transactions) {
            seen.push({
              annotated: transaction.annotation(marker) === true,
              values: transaction.effects.filter(item => item.is(effect)).map(item => item.value as number),
            })
          }
        })],
      }),
    })
    const store = useEditorStore()
    store.editor = view
    const stale = { from: 0, to: 4, expected: `不是这段`, insert: `甲` }
    store.applyEdits([stale, edit(6, 10, `乙`)], {
      annotations: [marker.of(true)],
      effects: applied => applied.map(item => effect.of(item.from)),
    })
    expect(seen).toEqual([{ annotated: true, values: [6] }])
    view.destroy()
  })
})
