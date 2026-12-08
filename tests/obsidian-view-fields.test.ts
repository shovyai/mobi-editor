import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// ItemView 在运行时自带这些成员；子类用同名字段会把它们覆盖成 null，
// Obsidian 打开视图时就会崩溃（标签页空白），类型检查和单测都发现不了
const ITEM_VIEW_MEMBERS = [`titleEl`, `containerEl`, `contentEl`, `headerEl`, `iconEl`, `leaf`, `app`, `scope`, `navigation`]

describe(`墨笔视图的字段`, () => {
  it(`不覆盖 ItemView 自带的成员`, () => {
    const source = readFileSync(resolve(process.cwd(), `apps/obsidian/src/view.ts`), `utf8`)
    const declared = [...source.matchAll(/^ {2}(?:private |protected |public )?(?:readonly )?(\w+)\s*[:=]/gm)].map(match => match[1])
    expect(declared.filter(name => ITEM_VIEW_MEMBERS.includes(name))).toEqual([])
  })
})
