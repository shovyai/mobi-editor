import { initRenderer, renderMarkdown } from '@mobi/core'
import { describe, expect, it } from 'vitest'

const MARKDOWN = [
  `| 名称 | 数量 | 单价 |`,
  `| --- | :---: | ---: |`,
  `| 苹果 | 3 | 1.5 |`,
  `| 西瓜 | 12 | 20 |`,
].join(`\n`)

function cells(selector: string) {
  const root = document.createElement(`div`)
  root.innerHTML = renderMarkdown(MARKDOWN, initRenderer()).html
  return Array.from(root.querySelectorAll<HTMLElement>(selector))
}

function alignOf(cell: HTMLElement) {
  return cell.style.textAlign || cell.getAttribute(`align`) || ``
}

describe(`表格的 :---: 对齐语法`, () => {
  it(`表头按 :---: 居中、---: 右对齐，没写的列不强加对齐`, () => {
    const heads = cells(`th`)
    expect(heads).toHaveLength(3)
    expect(alignOf(heads[0])).toBe(``)
    expect(alignOf(heads[1])).toBe(`center`)
    expect(alignOf(heads[2])).toBe(`right`)
  })

  it(`每一行的单元格都跟随所在列的对齐`, () => {
    const tds = cells(`td`)
    expect(tds).toHaveLength(6)
    const aligns = tds.map(alignOf)
    expect(aligns).toEqual([``, `center`, `right`, ``, `center`, `right`])
  })

  it(`没有写对齐语法的表格，单元格不带对齐，继续由主题决定`, () => {
    const root = document.createElement(`div`)
    root.innerHTML = renderMarkdown(`| a | b |\n| --- | --- |\n| 1 | 2 |`, initRenderer()).html
    for (const cell of Array.from(root.querySelectorAll<HTMLElement>(`th, td`)))
      expect(alignOf(cell)).toBe(``)
  })
})
