import { describe, expect, it } from 'vitest'
import {
  colorRelation,
  colorTags,
  HUE_NAMES,
  hueName,
  isDarkSurface,
  isNeutral,
  lightnessOf,
  parseColor,
  toHsl,
  vividnessOf,
  warmthOf,
} from '@/utils/ai/layout-tags/color'

describe(`parseColor`, () => {
  it(`支持 #rrggbb 和 #rgb，大小写不敏感`, () => {
    expect(parseColor(`#ff8000`)).toEqual({ r: 255, g: 128, b: 0 })
    expect(parseColor(`#FF8000`)).toEqual({ r: 255, g: 128, b: 0 })
    expect(parseColor(`#f80`)).toEqual({ r: 255, g: 136, b: 0 })
    expect(parseColor(`#ABC`)).toEqual({ r: 170, g: 187, b: 204 })
  })

  it(`非法输入返回 null`, () => {
    for (const bad of [``, `ff8000`, `#ff80`, `#ff80001`, `#gg0000`, `red`, `rgb(1,2,3)`, `#ff8000aa`])
      expect(parseColor(bad)).toBeNull()
  })
})

describe(`toHsl`, () => {
  it(`纯色的色相、饱和度、明度`, () => {
    expect(toHsl(`#ff0000`)).toEqual({ h: 0, s: 1, l: 0.5 })
    const green = toHsl(`#00ff00`)!
    expect(green.h).toBeCloseTo(120, 5)
    const blue = toHsl(`#0000ff`)!
    expect(blue.h).toBeCloseTo(240, 5)
  })

  it(`灰色饱和度为 0，黑白明度为 0 和 1`, () => {
    expect(toHsl(`#808080`)!.s).toBe(0)
    expect(toHsl(`#000`)).toEqual({ h: 0, s: 0, l: 0 })
    expect(toHsl(`#ffffff`)).toEqual({ h: 0, s: 0, l: 1 })
  })

  it(`色相落在 0 到 360 之间（含紫红一侧）`, () => {
    const h = toHsl(`#ff0040`)!.h
    expect(h).toBeGreaterThanOrEqual(0)
    expect(h).toBeLessThan(360)
    expect(h).toBeGreaterThan(340)
  })

  it(`解析失败返回 null`, () => {
    expect(toHsl(`nope`)).toBeNull()
  })
})

describe(`isNeutral`, () => {
  it(`低饱和、过暗、过亮都算中性`, () => {
    expect(isNeutral({ h: 200, s: 0.17, l: 0.5 })).toBe(true)
    expect(isNeutral({ h: 200, s: 0.5, l: 0.11 })).toBe(true)
    expect(isNeutral({ h: 200, s: 0.5, l: 0.93 })).toBe(true)
  })

  it(`边界值不算中性`, () => {
    expect(isNeutral({ h: 200, s: 0.18, l: 0.5 })).toBe(false)
    expect(isNeutral({ h: 200, s: 0.5, l: 0.12 })).toBe(false)
    expect(isNeutral({ h: 200, s: 0.5, l: 0.92 })).toBe(false)
  })
})

describe(`hueName`, () => {
  it(`词表是固定的九个名字`, () => {
    expect([...HUE_NAMES]).toEqual([`红`, `橙`, `黄`, `绿`, `青`, `蓝`, `紫`, `粉`, `中性`])
  })

  it(`各色相分区`, () => {
    expect(hueName(`#e02020`)).toBe(`红`)
    expect(hueName(`#e07020`)).toBe(`橙`) // 约 25°
    expect(hueName(`#e0d020`)).toBe(`黄`) // 约 55°
    expect(hueName(`#20c040`)).toBe(`绿`) // 约 135°
    expect(hueName(`#20d0c0`)).toBe(`青`) // 约 174°
    expect(hueName(`#2060e0`)).toBe(`蓝`) // 约 220°
    expect(hueName(`#8040e0`)).toBe(`紫`) // 约 266°
    expect(hueName(`#e040a0`)).toBe(`粉`) // 约 322°
  })

  it(`红色跨越 345° 与 0° 两侧`, () => {
    expect(hueName(`#ff0020`)).toBe(`红`) // 约 350°
    expect(hueName(`#ff0000`)).toBe(`红`)
  })

  it(`灰、近黑、近白与解析失败都叫中性`, () => {
    expect(hueName(`#888888`)).toBe(`中性`)
    expect(hueName(`#0a0a14`)).toBe(`中性`)
    expect(hueName(`#fafaff`)).toBe(`中性`)
    expect(hueName(`bad`)).toBe(`中性`)
  })
})

describe(`colorRelation`, () => {
  it(`任一为中性（含解析失败）：neutral`, () => {
    expect(colorRelation(`#888888`, `#e02020`)).toBe(`neutral`)
    expect(colorRelation(`#e02020`, `#ffffff`)).toBe(`neutral`)
    expect(colorRelation(`bad`, `#e02020`)).toBe(`neutral`)
  })

  it(`色相差不超过 50°：same`, () => {
    expect(colorRelation(`#e02020`, `#e02020`)).toBe(`same`)
    // 0° 与 40°
    expect(colorRelation(`#ff0000`, `#ffaa00`)).toBe(`same`)
  })

  it(`色相差取环上最小角度（348° 与 10° 只差 22°）`, () => {
    expect(colorRelation(`#ff0033`, `#ff2b00`)).toBe(`same`)
  })

  it(`色相差不小于 150°：complement`, () => {
    // 0° 与 180°
    expect(colorRelation(`#ff0000`, `#00ffff`)).toBe(`complement`)
    // 0° 与 240°：环上差 120°，属于撞色，不是互补
    expect(colorRelation(`#ff0000`, `#0000ff`)).toBe(`clash`)
  })

  it(`50° 到 150° 之间：clash`, () => {
    // 0° 与 120°
    expect(colorRelation(`#ff0000`, `#00ff00`)).toBe(`clash`)
    // 0° 与 90° 左右
    expect(colorRelation(`#ff0000`, `#80ff00`)).toBe(`clash`)
  })

  it(`关系对称`, () => {
    expect(colorRelation(`#00ffff`, `#ff0000`)).toBe(`complement`)
    expect(colorRelation(`#00ff00`, `#ff0000`)).toBe(`clash`)
  })
})

describe(`isDarkSurface`, () => {
  it(`明度低于 0.25 算深底`, () => {
    expect(isDarkSurface(`#000000`)).toBe(true)
    expect(isDarkSurface(`#101820`)).toBe(true)
    expect(isDarkSurface(`#ffffff`)).toBe(false)
    expect(isDarkSurface(`#808080`)).toBe(false)
  })

  it(`明度刚好 0.25 不算深底`, () => {
    // l = 0.25 → 灰度 64
    expect(isDarkSurface(`#404040`)).toBe(false)
    expect(isDarkSurface(`#3f3f3f`)).toBe(true)
  })

  it(`解析失败返回 false`, () => {
    expect(isDarkSurface(`bad`)).toBe(false)
  })
})

describe(`warmthOf`, () => {
  it(`红、橙、黄、粉算暖`, () => {
    expect(warmthOf(`#e02020`)).toBe(`暖`)
    expect(warmthOf(`#ff8000`)).toBe(`暖`)
    expect(warmthOf(`#ffd000`)).toBe(`暖`)
    expect(warmthOf(`#ff40c0`)).toBe(`暖`)
  })

  it(`青、蓝、紫算冷`, () => {
    expect(warmthOf(`#00c8c8`)).toBe(`冷`)
    expect(warmthOf(`#2060e0`)).toBe(`冷`)
    expect(warmthOf(`#8040e0`)).toBe(`冷`)
  })

  it(`绿在公众号配色里偏中性，按中性色算（和色相名「绿」一致）`, () => {
    expect(hueName(`#20a040`)).toBe(`绿`)
    expect(warmthOf(`#20a040`)).toBe(`中性色`)
  })

  it(`中性（低饱和、过暗、过亮）和解析失败都是中性色`, () => {
    expect(warmthOf(`#808080`)).toBe(`中性色`)
    expect(warmthOf(`#101010`)).toBe(`中性色`)
    expect(warmthOf(`#fefefe`)).toBe(`中性色`)
    expect(warmthOf(`bad`)).toBe(`中性色`)
  })
})

describe(`lightnessOf`, () => {
  it(`明度低于 0.25 深色，高于 0.75 浅色，其余中间调`, () => {
    expect(lightnessOf(`#101820`)).toBe(`深色`)
    expect(lightnessOf(`#f5f0e6`)).toBe(`浅色`)
    expect(lightnessOf(`#e02020`)).toBe(`中间调`)
  })

  it(`边界值（0.25、0.75）算中间调`, () => {
    expect(lightnessOf(`#404040`)).toBe(`中间调`)
    expect(lightnessOf(`#3f3f3f`)).toBe(`深色`)
    expect(lightnessOf(`#bfbfbf`)).toBe(`中间调`)
    expect(lightnessOf(`#c0c0c0`)).toBe(`浅色`)
  })

  it(`解析失败按中间调`, () => {
    expect(lightnessOf(`bad`)).toBe(`中间调`)
  })
})

describe(`vividnessOf`, () => {
  it(`饱和度 ≥0.6 鲜明，≥0.3 柔和，其余灰调`, () => {
    expect(vividnessOf(`#ff0000`)).toBe(`鲜明`)
    // s = 0.3、l = 0.5：RGB 差 = 0.3
    expect(vividnessOf(`#a65959`)).toBe(`柔和`)
    // s = 0.25：有色相但偏灰
    expect(vividnessOf(`#a06060`)).toBe(`灰调`)
  })

  it(`中性色一律灰调，哪怕饱和度很高`, () => {
    expect(vividnessOf(`#000000`)).toBe(`灰调`)
    expect(vividnessOf(`#ffffff`)).toBe(`灰调`)
    // 明度 < 0.12 的深蓝，饱和度高但算中性
    expect(vividnessOf(`#000a33`)).toBe(`灰调`)
  })

  it(`解析失败是灰调`, () => {
    expect(vividnessOf(`bad`)).toBe(`灰调`)
  })
})

describe(`colorTags`, () => {
  it(`同时给出色相名、冷暖、明度、鲜明度`, () => {
    expect(colorTags(`#e02020`)).toEqual({ hue: `红`, warmth: `暖`, lightness: `中间调`, vividness: `鲜明` })
    expect(colorTags(`#2a4a7a`)).toEqual({ hue: `蓝`, warmth: `冷`, lightness: `中间调`, vividness: `柔和` })
  })

  it(`解析失败返回安全值`, () => {
    expect(colorTags(`bad`)).toEqual({ hue: `中性`, warmth: `中性色`, lightness: `中间调`, vividness: `灰调` })
  })
})
