import { describe, expect, it } from 'vitest'
import { generateCSSVariables, generateLineHeightStyles } from '../packages/core/src/theme/cssVariables'

const base = { primaryColor: `#bd3f28`, fontFamily: `serif`, fontSize: `16px` }

describe(`正文行距`, () => {
  it(`适中不输出任何 CSS，复制出去的内容和以前一致`, () => {
    expect(generateLineHeightStyles({ ...base })).toBe(``)
    expect(generateLineHeightStyles({ ...base, lineHeight: `normal` })).toBe(``)
  })

  it(`紧和松只改段落和列表项的行距`, () => {
    expect(generateLineHeightStyles({ ...base, lineHeight: `tight` })).toContain(`line-height: 1.6`)
    expect(generateLineHeightStyles({ ...base, lineHeight: `loose` })).toContain(`line-height: 2`)
    expect(generateLineHeightStyles({ ...base, lineHeight: `loose` })).toMatch(/#output p,\s*#output li/)
  })

  it(`行距不进变量层，变量层输出和以前逐字一样`, () => {
    expect(generateCSSVariables({ ...base, lineHeight: `loose` })).toBe(generateCSSVariables({ ...base }))
  })
})
