import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const config = require(resolve(process.cwd(), `apps/web/tailwind.config.cjs`))
const extend = config.theme.extend

describe(`tailwind 映射到令牌`, () => {
  it(`xs 到 3xl 七档字号指向 rem 令牌，text-base 是 md`, () => {
    const sizes = Object.fromEntries([`xs`, `sm`, `base`, `lg`, `xl`, `2xl`, `3xl`].map(k => [k, extend.fontSize[k][0]]))
    expect(sizes).toEqual({
      'xs': `var(--mobi-fs-xs)`,
      'sm': `var(--mobi-fs-sm)`,
      'base': `var(--mobi-fs-md)`,
      'lg': `var(--mobi-fs-lg)`,
      'xl': `var(--mobi-fs-xl)`,
      '2xl': `var(--mobi-fs-2xl)`,
      '3xl': `var(--mobi-fs-3xl)`,
    })
  })

  it(`mobi-* 字号不再写死 px`, () => {
    for (const key of Object.keys(extend.fontSize).filter(k => k.startsWith(`mobi-`)))
      expect(extend.fontSize[key][0], key).toMatch(/^var\(--mobi-fs-/)
  })

  it(`圆角三档、阴影两档、输入框底和色块`, () => {
    expect(extend.borderRadius.panel).toBe(`var(--mobi-radius-panel)`)
    expect(extend.borderRadius.card).toBe(`var(--mobi-radius-card)`)
    expect(extend.borderRadius.ctl).toBe(`var(--mobi-radius-ctl)`)
    expect(extend.boxShadow[`mobi-ambient`]).toBe(`var(--mobi-elev-ambient)`)
    expect(extend.boxShadow[`mobi-soft`]).toBe(`var(--mobi-elev-soft)`)
    expect(extend.colors.mobi.field).toBe(`var(--mobi-field)`)
    for (const tint of [`mint`, `butter`, `peri`, `blush`, `sand`]) {
      expect(extend.colors.mobi[`tint-${tint}`]).toBe(`var(--mobi-tint-${tint})`)
      expect(extend.colors.mobi[`tint-${tint}-ink`]).toBe(`var(--mobi-tint-${tint}-ink)`)
    }
  })
})
