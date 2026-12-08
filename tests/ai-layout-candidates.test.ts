import type { BlockEntry, ThemeEntry } from '@/utils/ai/layout-tags/select'
import type { LayoutProfile } from '@/utils/ai/layout-tags/vocabulary'
import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it, vi } from 'vitest'
import { requestLayoutPlan } from '@/services/ai/layout'
import { buildLayoutMessages } from '@/services/ai/prompts'
import { buildCandidateCatalogText, getLayoutPreset, isTextField, layoutPresets } from '@/utils/ai/layout-catalog'
import { buildCandidates } from '@/utils/ai/layout-tags/candidates'
import { hueName, isDarkSurface } from '@/utils/ai/layout-tags/color'
import { segmentContent } from '@/utils/ai/segment'

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }
const techProfile: LayoutProfile = { genre: [`技术方案`, `教程指南`], topic: [`科技互联网`], tone: [`科技感`, `专业`], mood: [`好奇`], density: `紧凑`, warmth: `冷` }

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

describe(`buildCandidates（内联夹具）`, () => {
  const blank = { genre: [], topic: [], tone: [], mood: [], density: `适中`, looks: [] } as const
  const themes: ThemeEntry[] = [
    { id: `warm`, color: `#e07030`, tags: { ...blank, genre: [`情感散文`], tone: [`温暖`], density: `疏朗` } },
    { id: `tech`, color: `#2060e0`, tags: { ...blank, genre: [`教程指南`, `技术方案`], topic: [`科技互联网`], tone: [`专业`, `科技感`], mood: [`好奇`], density: `紧凑` } },
  ]
  const blocks: BlockEntry[] = [
    { id: `q-blue`, category: `quote`, color: `#2060e0`, surface: `#ffffff`, tags: { ...blank, roles: [`金句`] } },
    { id: `q-green`, category: `quote`, color: `#20c040`, surface: `#ffffff`, tags: { ...blank, roles: [`金句`] } },
    { id: `d-blue`, category: `divider`, color: `#3070e0`, surface: `#ffffff`, tags: { ...blank, roles: [`章节分隔`] } },
  ]
  const source = { themes, blocks }

  it(`先由代码定主题，再在该主题下筛板块：返回 theme（entry、reason、score）和 themeId`, () => {
    const candidates = buildCandidates(techProfile, source)
    expect(candidates.profile).toBe(techProfile)
    expect(candidates.themeId).toBe(`tech`)
    expect(candidates.theme.entry).toBe(themes[1])
    expect(candidates.theme.score).toBeGreaterThan(0)
    // 绿色引用与蓝色主题撞色，候选阶段就被排除
    expect(candidates.blocks.quote.map(item => item.id)).toEqual([`q-blue`])
    expect(candidates.presetIds).toEqual(new Set([`q-blue`, `d-blue`]))
  })

  it(`不再有 themes 数组和 themeIds`, () => {
    const candidates = buildCandidates(techProfile, source) as unknown as Record<string, unknown>
    expect(candidates.themes).toBeUndefined()
    expect(candidates.themeIds).toBeUndefined()
  })

  it(`理由列出命中的标签，最多 5 个，用「、」连接`, () => {
    const candidates = buildCandidates(techProfile, source)
    expect(candidates.theme.reason).toBe(`匹配：技术方案、教程指南、科技互联网、科技感、专业`)
    expect(buildCandidates({ genre: [`情感散文`], topic: [], tone: [`温暖`], mood: [], density: `疏朗` }, source).theme.reason).toBe(`匹配：情感散文、温暖、疏朗`)
  })

  it(`没有任何命中时理由是「默认主题」，取第一个非深色主题`, () => {
    const candidates = buildCandidates({ genre: [`观点评论`], topic: [], tone: [], mood: [], density: `适中` }, source)
    expect(candidates.themeId).toBe(`warm`)
    expect(candidates.theme.reason).toBe(`默认主题`)
    expect(candidates.theme.score).toBe(0)
  })
})

describe(`buildCandidates（真实数据）`, () => {
  const candidates = buildCandidates(techProfile)
  const categoryTotals = layoutPresets().reduce<Record<string, number>>((acc, preset) => {
    acc[preset.category] = (acc[preset.category] ?? 0) + 1
    return acc
  }, {})

  it(`技术教程画像：主题是代码定的一个浅色主题，themeId 与 entry 一致`, () => {
    expect(candidates.themeId).toBe(candidates.theme.entry.id)
    expect(candidates.theme.entry.tags.dark).not.toBe(true)
    expect(themeOptions.some(option => option.value === candidates.themeId)).toBe(true)
    expect(candidates.theme.reason).toMatch(/^匹配：|^默认主题$/u)
  })

  it(`每类不超过上限，合计不超过 27 个`, () => {
    const limits: Record<string, number> = { heading: 6, quote: 6, list: 5, card: 6, divider: 4 }
    for (const [category, list] of Object.entries(candidates.blocks))
      expect(list.length, category).toBeLessThanOrEqual(limits[category])
    expect(candidates.presetIds.size).toBeLessThanOrEqual(27)
  })

  it(`候选里只有通过审计的预设，五类都有候选`, () => {
    const audited = new Set(layoutPresets().map(preset => preset.id))
    for (const id of candidates.presetIds)
      expect(audited.has(id), id).toBe(true)
    expect(Object.keys(candidates.blocks).sort()).toEqual(Object.keys(categoryTotals).sort())
    for (const category of Object.keys(categoryTotals))
      expect(candidates.blocks[category].length, category).toBeGreaterThan(0)
  })

  it(`不同画像得到不同的主题`, () => {
    const other = buildCandidates({ genre: [`情感散文`], topic: [`家居生活`], tone: [`文艺`, `柔美`], mood: [`平静`], density: `疏朗`, warmth: `暖` })
    expect(other.themeId).not.toBe(candidates.themeId)
  })
})

describe(`候选目录文本`, () => {
  const candidates = buildCandidates(techProfile)

  it(`板块行格式：id｜名称｜色相名｜版面作用｜视觉特征｜描述`, () => {
    const text = buildCandidateCatalogText(candidates)
    const first = candidates.blocks.quote[0]
    const preset = getLayoutPreset(first.id)!
    const dark = isDarkSurface(first.surface) ? `｜深色底` : ``
    expect(first.hue).toBe(hueName(first.color))
    expect(text).toContain(`- ${first.id}｜${preset.name}｜${first.hue}｜${first.tags.roles.join(`、`)}｜${first.tags.looks.join(`、`)}｜${preset.description}${dark}`)
  })

  it(`深底板块行末标「深色底」，浅底板块不标`, () => {
    const lines = buildCandidateCatalogText(candidates).split(`\n`).filter(line => line.startsWith(`- `))
    const all = Object.values(candidates.blocks).flat()
    for (const block of all) {
      const line = lines.find(item => item.startsWith(`- ${block.id}｜`))!
      expect(line.endsWith(`｜深色底`), block.id).toBe(isDarkSurface(block.surface))
    }
  })

  it(`每个候选都挂在自己的可见字段签名下，且只列候选`, () => {
    const lines = buildCandidateCatalogText(candidates).split(`\n`).filter(line => line.startsWith(`- `))
    const ids = lines.map(line => line.slice(2).split(`｜`)[0])
    expect(new Set(ids)).toEqual(candidates.presetIds)
    expect(buildCandidateCatalogText(candidates)).toContain(`字段：`)
  })

  it(`不再导出候选主题目录`, async () => {
    const catalog = await import(`@/utils/ai/layout-catalog`)
    expect((catalog as Record<string, unknown>).buildCandidateThemeText).toBeUndefined()
  })
})

describe(`两段式提示词只含候选，主题已定`, () => {
  it(`目录行里的 id 恰好是候选板块；非候选的板块 id 不出现`, () => {
    const candidates = buildCandidates(techProfile)
    const units = segmentContent(`## 小节\n\n正文一段。`)
    const system = buildLayoutMessages(units, candidates)[0].content
    const catalogIds = system.split(`\n`).filter(line => line.startsWith(`- `)).map(line => line.slice(2).split(`｜`)[0])
    expect(new Set(catalogIds)).toEqual(candidates.presetIds)
    for (const preset of layoutPresets()) {
      if (!candidates.presetIds.has(preset.id))
        expect(system.includes(preset.id), `${preset.id} 不是候选`).toBe(false)
    }
  })

  it(`写明主题已定（名称、色相、气质），不再让模型选主题，输出里没有 theme`, () => {
    const candidates = buildCandidates(techProfile)
    const system = buildLayoutMessages(segmentContent(`## 小节`), candidates)[0].content
    const option = themeOptions.find(item => item.value === candidates.themeId)!
    expect(system).toContain(`本次主题已定：${option.label}（色相 ${hueName(option.defaultPrimaryColor)}；气质 ${candidates.theme.entry.tags.tone.join(`、`)}`)
    expect(system).toContain(`你只负责决定哪些单元套用哪些板块`)
    expect(system).not.toContain(`候选主题目录`)
    expect(system).not.toContain(`"theme"`)
    expect(system).not.toContain(`推荐哪套主题`)
    expect(system).toContain(`{"blocks":[{"unit":序号,"preset":"板块 id","fields":{"字段名":"文字"}}`)
    expect(system).toContain(`（每行：id｜名称｜色相名｜版面作用｜视觉特征｜描述）`)
  })

  it(`带文章画像和搭配规则`, () => {
    const candidates = buildCandidates(techProfile)
    const system = buildLayoutMessages(segmentContent(`## 小节`), candidates)[0].content
    expect(system).toContain(`任务代号：layout\n`)
    expect(system).toContain(`文章画像：类型 技术方案、教程指南；话题 科技互联网；气质 科技感、专业；情绪 好奇；密度 紧凑`)
    expect(system).toContain(`互补色`)
    expect(system).toContain(`撞色`)
    expect(system).toContain(`各最多用 2 种`)
    expect(system).toContain(`只用一次`)
    expect(system).toContain(`3 到 8 处`)
    expect(system).toContain(`逐字抄自该单元的原文`)
  })

  it(`画像没有话题、情绪时不写这两项`, () => {
    const candidates = buildCandidates({ genre: [`观点评论`], topic: [], tone: [], mood: [], density: `适中` })
    const system = buildLayoutMessages(segmentContent(`## 小节`), candidates)[0].content
    expect(system).toContain(`文章画像：类型 观点评论；气质 未识别；密度 适中`)
  })
})

describe(`requestLayoutPlan 两段请求`, () => {
  const units = segmentContent(`## 第一节\n\n这是一句很重要的话，值得单独拿出来。`)
  const parsed: LayoutProfile = { genre: [`技术方案`], topic: [], tone: [`科技感`], mood: [], density: `紧凑` }
  const profileReply = JSON.stringify({ genre: [`技术方案`], tone: [`科技感`], density: `紧凑` })
  const candidates = buildCandidates(parsed)
  const themeColor = themeOptions.find(option => option.value === candidates.themeId)!.defaultPrimaryColor

  function quotePlan(presetId: string, themeId?: string) {
    const preset = getLayoutPreset(presetId)!
    const required = preset.fields.find(field => isTextField(field) && field.required)!
    return JSON.stringify({
      ...(themeId ? { theme: { id: themeId, reason: `适合` } } : {}),
      blocks: [{ unit: 1, preset: presetId, fields: { [required.key]: `这是一句很重要的话，值得单独拿出来。` } }],
    })
  }

  function task(init?: RequestInit) {
    const messages = JSON.parse(init!.body as string).messages as Array<{ content: string }>
    return /任务代号：(\S+)/u.exec(messages[0].content)![1]
  }

  it(`第一次是 layout-profile，第二次是 layout，onStage 依次回调 profile、compose`, async () => {
    const stages: string[] = []
    const tasks: string[] = []
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const name = task(init)
      tasks.push(name)
      stages.push(`req:${name}`)
      return reply(name === `layout-profile` ? profileReply : quotePlan(candidates.blocks.quote[0].id))
    })
    const plan = await requestLayoutPlan(config, units, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onStage: stage => stages.push(`stage:${stage}`),
    })
    expect(tasks).toEqual([`layout-profile`, `layout`])
    expect(stages).toEqual([`stage:profile`, `req:layout-profile`, `stage:compose`, `req:layout`])
    expect(plan.profile).toEqual(parsed)
    expect(plan.theme).toEqual({ id: candidates.themeId, reason: candidates.theme.reason })
    expect(plan.themeColor).toBe(themeColor)
    expect(plan.blocks).toHaveLength(1)
  })

  it(`主题由代码定：模型在输出里给了别的主题也被忽略，不产生拒绝记录`, async () => {
    const other = themeOptions.find(option => option.value !== candidates.themeId)!.value
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      return reply(task(init) === `layout-profile` ? profileReply : quotePlan(candidates.blocks.quote[0].id, other))
    })
    const plan = await requestLayoutPlan(config, units, { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(plan.theme?.id).toBe(candidates.themeId)
    expect(plan.rejected).toEqual([])
    expect(plan.blocks).toHaveLength(1)
  })

  it(`第二次请求里只有候选；候选外的板块被丢弃并写明原因`, async () => {
    const outside = layoutPresets().find(preset => preset.category === `quote` && !candidates.presetIds.has(preset.id))!
    const requests: string[] = []
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const name = task(init)
      requests.push(JSON.parse(init!.body as string).messages[0].content)
      return reply(name === `layout-profile` ? profileReply : quotePlan(outside.id))
    })
    const plan = await requestLayoutPlan(config, units, { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(requests[1]).not.toContain(outside.id)
    expect(plan.blocks).toEqual([])
    expect(plan.rejected).toEqual([{ label: `第 1 条`, reason: `不在候选范围内` }])
    // 板块被丢弃不影响代码选定的主题
    expect(plan.theme?.id).toBe(candidates.themeId)
    expect(plan.themeColor).toBe(themeColor)
  })

  it(`第一次解析失败抛 bad-output，不发第二次请求，onStage 不进入 compose`, async () => {
    const stages: string[] = []
    const fetchImpl = vi.fn(async () => reply(`识别不了`))
    await expect(requestLayoutPlan(config, units, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onStage: stage => stages.push(stage),
    })).rejects.toMatchObject({ kind: `bad-output` })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(stages).toEqual([`profile`])
  })

  it(`第二次输出坏了同样抛 bad-output`, async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => reply(task(init) === `layout-profile` ? profileReply : `没有 JSON`))
    await expect(requestLayoutPlan(config, units, { fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects
      .toMatchObject({ kind: `bad-output` })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it(`取消信号传到两次请求：第二次请求里取消，请求以 aborted 结束`, async () => {
    const controller = new AbortController()
    const signals: AbortSignal[] = []
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      signals.push(init!.signal!)
      if (task(init) === `layout-profile`) {
        expect(init!.signal!.aborted).toBe(false)
        return reply(profileReply)
      }
      controller.abort()
      expect(init!.signal!.aborted).toBe(true)
      throw new DOMException(`aborted`, `AbortError`)
    })
    await expect(requestLayoutPlan(config, units, { signal: controller.signal, fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects
      .toMatchObject({ kind: `aborted` })
    expect(signals).toHaveLength(2)
  })

  it(`开始前就已取消：第一次请求即以 aborted 结束，不发第二次`, async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init!.signal!.aborted).toBe(true)
      throw new DOMException(`aborted`, `AbortError`)
    })
    await expect(requestLayoutPlan(config, units, { signal: controller.signal, fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects
      .toMatchObject({ kind: `aborted` })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
