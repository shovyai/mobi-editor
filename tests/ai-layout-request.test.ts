import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it, vi } from 'vitest'
import { requestLayoutPlan } from '@/services/ai/layout'
import { buildLayoutMessages, describeUnits } from '@/services/ai/prompts'
import { buildCandidates } from '@/utils/ai/layout-tags/candidates'
import { segmentContent } from '@/utils/ai/segment'

const config = { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` }
const profile = { genre: [`观点评论`], topic: [], tone: [`克制`], mood: [], density: `适中` } as const
const profileReply = JSON.stringify(profile)

function reply(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
}

/** 假服务商：第一次请求（layout-profile）回画像，第二次（layout）回给定的方案文本 */
function twoStepFetch(layoutReply: string) {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    const system = (JSON.parse(init!.body as string).messages as Array<{ content: string }>)[0].content
    return reply(system.includes(`任务代号：layout-profile`) ? profileReply : layoutReply)
  }) as unknown as typeof fetch
}

describe(`排版提示词`, () => {
  it(`带任务代号，包含候选板块目录和单元列表，主题已定不再列主题目录`, () => {
    const units = segmentContent(`## 小节\n\n- 甲\n- 乙\n\n![图](https://x.com/a.png)`)
    const candidates = buildCandidates(profile)
    const system = buildLayoutMessages(units, candidates)[0].content
    expect(system).toContain(`任务代号：layout`)
    for (const id of candidates.presetIds)
      expect(system, id).toContain(`- ${id}｜`)
    expect(system).toContain(`本次主题已定：`)
    expect(describeUnits(units)).toBe(`[0] 标题：小节\n[1] 列表：1) 甲 2) 乙\n[2] 受保护`)
    expect(buildLayoutMessages(units, candidates)[1].content).toContain(`[1] 列表：1) 甲 2) 乙`)
  })

  it(`一级标题对排版仍是受保护单元`, () => {
    expect(describeUnits(segmentContent(`# 文章标题`))).toBe(`[0] 受保护`)
  })
})

describe(`排版请求`, () => {
  it(`模型返回合法方案时拿到校验后的方案，输出坏了抛 bad-output`, async () => {
    const units = segmentContent(`## 第一节\n\n这是一句很重要的话，值得单独拿出来。`)
    const quote = buildCandidates(profile).blocks.quote[0]
    const plan = JSON.stringify({ blocks: [{ unit: 1, preset: quote.id, fields: { quote: `这是一句很重要的话，值得单独拿出来。` } }] })
    const result = await requestLayoutPlan(config, units, { fetchImpl: twoStepFetch(plan) })
    expect(result.blocks).toHaveLength(1)
    expect(result.profile).toEqual(profile)
    await expect(requestLayoutPlan(config, units, { fetchImpl: twoStepFetch(`没有 JSON`) })).rejects.toMatchObject({ kind: `bad-output` })
  })

  it(`主题由代码按画像选定：plan.theme 带理由，themeColor 是主题色，模型给的主题被忽略`, async () => {
    const units = segmentContent(`## 第一节\n\n这是一句很重要的话，值得单独拿出来。`)
    const candidates = buildCandidates(profile)
    const quote = candidates.blocks.quote[0]
    const other = themeOptions.find(option => option.value !== candidates.themeId)!.value
    const plan = JSON.stringify({
      theme: { id: other, reason: `模型自己选的` },
      blocks: [{ unit: 1, preset: quote.id, fields: { quote: `这是一句很重要的话，值得单独拿出来。` } }],
    })
    const result = await requestLayoutPlan(config, units, { fetchImpl: twoStepFetch(plan) })
    expect(result.theme).toEqual({ id: candidates.themeId, reason: candidates.theme.reason })
    expect(result.themeColor).toBe(themeOptions.find(option => option.value === candidates.themeId)!.defaultPrimaryColor)
    expect(result.rejected).toEqual([])
  })
})
