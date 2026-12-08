import type { BlockEntry, ThemeEntry } from '@/utils/ai/layout-tags/select'
import type { BlockTags, LayoutProfile, ThemeTags } from '@/utils/ai/layout-tags/vocabulary'
import { describe, expect, it } from 'vitest'
import { vividnessOf, warmthOf } from '@/utils/ai/layout-tags/color'
import { DEFAULT_BLOCK_LIMITS, idf, scoreTheme, selectBlocks, selectTheme } from '@/utils/ai/layout-tags/select'

// 内联小夹具：不依赖真实标签数据

const BLANK: Omit<ThemeTags, `dark`> = { genre: [], topic: [], tone: [], mood: [], density: `适中`, looks: [] }

function themeTags(partial: Partial<ThemeTags>): ThemeTags {
  return { ...BLANK, ...partial }
}

function theme(id: string, color: string, partial: Partial<ThemeTags>): ThemeEntry {
  return { id, color, tags: themeTags(partial) }
}

function profile(partial: Partial<LayoutProfile> = {}): LayoutProfile {
  return { genre: [], topic: [], tone: [], mood: [], density: `适中`, ...partial }
}

function blockTags(partial: Partial<BlockTags>): BlockTags {
  return { ...BLANK, roles: [`金句`], ...partial }
}

function block(id: string, category: string, color: string, partial: Partial<BlockTags> = {}, surface = `#ffffff`): BlockEntry {
  return { id, category, color, surface, tags: blockTags(partial) }
}

const BLUE = `#2060e0`
const ORANGE = `#e07030`
const RED = `#e02020`
const GREEN = `#20c040`
// 与 BLUE 互补，但饱和度低、偏暖：和蓝色主题没有任何共同点
const MUTED_ORANGE = `#b08060`
const DARK_SURFACE = `#101820`

const tech = theme(`tech`, BLUE, { genre: [`教程指南`, `技术方案`], topic: [`科技互联网`, `人工智能`], tone: [`专业`, `科技感`, `理性`], mood: [`好奇`], density: `紧凑`, looks: [`直角`, `网格`] })
const warm = theme(`warm`, ORANGE, { genre: [`情感散文`, `生活方式`], topic: [`家居生活`, `旅行`], tone: [`温暖`, `治愈`, `柔美`], mood: [`温馨`, `平静`], density: `疏朗`, looks: [`圆角`, `纸感`, `大留白`] })
const festival = theme(`festival`, RED, { genre: [`节日节令`, `活动营销`], topic: [`电商零售`], tone: [`热烈`, `活泼`], mood: [`欢快`], density: `紧凑`, looks: [`色块`, `大字号`] })
const night = theme(`night`, `#4080ff`, { genre: [`教程指南`, `技术方案`], topic: [`科技互联网`, `游戏电竞`], tone: [`科技感`, `先锋`], mood: [`激昂`], density: `紧凑`, looks: [`终端`, `网格`], dark: true })
const themes = [night, tech, warm, festival]

// 四个主题里，只有一个主题含有的标签，逆文档频率都是 ln(1 + 4/1)
const LN5 = Math.log(5)

describe(`idf`, () => {
  it(`出现在越多条目上的标签，权重越低`, () => {
    expect(idf(`教程指南`, themes)).toBeCloseTo(Math.log(1 + 4 / 2))
    expect(idf(`情感散文`, themes)).toBeCloseTo(LN5)
    expect(idf(`教程指南`, themes)).toBeLessThan(idf(`情感散文`, themes))
  })

  it(`没有条目含该标签时按 1 个算，不除以零`, () => {
    expect(idf(`国潮`, themes)).toBeCloseTo(LN5)
  })
})

describe(`scoreTheme`, () => {
  it(`各维度系数：文章类型 3、话题 3、气质 2、情绪 1.5、密度 1，乘逆文档频率`, () => {
    expect(scoreTheme(profile({ genre: [`情感散文`] }), warm, themes)).toBeCloseTo(3 * LN5)
    expect(scoreTheme(profile({ topic: [`家居生活`] }), warm, themes)).toBeCloseTo(3 * LN5)
    expect(scoreTheme(profile({ tone: [`治愈`] }), warm, themes)).toBeCloseTo(2 * LN5)
    expect(scoreTheme(profile({ mood: [`温馨`] }), warm, themes)).toBeCloseTo(1.5 * LN5)
    expect(scoreTheme(profile({ density: `疏朗` }), warm, themes)).toBeCloseTo(1 * LN5)
  })

  it(`没有命中任何标签是 0 分，多个命中累加`, () => {
    expect(scoreTheme(profile({ genre: [`观点评论`] }), warm, themes)).toBe(0)
    expect(scoreTheme(profile({ genre: [`情感散文`, `生活方式`], tone: [`治愈`] }), warm, themes)).toBeCloseTo((3 + 3 + 2) * LN5)
  })

  it(`通用标签被逆文档频率压低：同一个维度里，多主题共有的词不如独有的词`, () => {
    const shared = scoreTheme(profile({ genre: [`教程指南`] }), tech, themes)
    const unique = scoreTheme(profile({ genre: [`情感散文`] }), warm, themes)
    expect(shared).toBeLessThan(unique)
  })

  it(`画像里重复的词只算一次`, () => {
    const once = scoreTheme(profile({ genre: [`情感散文`] }), warm, themes)
    expect(scoreTheme(profile({ genre: [`情感散文`, `情感散文`] }), warm, themes)).toBeCloseTo(once)
  })

  it(`画像有冷暖且与主题色一致，加 1.5；不一致不加；画像没有冷暖不加`, () => {
    expect(warmthOf(ORANGE)).toBe(`暖`)
    const base = scoreTheme(profile({ genre: [`情感散文`] }), warm, themes)
    expect(scoreTheme(profile({ genre: [`情感散文`], warmth: `暖` }), warm, themes) - base).toBeCloseTo(1.5)
    expect(scoreTheme(profile({ genre: [`情感散文`], warmth: `冷` }), warm, themes) - base).toBeCloseTo(0)
    expect(scoreTheme(profile({ warmth: `冷` }), tech, themes)).toBeCloseTo(1.5)
  })

  it(`鲜明度一致加 1`, () => {
    expect(vividnessOf(ORANGE)).toBe(`鲜明`)
    expect(scoreTheme(profile({ vividness: `鲜明` }), warm, themes)).toBeCloseTo(1)
    expect(scoreTheme(profile({ vividness: `灰调` }), warm, themes)).toBe(0)
  })

  it(`深色主题：画像没要深色时得分是 -Infinity，不论标签多匹配`, () => {
    expect(scoreTheme(profile({ genre: [`教程指南`, `技术方案`], tone: [`科技感`] }), night, themes)).toBe(Number.NEGATIVE_INFINITY)
    expect(scoreTheme(profile({ scheme: `浅色`, genre: [`教程指南`] }), night, themes)).toBe(Number.NEGATIVE_INFINITY)
  })

  it(`画像要深色时深色主题参与排名并加 3`, () => {
    const withScheme = scoreTheme(profile({ scheme: `深色`, genre: [`技术方案`] }), night, themes)
    expect(Number.isFinite(withScheme)).toBe(true)
    expect(withScheme).toBeCloseTo(3 + 3 * idf(`技术方案`, themes))
  })

  it(`画像要深色，浅色主题不加分也不排除`, () => {
    const light = scoreTheme(profile({ scheme: `深色`, genre: [`情感散文`] }), warm, themes)
    expect(light).toBeCloseTo(3 * LN5)
  })
})

describe(`selectTheme`, () => {
  const tutorial = profile({ genre: [`教程指南`, `技术方案`], topic: [`科技互联网`], tone: [`专业`, `科技感`], mood: [`好奇`], density: `紧凑`, warmth: `冷` })

  it(`取得分最高的主题，并列出命中的标签`, () => {
    const choice = selectTheme(tutorial, themes)
    expect(choice.theme.id).toBe(`tech`)
    expect(choice.score).toBeGreaterThan(0)
    expect(choice.score).toBeCloseTo(scoreTheme(tutorial, tech, themes))
    expect(choice.matched.slice(0, 7)).toEqual([`教程指南`, `技术方案`, `科技互联网`, `专业`, `科技感`, `好奇`, `紧凑`])
  })

  it(`深色主题没被要求时不会胜出，哪怕标签更匹配；要求深色后才可能胜出`, () => {
    const nightFirst = profile({ genre: [`技术方案`], topic: [`游戏电竞`], tone: [`先锋`], mood: [`激昂`] })
    expect(selectTheme(nightFirst, themes).theme.id).not.toBe(`night`)
    const choice = selectTheme({ ...nightFirst, scheme: `深色` }, themes)
    expect(choice.theme.id).toBe(`night`)
    expect(choice.matched).toContain(`深色`)
  })

  it(`得分并列时取输入里靠前的`, () => {
    const a = theme(`a`, BLUE, { genre: [`教程指南`] })
    const b = theme(`b`, BLUE, { genre: [`教程指南`] })
    expect(selectTheme(profile({ genre: [`教程指南`] }), [a, b]).theme.id).toBe(`a`)
    expect(selectTheme(profile({ genre: [`教程指南`] }), [b, a]).theme.id).toBe(`b`)
  })

  it(`全部 0 分时取输入里第一个非深色主题，没有命中标签`, () => {
    const choice = selectTheme(profile({ genre: [`观点评论`] }), themes)
    expect(choice.theme.id).toBe(`tech`)
    expect(choice.score).toBe(0)
    expect(choice.matched).toEqual([])
  })

  it(`冷暖、鲜明度命中也写进命中列表`, () => {
    const choice = selectTheme(profile({ genre: [`情感散文`], warmth: `暖`, vividness: `鲜明` }), themes)
    expect(choice.theme.id).toBe(`warm`)
    expect(choice.matched).toEqual([`情感散文`, `偏暖`, `色彩鲜明`])
  })

  it(`只有深色主题时退而求其次取第一个，不抛错`, () => {
    expect(selectTheme(profile(), [night]).theme.id).toBe(`night`)
  })
})

describe(`selectBlocks`, () => {
  const quoteProfile = profile({ genre: [`教程指南`], tone: [`专业`], density: `紧凑`, warmth: undefined })

  function ids(result: ReturnType<typeof selectBlocks>, category: string) {
    return result[category].map(item => item.id)
  }

  it(`与主题撞色的板块被排除，哪怕标签完全匹配`, () => {
    const result = selectBlocks(quoteProfile, tech, [
      block(`q-green`, `quote`, GREEN, { genre: [`教程指南`], tone: [`专业`], density: `紧凑` }),
      block(`q-blue`, `quote`, BLUE),
    ])
    expect(ids(result, `quote`)).toEqual([`q-blue`])
  })

  it(`浅色主题下，深底引用、卡片被排除；深色主题下浅底被排除`, () => {
    const quotes = [
      block(`light-1`, `quote`, BLUE),
      block(`light-2`, `quote`, `#3070e0`),
      block(`dark-1`, `quote`, BLUE, {}, DARK_SURFACE),
      block(`dark-2`, `quote`, `#3070e0`, {}, DARK_SURFACE),
    ]
    expect(ids(selectBlocks(quoteProfile, tech, quotes), `quote`).sort()).toEqual([`light-1`, `light-2`])
    expect(ids(selectBlocks(quoteProfile, night, quotes), `quote`).sort()).toEqual([`dark-1`, `dark-2`])
  })

  it(`明暗排除只管引用、卡片：标题、列表、分隔线不受影响`, () => {
    const result = selectBlocks(quoteProfile, night, [
      block(`h-1`, `heading`, BLUE),
      block(`h-2`, `heading`, `#3070e0`),
    ])
    expect(ids(result, `heading`).sort()).toEqual([`h-1`, `h-2`])
  })

  it(`排除明暗后不足 2 个就放宽明暗，但不放宽撞色`, () => {
    const result = selectBlocks(quoteProfile, tech, [
      block(`light`, `quote`, BLUE),
      block(`dark`, `quote`, BLUE, {}, DARK_SURFACE),
      block(`dark-green`, `quote`, GREEN, {}, DARK_SURFACE),
    ])
    expect(ids(result, `quote`).sort()).toEqual([`dark`, `light`])
  })

  it(`按得分降序，得分相同保持输入顺序`, () => {
    const result = selectBlocks(quoteProfile, tech, [
      block(`plain-1`, `quote`, BLUE),
      block(`match`, `quote`, BLUE, { genre: [`教程指南`], tone: [`专业`] }),
      block(`plain-2`, `quote`, BLUE),
    ])
    expect(ids(result, `quote`)).toEqual([`match`, `plain-1`, `plain-2`])
    expect(result.quote[0].score).toBeGreaterThan(result.quote[1].score)
  })

  it(`画像权重：文章类型 3、话题 2、气质 2、情绪 1、密度 1，乘类别池内的逆文档频率`, () => {
    // 池里两个板块：被测的 target 独有每个标签，idf 都是 ln(1 + 2/1)
    const ln3 = Math.log(3)
    const targetScore = (p: Partial<LayoutProfile>, tags: Partial<BlockTags>) => {
      const entry = block(`target`, `quote`, BLUE, tags)
      const filler = block(`filler`, `quote`, BLUE)
      return selectBlocks(profile({ density: `疏朗`, ...p }), tech, [entry, filler]).quote.find(item => item.id === `target`)!.score
    }
    const none = targetScore({}, {})
    expect(targetScore({ genre: [`情感散文`] }, { genre: [`情感散文`] }) - none).toBeCloseTo(3 * ln3)
    expect(targetScore({ topic: [`旅行`] }, { topic: [`旅行`] }) - none).toBeCloseTo(2 * ln3)
    expect(targetScore({ tone: [`温暖`] }, { tone: [`温暖`] }) - none).toBeCloseTo(2 * ln3)
    expect(targetScore({ mood: [`平静`] }, { mood: [`平静`] }) - none).toBeCloseTo(1 * ln3)
    // 紧凑同时命中画像（1）和主题（1）
    expect(targetScore({ density: `紧凑` }, { density: `紧凑` }) - none).toBeCloseTo(2 * ln3)
    // 画像没提到的标签不加分
    expect(targetScore({}, { genre: [`情感散文`], topic: [`旅行`] }) - none).toBeCloseTo(0)
  })

  it(`与主题的适配：气质重合、视觉特征重合各自加分，重合越多越靠前`, () => {
    const result = selectBlocks(profile(), tech, [
      block(`none`, `quote`, BLUE),
      block(`look`, `quote`, BLUE, { looks: [`网格`] }),
      block(`tone`, `quote`, BLUE, { tone: [`专业`] }),
      block(`both`, `quote`, BLUE, { tone: [`专业`], looks: [`网格`, `直角`] }),
    ])
    expect(ids(result, `quote`)).toEqual([`both`, `tone`, `look`, `none`])
  })

  it(`颜色：与主题同色系 > 中性 > 互补；互补且无其它共同点的 0 分板块不补位`, () => {
    const result = selectBlocks(profile(), tech, [
      block(`complement`, `quote`, ORANGE),
      block(`neutral`, `quote`, `#333333`),
      block(`same`, `quote`, `#3070e0`),
      block(`zero`, `quote`, MUTED_ORANGE, { density: `疏朗` }),
    ])
    expect(ids(result, `quote`).slice(0, 2)).toEqual([`same`, `neutral`])
    expect(ids(result, `quote`)).not.toContain(`zero`)
    expect(result.quote.every(item => item.score > 0)).toBe(true)
  })

  it(`冷暖优先跟画像，画像没有才跟主题（加 3 分）`, () => {
    const entries = [
      block(`cool`, `quote`, `#3070e0`),
      block(`hot`, `quote`, RED),
    ]
    const scoreOf = (p: LayoutProfile, id: string) => selectBlocks(p, warm, entries).quote.find(item => item.id === id)?.score
    // 主题 warm 偏暖：没有画像冷暖时，暖色板块比冷色多 3 分（再加色相关系的差别）
    const noWarmth = scoreOf(profile(), `hot`)!
    const cold = scoreOf(profile({ warmth: `冷` }), `hot`)
    expect(noWarmth - (cold ?? 0)).toBeCloseTo(3)
  })

  it(`鲜明度加 1.5，优先跟画像`, () => {
    const entries = [block(`vivid`, `quote`, RED), block(`soft`, `quote`, `#c0807a`)]
    const scoreOf = (p: LayoutProfile, id: string) => selectBlocks(p, festival, entries).quote.find(item => item.id === id)!.score
    expect(scoreOf(profile({ vividness: `柔和` }), `soft`) - scoreOf(profile({ vividness: `鲜明` }), `soft`)).toBeCloseTo(1.5)
    // 没有画像鲜明度时跟主题（festival 红色鲜明）
    expect(scoreOf(profile(), `vivid`) - scoreOf(profile({ vividness: `柔和` }), `vivid`)).toBeCloseTo(1.5)
  })

  it(`按类别上限截取，类别互不影响，返回色相名`, () => {
    const many = Array.from({ length: 8 }, (_, index) => block(`q-${index}`, `quote`, BLUE))
    const dividers = [block(`d-1`, `divider`, BLUE), block(`d-2`, `divider`, BLUE)]
    const result = selectBlocks(profile(), tech, [...many, ...dividers])
    expect(result.quote).toHaveLength(DEFAULT_BLOCK_LIMITS.quote)
    expect(ids(result, `quote`)).toEqual(many.slice(0, DEFAULT_BLOCK_LIMITS.quote).map(item => item.id))
    expect(result.divider).toHaveLength(2)
    expect(result.quote[0].hue).toBe(`蓝`)
    expect(selectBlocks(profile(), tech, many, { quote: 2 }).quote).toHaveLength(2)
  })

  it(`类别排除后只剩不足 3 个时按实际数量返回，不补位`, () => {
    const result = selectBlocks(profile(), tech, [block(`d-1`, `divider`, BLUE), block(`d-green`, `divider`, GREEN)])
    expect(ids(result, `divider`)).toEqual([`d-1`])
  })

  it(`不再做色相多样化：候选全是同一色相也照样保留`, () => {
    const blues = Array.from({ length: 5 }, (_, index) => block(`b-${index}`, `heading`, BLUE))
    expect(selectBlocks(profile(), tech, blues).heading).toHaveLength(5)
  })

  it(`保留板块原有字段`, () => {
    const result = selectBlocks(profile(), tech, [block(`q`, `quote`, BLUE)])
    expect(result.quote[0]).toMatchObject({ id: `q`, category: `quote`, color: BLUE, surface: `#ffffff` })
  })
})
