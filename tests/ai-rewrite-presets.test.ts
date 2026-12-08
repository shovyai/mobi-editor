import type { RewriteIntensity, RewriteLength } from '@/services/ai/rewrite-presets'
import { describe, expect, it } from 'vitest'
import { buildRewriteMessages, BUILTIN_PRESETS, resolvePreset } from '@/services/ai/rewrite-presets'

const base = { intensity: `medium` as RewriteIntensity, length: `keep` as RewriteLength, extra: ``, title: `咖啡店的一天`, units: [`# 咖啡店的一天`, `第一段。`] }
const intensities: RewriteIntensity[] = [`light`, `medium`, `heavy`]
const lengths: RewriteLength[] = [`keep`, `shrink`, `expand`]

describe(`内置预设`, () => {
  it(`六个预设，顺序和名称固定，只有「只纠错」不带力度和篇幅`, () => {
    expect(BUILTIN_PRESETS.map(item => item.name)).toEqual([`直言不讳`, `通俗易懂`, `专业严谨`, `轻松口语`, `精炼干货`, `只纠错`])
    expect(BUILTIN_PRESETS.filter(item => item.proofreadOnly).map(item => item.id)).toEqual([`proofread`])
    expect(BUILTIN_PRESETS.every(item => item.builtin)).toBe(true)
  })

  it(`resolvePreset 找不到时退回第一个内置预设`, () => {
    const custom = [{ id: `custom-a`, name: `我的`, prompt: `像我一样`, builtin: false }]
    expect(resolvePreset(`custom-a`, custom).name).toBe(`我的`)
    expect(resolvePreset(`不存在`, custom).id).toBe(BUILTIN_PRESETS[0].id)
  })
})

describe(`buildRewriteMessages`, () => {
  it(`系统提示带任务代号、风格、力度、篇幅、禁忌和格式`, () => {
    for (const preset of BUILTIN_PRESETS.filter(item => !item.proofreadOnly)) {
      for (const intensity of intensities) {
        for (const length of lengths) {
          const system = buildRewriteMessages({ ...base, preset, intensity, length })[0].content
          expect(system).toContain(`任务代号：rewrite`)
          expect(system).toContain(preset.prompt)
          expect(system).toContain({ light: `力度：轻改`, medium: `力度：适中`, heavy: `力度：大改` }[intensity])
          expect(system).toContain({ keep: `篇幅：保持`, shrink: `篇幅：精简`, expand: `篇幅：扩写` }[length])
          expect(system).toContain(`AI 腔`)
          expect(system).toContain(`只输出一个 JSON 数组`)
          expect(system.includes(`不要为了保险只改一两个字`)).toBe(intensity !== `light`)
        }
      }
    }
  })

  it(`只纠错：不带力度、篇幅和「不要只改一两个字」`, () => {
    const preset = resolvePreset(`proofread`, [])
    const system = buildRewriteMessages({ ...base, preset, intensity: `heavy`, length: `expand` })[0].content
    expect(system).toContain(preset.prompt)
    expect(system).not.toContain(`力度：`)
    expect(system).not.toContain(`篇幅：`)
    expect(system).not.toContain(`不要为了保险只改一两个字`)
  })

  it(`补充要求有内容才带；自定义预设的提示词拼进风格`, () => {
    const custom = { id: `custom-a`, name: `老板口吻`, prompt: `像老板一样说话`, builtin: false }
    expect(buildRewriteMessages({ ...base, preset: custom, extra: `保留所有数字` })[0].content).toContain(`本次补充要求：保留所有数字`)
    expect(buildRewriteMessages({ ...base, preset: custom, extra: `   ` })[0].content).not.toContain(`本次补充要求`)
    expect(buildRewriteMessages({ ...base, preset: custom })[0].content).toContain(`风格要求（老板口吻）：像老板一样说话`)
  })

  it(`用户消息：第一行标题，第二行说明，后面是 JSON 数组`, () => {
    const user = buildRewriteMessages({ ...base, preset: BUILTIN_PRESETS[0] })[1].content
    const lines = user.split(`\n`)
    expect(lines[0]).toBe(`文章标题：咖啡店的一天`)
    expect(lines[1]).toBe(`输入（JSON 数组）：`)
    expect(JSON.parse(lines.slice(2).join(`\n`))).toEqual(base.units)
    expect(buildRewriteMessages({ ...base, title: ` `, preset: BUILTIN_PRESETS[0] })[1].content.split(`\n`)[0]).toBe(`文章标题：（无）`)
  })
})
