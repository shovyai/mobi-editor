import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { themeDecisionBadges, themeDecisionMeta } from '@/utils/theme-decision'

describe(`主题硬属性`, () => {
  it(`meta 键集合与 themeOptions 全等`, () => {
    expect(Object.keys(themeDecisionMeta).sort()).toEqual(
      themeOptions.map(option => option.value).sort(),
    )
  })

  it(`dark 精确等于 blueprint / terminal / neon`, () => {
    const dark = Object.entries(themeDecisionMeta)
      .filter(([, meta]) => meta.surface === `dark`)
      .map(([id]) => id)
      .sort()

    expect(dark).toEqual([`blueprint`, `neon`, `terminal`])
    expect(Object.values(themeDecisionMeta).every(meta => meta.surface === `dark` || meta.surface === `light`)).toBe(true)
  })

  it(`numbering headings 精确等于 sequence`, () => {
    const headings = Object.entries(themeDecisionMeta)
      .filter(([, meta]) => meta.numbering === `headings`)
      .map(([id]) => id)

    expect(headings).toEqual([`sequence`])
    expect(Object.values(themeDecisionMeta).every(meta => meta.numbering === `headings` || meta.numbering === `none`)).toBe(true)
  })

  it(`badge 文案精确`, () => {
    expect(themeDecisionBadges(`blueprint`)).toEqual([`深色底`])
    expect(themeDecisionBadges(`terminal`)).toEqual([`深色底`])
    expect(themeDecisionBadges(`neon`)).toEqual([`深色底`])
    expect(themeDecisionBadges(`sequence`)).toEqual([`标题自动编号`])
    expect(themeDecisionBadges(`default`)).toEqual([])
    expect(themeDecisionBadges(`minimalist`)).toEqual([])
    expect(themeDecisionBadges(`ink`)).toEqual([])
  })
})
