import { initRenderer, renderMarkdown } from '@mobi/core'
import { describe, expect, it } from 'vitest'

const MARKDOWN = `- [x] 已完成 **重点**\n- [ ] 未完成\n- 普通项\n`

function items() {
  const root = document.createElement(`div`)
  root.innerHTML = renderMarkdown(MARKDOWN, initRenderer()).html
  return { root, lis: Array.from(root.querySelectorAll<HTMLElement>(`li`)) }
}

describe(`任务列表`, () => {
  it(`不输出 <input>：公众号会过滤表单控件，勾选状态会丢`, () => {
    expect(items().root.querySelector(`input`)).toBeNull()
  })

  it(`已完成和未完成用不同的符号表示，粘贴后仍能分辨`, () => {
    const { lis } = items()
    const markers = lis.map(li => li.querySelector(`.listitem-marker`)?.textContent?.trim())
    expect(markers[0]).toBe(`☑`)
    expect(markers[1]).toBe(`☐`)
    expect(markers[0]).not.toBe(markers[1])
  })

  it(`每一项只有一个符号：任务项不再带圆点，普通项仍是圆点`, () => {
    const { lis } = items()
    for (const li of lis)
      expect(li.querySelectorAll(`.listitem-marker`)).toHaveLength(1)
    expect(lis[0].textContent).not.toContain(`•`)
    expect(lis[1].textContent).not.toContain(`•`)
    expect(lis[2].querySelector(`.listitem-marker`)?.textContent?.trim()).toBe(`•`)
  })

  it(`任务项的正文和行内格式保留，且不残留 [x] 原文`, () => {
    const { lis } = items()
    expect(lis[0].textContent).toContain(`已完成`)
    expect(lis[0].querySelector(`strong`)?.textContent).toBe(`重点`)
    expect(lis[0].textContent).not.toMatch(/\[[ x]\]/)
  })

  it(`项与项之间有空行的松散任务列表同样不输出 <input>，每项只有一个符号`, () => {
    const root = document.createElement(`div`)
    root.innerHTML = renderMarkdown(`- [x] 松散一\n\n- [ ] 松散二\n`, initRenderer()).html
    expect(root.querySelector(`input`)).toBeNull()
    const lis = Array.from(root.querySelectorAll(`li`))
    expect(lis.map(li => li.querySelector(`.listitem-marker`)?.textContent?.trim())).toEqual([`☑`, `☐`])
    expect(lis[0].textContent).not.toMatch(/\[[ x]\]/)
  })

  it(`有序列表、嵌套列表里的任务项也用 ☑ / ☐`, () => {
    const root = document.createElement(`div`)
    root.innerHTML = renderMarkdown(`1. [x] 有序\n2. [ ] 有序二\n\n- [x] 父\n  - [ ] 子\n`, initRenderer()).html
    expect(root.querySelector(`input`)).toBeNull()
    const markers = Array.from(root.querySelectorAll(`.listitem-marker`)).map(m => m.textContent?.trim())
    expect(markers).toEqual([`☑`, `☐`, `☑`, `☐`])
  })
})
