import { describe, expect, it } from 'vitest'
import { leafNotePath, pickRibbonAction } from '../apps/obsidian/src/ribbon'

describe(`侧边栏按钮的落点`, () => {
  it(`当前是 Markdown 笔记且没开过：用墨笔打开这篇`, () => {
    expect(pickRibbonAction({ path: `日记/a.md`, extension: `md` }, [])).toEqual({ kind: `open`, path: `日记/a.md` })
  })

  it(`这篇笔记已经开着墨笔标签页：切过去，不重复开`, () => {
    expect(pickRibbonAction({ path: `a.md`, extension: `md` }, [`b.md`, `a.md`])).toEqual({ kind: `reveal`, index: 1 })
  })

  it(`没有当前笔记：打开不带笔记的墨笔`, () => {
    expect(pickRibbonAction(null, [])).toEqual({ kind: `open`, path: `` })
  })

  it(`当前文件不是 Markdown：打开不带笔记的墨笔`, () => {
    expect(pickRibbonAction({ path: `图.png`, extension: `png` }, [])).toEqual({ kind: `open`, path: `` })
  })

  it(`不带笔记的墨笔标签页已开着：切过去，不堆叠`, () => {
    expect(pickRibbonAction(null, [`a.md`, ``])).toEqual({ kind: `reveal`, index: 1 })
  })

  it(`别的笔记开着时，当前笔记仍然新开`, () => {
    expect(pickRibbonAction({ path: `c.md`, extension: `md` }, [`a.md`])).toEqual({ kind: `open`, path: `c.md` })
  })
})

describe(`标签页绑定的笔记路径`, () => {
  it(`从视图状态里取 path，后台未加载的标签页也能读到`, () => {
    expect(leafNotePath({ type: `mobi-view`, state: { path: `日记/a.md` } })).toBe(`日记/a.md`)
  })

  it(`没有 path 或形状不对时当作没有绑定笔记`, () => {
    expect(leafNotePath({ type: `mobi-view`, state: {} })).toBe(``)
    expect(leafNotePath({ type: `mobi-view`, state: { path: 5 } })).toBe(``)
    expect(leafNotePath({ type: `mobi-view` })).toBe(``)
    expect(leafNotePath(null)).toBe(``)
  })
})
