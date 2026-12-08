import { initRenderer, renderMarkdown } from '@mobi/core'
import { afterEach, describe, expect, it } from 'vitest'
import { buildWeChatClipboardPayload } from '@/utils/wechat-compat'

function plainTextOf(markdown: string) {
  document.body.innerHTML = `<section id="output">${renderMarkdown(markdown, initRenderer()).html}</section>`
  return buildWeChatClipboardPayload(document.querySelector<HTMLElement>(`#output`)!).plainText
}

afterEach(() => {
  document.body.innerHTML = ``
})

describe(`复制的纯文本版本里的列表`, () => {
  it(`任务项保留 ☑ / ☐，已完成和未完成仍能分辨`, () => {
    const lines = plainTextOf(`- [x] 已完成\n- [ ] 未完成\n- 普通项\n`).split(`\n`)
    expect(lines).toEqual([`☑ 已完成`, `☐ 未完成`, `- 普通项`])
  })

  it(`无序列表仍是「- 」开头`, () => {
    expect(plainTextOf(`- 甲\n- 乙\n`).split(`\n`)).toEqual([`- 甲`, `- 乙`])
  })

  it(`有序列表保留序号，而不是全变成「- 」`, () => {
    expect(plainTextOf(`1. 甲\n2. 乙\n`).split(`\n`)).toEqual([`1. 甲`, `2. 乙`])
  })
})
