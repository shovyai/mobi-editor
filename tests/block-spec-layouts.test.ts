import { describe, expect, it } from 'vitest'
import {
  blockCategories,
  buildBlockMarkup,
  convertBlocksForWeChat,
  getBlockPreset,
  parseBlockMarkup,
} from '@/utils/blocks/registry'

function defaults(presetId: string) {
  const preset = getBlockPreset(presetId)!
  const category = blockCategories.find(item => item.id === preset.category)!
  return { preset, category, state: category.createDefaultState(preset) }
}

function exported(presetId: string, patch: Record<string, string> = {}) {
  const { preset, state } = defaults(presetId)
  const holder = document.createElement(`div`)
  holder.innerHTML = buildBlockMarkup(preset, { ...state, ...patch })
  convertBlocksForWeChat(holder)
  return holder
}

function cellsOf(row: Element) {
  return Array.from(row.children) as HTMLElement[]
}

describe(`规格卡 card-spec-sheet`, () => {
  it(`注册在卡片类别里，带标题、副标题、八组键值和脚注字段`, () => {
    const { preset } = defaults(`card-spec-sheet`)
    expect(preset.category).toBe(`card`)
    const keys = preset.fields.map(field => field.key)
    expect(keys).toEqual(expect.arrayContaining([`title`, `subtitle`, `note`]))
    for (let index = 1; index <= 8; index++) {
      expect(keys).toContain(`item${index}Label`)
      expect(keys).toContain(`item${index}Value`)
    }
  })

  it(`默认内容全部出现在预览里`, () => {
    const { preset, state } = defaults(`card-spec-sheet`)
    const html = buildBlockMarkup(preset, state)
    const text = Object.values(state).map(String).filter(Boolean)
    const holder = document.createElement(`div`)
    holder.innerHTML = html
    text.forEach(value => expect(holder.textContent, value).toContain(value))
  })

  it(`八组键值排成四行两列，每格占一半宽度`, () => {
    const root = exported(`card-spec-sheet`)
    const rows = Array.from(root.querySelectorAll<HTMLElement>(`[data-spec-row]`))
    expect(rows).toHaveLength(4)
    rows.forEach((row) => {
      const cells = cellsOf(row)
      expect(cells).toHaveLength(2)
      cells.forEach((cell) => {
        expect(cell.style.width).toBe(`50%`)
        expect(cell.style.display).toBe(`inline-block`)
      })
    })
  })

  it(`不依赖 flex 或 table 就能排成两列，公众号剥掉 flex 后布局不变`, () => {
    const html = exported(`card-spec-sheet`).innerHTML
    expect(html).not.toMatch(/display\s*:\s*flex/i)
    expect(html).not.toMatch(/<table/i)
  })

  it(`整行留空时这一行不出现，不留空白格`, () => {
    const root = exported(`card-spec-sheet`, {
      item7Label: ``,
      item7Value: ``,
      item8Label: ``,
      item8Value: ``,
    })
    expect(root.querySelectorAll(`[data-spec-row]`)).toHaveLength(3)
  })

  it(`只填一格时另一格仍占位，保持两列对齐`, () => {
    const root = exported(`card-spec-sheet`, { item8Label: ``, item8Value: `` })
    const rows = Array.from(root.querySelectorAll<HTMLElement>(`[data-spec-row]`))
    expect(rows).toHaveLength(4)
    expect(cellsOf(rows[3])).toHaveLength(2)
  })

  it(`脚注留空时不输出脚注`, () => {
    const { state } = defaults(`card-spec-sheet`)
    const root = exported(`card-spec-sheet`, { note: `` })
    expect(root.textContent).not.toContain(String(state.note))
  })

  it(`用户文本会被转义`, () => {
    const root = exported(`card-spec-sheet`, { item1Value: `<img src=x onerror=alert(1)>` })
    expect(root.querySelector(`img`)).toBeNull()
    expect(root.textContent).toContain(`<img src=x onerror=alert(1)>`)
  })

  it(`预览产物能被解析回同一个预设和同一组字段`, () => {
    const { preset, state } = defaults(`card-spec-sheet`)
    const parsed = parseBlockMarkup(buildBlockMarkup(preset, { ...state, item3Value: `改过的值` }))
    expect(parsed?.presetId).toBe(`card-spec-sheet`)
    expect(parsed?.state.item3Value).toBe(`改过的值`)
  })
})

describe(`价目对照表 data-price-matrix`, () => {
  it(`注册在数据类别里，带表头三格、表注和四行五列字段`, () => {
    const { preset } = defaults(`data-price-matrix`)
    expect(preset.category).toBe(`data`)
    const keys = preset.fields.map(field => field.key)
    expect(keys).toEqual(expect.arrayContaining([`corner`, `colA`, `colB`, `label`]))
    for (let row = 1; row <= 4; row++) {
      ;[`Label`, `AValue`, `ANote`, `BValue`, `BNote`].forEach((suffix) => {
        expect(keys).toContain(`row${row}${suffix}`)
      })
    }
  })

  it(`默认内容全部出现在预览里`, () => {
    const { preset, state } = defaults(`data-price-matrix`)
    const holder = document.createElement(`div`)
    holder.innerHTML = buildBlockMarkup(preset, state)
    Object.values(state).map(String).filter(Boolean).forEach((value) => {
      expect(holder.textContent, value).toContain(value)
    })
  })

  it(`表头加四行，每行三格，宽度合计不超过整行`, () => {
    const root = exported(`data-price-matrix`)
    const rows = Array.from(root.querySelectorAll<HTMLElement>(`[data-matrix-row]`))
    expect(rows).toHaveLength(5)
    rows.forEach((row) => {
      const cells = cellsOf(row)
      expect(cells).toHaveLength(3)
      const total = cells.reduce((sum, cell) => sum + Number.parseFloat(cell.style.width), 0)
      expect(total).toBeLessThanOrEqual(100)
      cells.forEach(cell => expect(cell.style.width).toMatch(/%$/))
    })
  })

  it(`两列数值各用一种颜色，数字下面是灰色小字`, () => {
    const { state } = defaults(`data-price-matrix`)
    const root = exported(`data-price-matrix`)
    const find = (text: unknown) => Array.from(root.querySelectorAll<HTMLElement>(`span, p`)).find(el => el.textContent === String(text))!
    const a = find(state.row1AValue)
    const b = find(state.row1BValue)
    const note = find(state.row1ANote)
    expect(a.style.color).toBeTruthy()
    expect(b.style.color).toBeTruthy()
    expect(a.style.color).not.toBe(b.style.color)
    expect(a.style.fontWeight).toMatch(/^(?:[6-9]\d\d|bold)$/)
    expect(note.style.color).not.toBe(a.style.color)
    expect(Number.parseFloat(note.style.fontSize)).toBeLessThan(Number.parseFloat(a.style.fontSize))
  })

  it(`同一列的颜色在每一行一致`, () => {
    const { state } = defaults(`data-price-matrix`)
    const root = exported(`data-price-matrix`)
    const colorOf = (text: unknown) => Array.from(root.querySelectorAll<HTMLElement>(`span, p`)).find(el => el.textContent === String(text))!.style.color
    for (let row = 2; row <= 4; row++) {
      expect(colorOf(state[`row${row}AValue`])).toBe(colorOf(state.row1AValue))
      expect(colorOf(state[`row${row}BValue`])).toBe(colorOf(state.row1BValue))
    }
  })

  it(`小字留空时只剩数字，不留空行`, () => {
    const { state } = defaults(`data-price-matrix`)
    const root = exported(`data-price-matrix`, { row1ANote: `` })
    expect(root.textContent).toContain(String(state.row1AValue))
    expect(root.textContent).not.toContain(String(state.row1ANote))
  })

  it(`整行留空时这一行不出现`, () => {
    const root = exported(`data-price-matrix`, {
      row4Label: ``,
      row4AValue: ``,
      row4ANote: ``,
      row4BValue: ``,
      row4BNote: ``,
    })
    expect(root.querySelectorAll(`[data-matrix-row]`)).toHaveLength(4)
  })

  it(`公众号产物里没有 table，也不依赖 flex`, () => {
    const html = exported(`data-price-matrix`).innerHTML
    expect(html).not.toMatch(/<table/i)
    expect(html).not.toMatch(/display\s*:\s*flex/i)
  })

  it(`预览产物能被解析回同一个预设和同一组字段`, () => {
    const { preset, state } = defaults(`data-price-matrix`)
    const parsed = parseBlockMarkup(buildBlockMarkup(preset, { ...state, row2BValue: `$9.99` }))
    expect(parsed?.presetId).toBe(`data-price-matrix`)
    expect(parsed?.state.row2BValue).toBe(`$9.99`)
  })
})

describe(`产品大标题 heading-product-hero`, () => {
  it(`注册在标题类别里`, () => {
    const { preset } = defaults(`heading-product-hero`)
    expect(preset.category).toBe(`heading`)
    expect(preset.fields.map(field => field.key)).toEqual(expect.arrayContaining([`title`, `subtitle`]))
  })

  it(`标题是 30px 以上的特粗大字，字距收紧；副标题是更小的灰色字`, () => {
    const { state } = defaults(`heading-product-hero`)
    const root = exported(`heading-product-hero`)
    const find = (text: unknown) => Array.from(root.querySelectorAll<HTMLElement>(`p, span`)).find(el => el.textContent === String(text))!
    const title = find(state.title)
    const subtitle = find(state.subtitle)
    expect(Number.parseFloat(title.style.fontSize)).toBeGreaterThanOrEqual(30)
    expect(Number.parseInt(title.style.fontWeight)).toBeGreaterThanOrEqual(800)
    expect(title.style.letterSpacing).toMatch(/^-/)
    expect(Number.parseFloat(subtitle.style.fontSize)).toBeLessThan(Number.parseFloat(title.style.fontSize) / 1.8)
    expect(subtitle.style.color).not.toBe(title.style.color)
  })

  it(`副标题留空时只剩标题`, () => {
    const { state } = defaults(`heading-product-hero`)
    const root = exported(`heading-product-hero`, { subtitle: `` })
    expect(root.textContent).toContain(String(state.title))
    expect(root.textContent).not.toContain(String(state.subtitle))
  })

  it(`不依赖 flex`, () => {
    expect(exported(`heading-product-hero`).innerHTML).not.toMatch(/display\s*:\s*flex/i)
  })
})

describe(`灰卡须知 card-soft-callout`, () => {
  it(`注册在卡片类别里`, () => {
    const { preset } = defaults(`card-soft-callout`)
    expect(preset.category).toBe(`card`)
    expect(preset.fields.map(field => field.key)).toEqual(expect.arrayContaining([`title`, `body`]))
  })

  it(`浅灰底大圆角卡片：细边、软阴影，没有左侧竖条，标题特粗、正文是更浅的灰`, () => {
    const { state } = defaults(`card-soft-callout`)
    const root = exported(`card-soft-callout`)
    const card = Array.from(root.querySelectorAll<HTMLElement>(`section`)).find(el => Number.parseFloat(el.style.borderRadius) >= 16)!
    expect(card).toBeTruthy()
    expect(card.style.borderTopStyle).toBe(`solid`)
    expect(card.style.boxShadow).toMatch(/rgba/)
    expect(card.style.borderLeftWidth).toBe(card.style.borderTopWidth)
    expect(card.style.backgroundColor).toBeTruthy()
    const find = (text: unknown) => Array.from(root.querySelectorAll<HTMLElement>(`p, span`)).find(el => el.textContent === String(text))!
    const title = find(state.title)
    const body = find(state.body)
    expect(Number.parseInt(title.style.fontWeight)).toBeGreaterThanOrEqual(700)
    expect(body.style.color).not.toBe(title.style.color)
    expect(Number.parseFloat(body.style.fontSize)).toBeLessThan(Number.parseFloat(title.style.fontSize))
  })

  it(`正文留空时只剩标题`, () => {
    const { state } = defaults(`card-soft-callout`)
    const root = exported(`card-soft-callout`, { body: `` })
    expect(root.textContent).toContain(String(state.title))
    expect(root.textContent).not.toContain(String(state.body))
  })
})
