import type { LayoutProfile } from '@/utils/ai/layout-tags/vocabulary'
import { describe, expect, it } from 'vitest'
import { buildCandidates } from '@/utils/ai/layout-tags/candidates'
import { colorRelation, hueName, isDarkSurface } from '@/utils/ai/layout-tags/color'

// 离线选择测试：用真实标签数据，对五个典型画像核对「先定主题再配板块」的结果。
// 实际选出的主题和各类前 3 个候选会打印出来，供人工看是否顺眼。

const DARK_THEMES = [`blueprint`, `terminal`, `neon`]
const CATEGORIES = [`heading`, `quote`, `list`, `card`, `divider`]

const SCENARIOS: Record<string, LayoutProfile> = {
  技术教程: { genre: [`教程指南`, `技术方案`], topic: [`科技互联网`, `人工智能`], tone: [`专业`, `科技感`], mood: [`好奇`], density: `紧凑`, warmth: `冷` },
  情感散文: { genre: [`情感散文`, `生活方式`], topic: [`家居生活`, `旅行`], tone: [`温暖`, `治愈`], mood: [`平静`], density: `疏朗`, warmth: `暖`, vividness: `柔和` },
  节日活动: { genre: [`节日节令`, `活动营销`], topic: [`电商零售`], tone: [`热烈`, `活泼`], mood: [`欢快`], density: `紧凑`, warmth: `暖`, vividness: `鲜明` },
  产品发布: { genre: [`产品发布`, `新闻资讯`], topic: [`科技互联网`], tone: [`专业`, `锐利`], mood: [`激昂`], density: `适中` },
  人物访谈: { genre: [`人物访谈`, `品牌故事`], topic: [`艺术设计`, `时尚美妆`], tone: [`精致`, `文艺`], mood: [`平静`], density: `疏朗` },
}

const results = Object.fromEntries(Object.entries(SCENARIOS).map(([name, profile]) => [name, buildCandidates(profile)]))

function report(name: string) {
  const candidates = results[name]
  const lines = [
    `【${name}】主题 ${candidates.themeId}（${hueName(candidates.theme.entry.color)} ${candidates.theme.entry.color}；${candidates.theme.reason}；得分 ${candidates.theme.score.toFixed(2)}）`,
    ...CATEGORIES.map((category) => {
      const top = (candidates.blocks[category] ?? []).slice(0, 3).map(block => `${block.id}(${block.hue}/${colorRelation(block.color, candidates.theme.entry.color)},${block.score.toFixed(1)})`)
      return `  ${category.padEnd(7)}共 ${candidates.blocks[category]?.length ?? 0}：${top.join(`  `)}`
    }),
  ]
  return lines.join(`\n`)
}

describe(`离线选择：五个典型画像`, () => {
  it(`打印实际选择结果，供人工查看`, () => {
    process.stdout.write(`\n${Object.keys(SCENARIOS).map(report).join(`\n`)}\n`)
    expect(Object.keys(results)).toHaveLength(5)
  })

  it(`技术教程没要深色，主题不是 blueprint、terminal、neon`, () => {
    expect(DARK_THEMES).not.toContain(results.技术教程.themeId)
  })

  it(`所有画像都没要深色，选出的主题都不是深色主题`, () => {
    for (const [name, candidates] of Object.entries(results))
      expect(candidates.theme.entry.tags.dark, name).not.toBe(true)
  })

  it(`画像明确要深色时，技术教程才可能选深色主题`, () => {
    const dark = buildCandidates({ ...SCENARIOS.技术教程, scheme: `深色` })
    expect(DARK_THEMES).toContain(dark.themeId)
  })

  for (const name of Object.keys(SCENARIOS)) {
    describe(name, () => {
      const candidates = results[name]
      const themeDark = Boolean(candidates.theme.entry.tags.dark)

      it(`五类板块都有候选`, () => {
        for (const category of CATEGORIES)
          expect(candidates.blocks[category]?.length, category).toBeGreaterThan(0)
      })

      it(`候选板块与所选主题没有撞色`, () => {
        for (const [category, list] of Object.entries(candidates.blocks)) {
          for (const block of list)
            expect(colorRelation(block.color, candidates.theme.entry.color), `${category}/${block.id}`).not.toBe(`clash`)
        }
      })

      it(`引用、卡片候选的明暗与主题一致`, () => {
        for (const category of [`quote`, `card`]) {
          for (const block of candidates.blocks[category])
            expect(isDarkSurface(block.surface), `${category}/${block.id}`).toBe(themeDark)
        }
      })

      it(`候选里没有得分为 0 的补位项`, () => {
        for (const [category, list] of Object.entries(candidates.blocks)) {
          for (const block of list)
            expect(block.score, `${category}/${block.id}`).toBeGreaterThan(0)
        }
      })
    })
  }

  it(`人物访谈、情感散文选出的主题与技术教程不同，两者之间也不同`, () => {
    const tech = results.技术教程.themeId
    expect(results.人物访谈.themeId).not.toBe(tech)
    expect(results.情感散文.themeId).not.toBe(tech)
    expect(results.人物访谈.themeId).not.toBe(results.情感散文.themeId)
  })
})
