import type { HarmonyBlock } from '@/utils/ai/layout-tags/harmony'
import { describe, expect, it } from 'vitest'
import { checkHarmony } from '@/utils/ai/layout-tags/harmony'

// 主题主色为红（0°）；下面几个颜色与它的关系是固定的
const THEME_RED = `#ff0000`
const SAME = `#ff8000` // 约 30°，同色系
const COMPLEMENT = `#00ffff` // 180°，互补
const COMPLEMENT_2 = `#20d0c0` // 约 174°，互补
const CLASH = `#00ff00` // 120°，撞色
const NEUTRAL = `#888888`
const LIGHT = `#ffffff`
const DARK = `#101820`

const lightTheme = { color: THEME_RED, dark: false }
const darkTheme = { color: THEME_RED, dark: true }

let counter = 0

function item(overrides: Partial<HarmonyBlock> = {}): HarmonyBlock {
  counter += 1
  return {
    index: counter,
    preset: `preset-${counter}`,
    category: `card`,
    color: SAME,
    surface: LIGHT,
    ...overrides,
  }
}

function keeps(blocks: HarmonyBlock[], theme: { color: string, dark: boolean } | null) {
  return checkHarmony(blocks, theme).map(verdict => verdict.keep)
}

function reasons(blocks: HarmonyBlock[], theme: { color: string, dark: boolean } | null) {
  return checkHarmony(blocks, theme).map(verdict => verdict.reason)
}

describe(`checkHarmony 基本`, () => {
  it(`空数组返回空数组`, () => {
    expect(checkHarmony([], lightTheme)).toEqual([])
    expect(checkHarmony([], null)).toEqual([])
  })

  it(`全部合格：全保留，且没有 reason`, () => {
    const blocks = [item(), item({ color: NEUTRAL }), item({ color: THEME_RED })]
    const verdicts = checkHarmony(blocks, lightTheme)
    expect(verdicts).toHaveLength(3)
    expect(verdicts.every(verdict => verdict.keep && verdict.reason === undefined)).toBe(true)
  })

  it(`返回与输入等长、同序`, () => {
    const blocks = [item(), item({ color: CLASH }), item()]
    expect(keeps(blocks, lightTheme)).toEqual([true, false, true])
  })
})

describe(`规则：同一个板块重复`, () => {
  it(`保留第一次，其余丢弃`, () => {
    const blocks = [
      item({ preset: `x` }),
      item({ preset: `y` }),
      item({ preset: `x` }),
      item({ preset: `x` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false, false])
    expect(reasons(blocks, lightTheme)).toEqual([undefined, undefined, `重复使用同一个板块`, `重复使用同一个板块`])
  })

  it(`没有主题时也生效`, () => {
    const blocks = [item({ preset: `x` }), item({ preset: `x` })]
    expect(keeps(blocks, null)).toEqual([true, false])
  })
})

describe(`规则：与主题撞色`, () => {
  it(`clash 的板块丢弃，reason 为「与主题撞色」`, () => {
    const blocks = [item({ color: CLASH }), item({ color: SAME })]
    expect(checkHarmony(blocks, lightTheme)).toEqual([
      { keep: false, reason: `与主题撞色` },
      { keep: true },
    ])
  })

  it(`中性色、同色系都不算撞色`, () => {
    expect(keeps([item({ color: NEUTRAL }), item({ color: SAME })], lightTheme)).toEqual([true, true])
  })

  it(`没有主题时不判撞色`, () => {
    expect(keeps([item({ color: CLASH })], null)).toEqual([true])
  })
})

describe(`规则：互补色板块限量`, () => {
  it(`超过 2 个：保留前 2 个，其余丢弃`, () => {
    const blocks = [
      item({ color: COMPLEMENT }),
      item({ color: SAME }),
      item({ color: COMPLEMENT_2 }),
      item({ color: COMPLEMENT }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, false])
    expect(reasons(blocks, lightTheme)[3]).toBe(`互补色板块过多`)
  })

  it(`恰好 2 个：全保留`, () => {
    const blocks = [item({ color: COMPLEMENT }), item({ color: COMPLEMENT_2 })]
    expect(keeps(blocks, lightTheme)).toEqual([true, true])
  })

  it(`没有主题时不做`, () => {
    const blocks = [item({ color: COMPLEMENT }), item({ color: COMPLEMENT }), item({ color: COMPLEMENT })]
    expect(keeps(blocks, null)).toEqual([true, true, true])
  })

  it(`heading 按种类计数：同一个互补预设重复 5 次全部保留`, () => {
    const blocks = [0, 1, 2, 3, 4].map(() => item({ category: `heading`, preset: `h1`, color: COMPLEMENT }))
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true, true])
  })

  it(`heading、divider、list 的第 3 种互补预设整体被丢弃，前 2 种的重复出现都保留`, () => {
    for (const category of [`heading`, `divider`, `list`]) {
      const blocks = [
        item({ category, preset: `a`, color: COMPLEMENT }),
        item({ category, preset: `b`, color: COMPLEMENT_2 }),
        item({ category, preset: `c`, color: COMPLEMENT }),
        item({ category, preset: `a`, color: COMPLEMENT }),
        item({ category, preset: `c`, color: COMPLEMENT }),
        item({ category, preset: `b`, color: COMPLEMENT_2 }),
        item({ category, preset: `c`, color: COMPLEMENT }),
      ]
      expect(keeps(blocks, lightTheme), category).toEqual([true, true, false, true, false, true, false])
      expect(reasons(blocks, lightTheme)[2], category).toBe(`互补色板块过多`)
      expect(reasons(blocks, lightTheme)[4], category).toBe(`互补色板块过多`)
      expect(reasons(blocks, lightTheme)[6], category).toBe(`互补色板块过多`)
    }
  })

  it(`名额在类别之间共用：先到先得，非互补色的预设不占名额`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1`, color: COMPLEMENT }),
      item({ category: `heading`, preset: `h2`, color: SAME }),
      item({ category: `list`, preset: `l1`, color: COMPLEMENT }),
      item({ category: `card`, preset: `c1`, color: COMPLEMENT }),
      item({ category: `heading`, preset: `h1`, color: COMPLEMENT }),
      item({ category: `list`, preset: `l1`, color: COMPLEMENT }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, false, true, true])
    expect(reasons(blocks, lightTheme)[3]).toBe(`互补色板块过多`)
  })
})

describe(`规则：与主题明暗不一致`, () => {
  it(`浅色主题里的深底板块超过 1 个：保留第 1 个`, () => {
    const blocks = [item({ surface: DARK }), item({ surface: LIGHT }), item({ surface: DARK }), item({ surface: DARK })]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false, false])
    expect(reasons(blocks, lightTheme)[2]).toBe(`与主题明暗不一致的板块过多`)
  })

  it(`深色主题里的浅底板块超过 1 个：保留第 1 个`, () => {
    const blocks = [item({ surface: LIGHT }), item({ surface: DARK }), item({ surface: LIGHT })]
    expect(keeps(blocks, darkTheme)).toEqual([true, true, false])
    expect(reasons(blocks, darkTheme)[2]).toBe(`与主题明暗不一致的板块过多`)
  })

  it(`与主题明暗一致的不受限`, () => {
    const lightBlocks = [item(), item(), item(), item()]
    expect(keeps(lightBlocks, lightTheme)).toEqual([true, true, true, true])
    const darkBlocks = [item({ surface: DARK }), item({ surface: DARK }), item({ surface: DARK })]
    expect(keeps(darkBlocks, darkTheme)).toEqual([true, true, true])
  })

  it(`没有主题时不做`, () => {
    const blocks = [item({ surface: DARK }), item({ surface: DARK })]
    expect(keeps(blocks, null)).toEqual([true, true])
  })

  it(`quote 与 card 都参与：深色主题里的浅底引用、卡片合计超过 1 个才丢`, () => {
    const blocks = [
      item({ category: `quote`, surface: LIGHT }),
      item({ category: `card`, surface: LIGHT }),
      item({ category: `quote`, surface: DARK }),
    ]
    expect(keeps(blocks, darkTheme)).toEqual([true, false, true])
    expect(reasons(blocks, darkTheme)[1]).toBe(`与主题明暗不一致的板块过多`)
  })

  it(`深色主题：heading×5 + divider×3 的浅底全部保留（这三类没有深底变体，不参与明暗规则）`, () => {
    const blocks = [
      ...[0, 1, 2, 3, 4].map(() => item({ category: `heading`, preset: `h1` })),
      ...[0, 1, 2].map(() => item({ category: `divider`, preset: `d1` })),
      ...[0, 1].map(() => item({ category: `list`, preset: `l1` })),
    ]
    expect(keeps(blocks, darkTheme)).toEqual(blocks.map(() => true))
  })

  it(`浅色主题里 heading、list、divider 即使是深底也不受明暗规则限制`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1`, surface: DARK }),
      item({ category: `heading`, preset: `h1`, surface: DARK }),
      item({ category: `list`, preset: `l1`, surface: DARK }),
      item({ category: `divider`, preset: `d1`, surface: DARK }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true])
  })

  it(`不参与明暗规则的类别不占 quote、card 的名额`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1`, surface: DARK }),
      item({ category: `quote`, surface: DARK }),
      item({ category: `card`, surface: DARK }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false])
  })
})

describe(`规则：quote、card 同一个板块只用一次，heading、divider、list 允许重复`, () => {
  it(`quote、card：重复只保留第一次`, () => {
    for (const category of [`quote`, `card`]) {
      const blocks = [
        item({ category, preset: `x` }),
        item({ category, preset: `x` }),
        item({ category, preset: `x` }),
      ]
      expect(keeps(blocks, lightTheme)).toEqual([true, false, false])
      expect(reasons(blocks, lightTheme)[1]).toBe(`重复使用同一个板块`)
    }
  })

  it(`list：同一个预设重复全部保留`, () => {
    const blocks = [0, 1, 2, 3].map(() => item({ category: `list`, preset: `l1` }))
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true])
  })

  it(`heading：同一个预设出现 5 次全部保留`, () => {
    const blocks = [0, 1, 2, 3, 4].map(() => item({ category: `heading`, preset: `h1` }))
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true, true])
    expect(keeps(blocks, null)).toEqual([true, true, true, true, true])
  })

  it(`divider：同一个预设出现 5 次全部保留`, () => {
    const blocks = [0, 1, 2, 3, 4].map(() => item({ category: `divider`, preset: `d1` }))
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true, true])
  })

  it(`不同类别之间的预设互不影响`, () => {
    const blocks = [item({ category: `quote`, preset: `x` }), item({ category: `card`, preset: `y` })]
    expect(keeps(blocks, lightTheme)).toEqual([true, true])
  })
})

describe(`规则：heading、divider 的种类上限`, () => {
  it(`heading 第 3 种被丢，其重复出现也被丢；前 2 种的所有出现都保留`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
      item({ category: `heading`, preset: `h3` }),
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h3` }),
      item({ category: `heading`, preset: `h2` }),
      item({ category: `heading`, preset: `h4` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false, true, false, true, false])
    expect(reasons(blocks, lightTheme)[2]).toBe(`标题类板块种类过多`)
    expect(reasons(blocks, lightTheme)[4]).toBe(`标题类板块种类过多`)
    expect(reasons(blocks, lightTheme)[6]).toBe(`标题类板块种类过多`)
  })

  it(`divider 同理，reason 是「分隔线种类过多」`, () => {
    const blocks = [
      item({ category: `divider`, preset: `d1` }),
      item({ category: `divider`, preset: `d2` }),
      item({ category: `divider`, preset: `d3` }),
      item({ category: `divider`, preset: `d1` }),
      item({ category: `divider`, preset: `d3` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false, true, false])
    expect(reasons(blocks, lightTheme)[2]).toBe(`分隔线种类过多`)
    expect(reasons(blocks, lightTheme)[4]).toBe(`分隔线种类过多`)
  })

  it(`heading 与 divider 各自计数，互不占名额`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
      item({ category: `divider`, preset: `d1` }),
      item({ category: `divider`, preset: `d2` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true])
  })

  it(`list 不设种类上限`, () => {
    const blocks = [1, 2, 3, 4].map(n => item({ category: `list`, preset: `l${n}` }))
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true, true])
  })

  it(`quote、card 不受种类上限`, () => {
    const blocks = [
      item({ category: `quote`, preset: `q1` }),
      item({ category: `quote`, preset: `q2` }),
      item({ category: `quote`, preset: `q3` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, true])
  })

  it(`没有主题时也生效`, () => {
    const blocks = [
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
      item({ category: `heading`, preset: `h3` }),
    ]
    expect(keeps(blocks, null)).toEqual([true, true, false])
  })
})

describe(`规则之间的先后关系`, () => {
  it(`重复先于撞色：重复又撞色的块 reason 是重复`, () => {
    const blocks = [item({ preset: `x`, color: SAME }), item({ preset: `x`, color: CLASH })]
    expect(reasons(blocks, lightTheme)).toEqual([undefined, `重复使用同一个板块`])
  })

  it(`撞色先于互补：撞色的块不占互补名额，也不占别的名额`, () => {
    const blocks = [
      item({ color: CLASH }),
      item({ color: COMPLEMENT }),
      item({ color: COMPLEMENT_2 }),
      item({ color: COMPLEMENT }),
    ]
    // 撞色块被丢，之后互补 3 个里保留前 2 个
    expect(keeps(blocks, lightTheme)).toEqual([false, true, true, false])
    expect(reasons(blocks, lightTheme)).toEqual([`与主题撞色`, undefined, undefined, `互补色板块过多`])
  })

  it(`被重复规则丢弃的块不占互补名额`, () => {
    const blocks = [
      item({ preset: `a`, color: COMPLEMENT }),
      item({ preset: `a`, color: COMPLEMENT }),
      item({ preset: `b`, color: COMPLEMENT }),
      item({ preset: `c`, color: COMPLEMENT }),
    ]
    // 第 2 个是重复，被丢；互补计数只算 a、b、c，所以 c 被丢
    expect(keeps(blocks, lightTheme)).toEqual([true, false, true, false])
    expect(reasons(blocks, lightTheme)).toEqual([undefined, `重复使用同一个板块`, undefined, `互补色板块过多`])
  })

  it(`被互补规则丢弃的块不占明暗名额`, () => {
    const blocks = [
      item({ color: COMPLEMENT }),
      item({ color: COMPLEMENT_2 }),
      // 互补第 3 个，同时是深底：先被互补规则丢弃
      item({ color: COMPLEMENT, surface: DARK }),
      // 这是浅色主题里的第 1 个深底板块，因为前一个已出局，所以保留
      item({ color: SAME, surface: DARK }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, true, false, true])
    expect(reasons(blocks, lightTheme)[2]).toBe(`互补色板块过多`)
  })

  it(`被明暗规则丢弃的 card 不影响 heading 的种类计数`, () => {
    const blocks = [
      item({ category: `card`, surface: DARK }),
      item({ category: `card`, surface: DARK }),
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, false, true, true])
  })

  it(`没有主题：只做重复和种类上限`, () => {
    const blocks = [
      item({ preset: `x`, category: `quote`, color: CLASH, surface: DARK }),
      item({ preset: `x`, category: `quote` }),
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
      item({ category: `heading`, preset: `h3` }),
    ]
    expect(keeps(blocks, null)).toEqual([true, false, true, true, false])
    expect(reasons(blocks, null)).toEqual([undefined, `重复使用同一个板块`, undefined, undefined, `标题类板块种类过多`])
  })

  it(`被重复规则丢弃的 quote 不影响 heading 的种类计数`, () => {
    const blocks = [
      item({ category: `quote`, preset: `x` }),
      item({ category: `quote`, preset: `x` }),
      item({ category: `heading`, preset: `h1` }),
      item({ category: `heading`, preset: `h2` }),
    ]
    expect(keeps(blocks, lightTheme)).toEqual([true, false, true, true])
  })

  it(`不修改输入`, () => {
    const blocks = [item({ preset: `x` }), item({ preset: `x` })]
    const snapshot = JSON.stringify(blocks)
    checkHarmony(blocks, lightTheme)
    expect(JSON.stringify(blocks)).toBe(snapshot)
  })
})
