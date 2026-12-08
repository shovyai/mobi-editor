import type { LayoutRequestOptions, LayoutStage } from '@/services/ai/layout'
import type { LayoutPlan } from '@/utils/ai/layout-plan'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiRequestError } from '@/services/ai/client'

const hoisted = vi.hoisted(() => ({
  content: `## 小标题\n\n一段正文。`,
  config: { providerId: `deepseek`, baseUrl: `https://api.deepseek.com`, apiKey: `sk-test`, model: `m1` },
}))

vi.mock(`@/stores/editor`, () => ({ useEditorStore: () => ({ getContent: () => hoisted.content }) }))
vi.mock(`@/stores/post`, () => ({ usePostStore: () => ({ currentPost: null, updatePostContent: () => {} }) }))
vi.mock(`@/composables/useContentChangeConfirm`, () => ({ useContentChangeConfirm: () => ({ changeContent: async () => true }) }))
vi.mock(`@/composables/useThemeChange`, () => ({ useThemeChange: () => ({ themeChanged: () => {} }) }))
vi.mock(`@/composables/useAiGate`, () => ({ ensureAiReady: async () => hoisted.config }))

const requestMock = vi.fn<(config: unknown, units: unknown, options: LayoutRequestOptions) => Promise<LayoutPlan>>()
vi.mock(`@/services/ai/layout`, () => ({
  requestLayoutPlan: (config: unknown, units: unknown, options: LayoutRequestOptions) => requestMock(config, units, options),
}))

const { LAYOUT_STAGE_TEXT, profileChips, useAiLayout } = await import(`@/composables/useAiLayout`)

const PLAN: LayoutPlan = {
  theme: { id: `default`, reason: `匹配：观点评论、克制、适中` },
  blocks: [],
  rejected: [{ label: `引用「纸页藏句」`, reason: `与主题撞色` }],
  profile: { genre: [`观点评论`], topic: [`金融财经`], tone: [`克制`, `专业`], mood: [`平静`], density: `适中`, warmth: `暖`, vividness: `鲜明`, scheme: `深色` },
  themeColor: `#bd3f28`,
}

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

let ai: ReturnType<typeof useAiLayout>

beforeEach(() => {
  hoisted.content = `## 小标题\n\n一段正文。`
  requestMock.mockReset()
  ai = useAiLayout()
  ai.reset()
})

describe(`aI 排版：加载阶段（composable）`, () => {
  it(`onStage 驱动 stage：profile → compose，成功后回到 idle`, async () => {
    const seen: Array<string> = []
    let release: (plan: LayoutPlan) => void = () => {}
    requestMock.mockImplementation((_config, _units, options) => new Promise((resolvePlan) => {
      options.onStage?.(`profile`)
      seen.push(ai.stage.value)
      release = (plan) => {
        options.onStage?.(`compose`)
        seen.push(ai.stage.value)
        resolvePlan(plan)
      }
    }))

    const run = ai.generate()
    await vi.waitFor(() => expect(requestMock).toHaveBeenCalled())
    expect(ai.phase.value).toBe(`loading`)
    expect(ai.stage.value).toBe(`profile`)
    release(PLAN)
    await run

    expect(seen).toEqual([`profile`, `compose`])
    expect(ai.phase.value).toBe(`ready`)
    expect(ai.stage.value).toBe(`idle`)
  })

  it(`把 AbortSignal 和 onStage 传给 requestLayoutPlan`, async () => {
    requestMock.mockResolvedValue(PLAN)
    await ai.generate()
    const options = requestMock.mock.calls[0][2]
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(typeof options.onStage).toBe(`function`)
  })

  it(`不再传 fallbackThemeId：主题总是代码选定的`, async () => {
    requestMock.mockResolvedValue(PLAN)
    await ai.generate()
    expect(Object.keys(requestMock.mock.calls[0][2]).sort()).toEqual([`onStage`, `signal`])
  })

  it(`失败后 stage 回到 idle`, async () => {
    requestMock.mockImplementation(async (_config, _units, options) => {
      options.onStage?.(`profile`)
      throw new AiRequestError(`bad-output`)
    })
    await ai.generate()
    expect(ai.phase.value).toBe(`error`)
    expect(ai.stage.value).toBe(`idle`)
  })

  it(`取消后 stage 回到 idle，phase 回到 idle`, async () => {
    requestMock.mockImplementation((_config, _units, options) => new Promise((_resolve, reject) => {
      options.onStage?.(`compose`)
      options.signal?.addEventListener(`abort`, () => reject(new AiRequestError(`aborted`)))
    }))
    const run = ai.generate()
    await vi.waitFor(() => expect(ai.stage.value).toBe(`compose`))
    ai.cancel()
    await run
    expect(ai.phase.value).toBe(`idle`)
    expect(ai.stage.value).toBe(`idle`)
  })

  it(`就绪后暴露画像、主题色和未采用的块；reset 全部清掉`, async () => {
    requestMock.mockResolvedValue(PLAN)
    await ai.generate()
    expect(ai.profile.value).toEqual(PLAN.profile)
    expect(ai.themeColor.value).toBe(`#bd3f28`)
    expect(ai.rejectedRows.value).toEqual(PLAN.rejected)

    ai.reset()
    expect(ai.profile.value).toBeNull()
    expect(ai.themeColor.value).toBe(``)
    expect(ai.rejectedRows.value).toEqual([])
    expect(ai.stage.value).toBe(`idle`)
  })

  it(`旧版方案没有画像和主题色时不报错`, async () => {
    requestMock.mockResolvedValue({ theme: null, blocks: [], rejected: [] })
    await ai.generate()
    expect(ai.profile.value).toBeNull()
    expect(ai.themeColor.value).toBe(``)
  })

  it(`画像标签：文章类型、话题、气质、情绪、密度，有倾向时再加冷暖、鲜明度、明暗偏好`, () => {
    expect(profileChips(PLAN.profile!).map(chip => chip.text)).toEqual([`观点评论`, `金融财经`, `克制`, `专业`, `平静`, `密度 适中`, `偏暖`, `色彩鲜明`, `深色`])
    expect(profileChips({ genre: [`情感散文`], topic: [], tone: [], mood: [], density: `疏朗` }).map(chip => chip.text)).toEqual([`情感散文`, `密度 疏朗`])
    expect(profileChips({ genre: [`情感散文`], topic: [], tone: [], mood: [], density: `疏朗`, warmth: `冷`, vividness: `灰调`, scheme: `浅色` }).map(chip => chip.text))
      .toEqual([`情感散文`, `密度 疏朗`, `偏冷`, `色彩灰调`, `浅色`])
    expect(profileChips({ genre: [`情感散文`], topic: [], tone: [], mood: [], density: `疏朗`, warmth: `中性色` }).map(chip => chip.text)).toContain(`中性色`)
  })

  it(`画像标签的 key 互不重复`, () => {
    const keys = profileChips(PLAN.profile!).map(chip => chip.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it(`两个阶段的提示文案`, () => {
    const stages: LayoutStage[] = [`profile`, `compose`]
    expect(stages.map(stage => LAYOUT_STAGE_TEXT[stage])).toEqual([`正在识别文章风格…`, `正在搭配版式…`])
  })
})

describe(`aI 排版：对话框（源码约定，项目没有 SFC 挂载环境）`, () => {
  const dialog = source(`apps/web/src/components/ai/AiLayoutDialog.vue`)

  it(`加载区按阶段显示文案`, () => {
    expect(dialog).toContain(`LAYOUT_STAGE_TEXT`)
    expect(dialog).toContain(`data-ai-layout-stage`)
    expect(dialog).toContain(`ai.stage.value`)
  })

  it(`就绪后显示文章画像标签，带说明且只读`, () => {
    expect(dialog).toContain(`data-ai-layout-profile`)
    expect(dialog).toContain(`data-ai-layout-chip`)
    expect(dialog).toContain(`AI 识别出的文章风格，用来筛选主题和板块`)
    expect(dialog).toContain(`ai.profile.value`)
    expect(dialog).not.toMatch(/data-ai-layout-chip[^>]*@click/)
  })

  it(`画像标签由 profileChips 生成，包含新维度`, () => {
    expect(dialog).toContain(`profileChips`)
    expect(dialog).toContain(`toProfileChips`)
  })

  it(`主题行：「主题：名称（代码按标签选定）」+ 理由 + 同时换主题的勾选和撤销提示`, () => {
    expect(dialog).toContain(`主题：{{ ai.themeLabel.value }}（代码按标签选定）`)
    expect(dialog).toContain(`data-ai-layout-theme-reason`)
    expect(dialog).toContain(`ai.plan.value.theme.reason`)
    expect(dialog).toContain(`v-model="ai.themeOn.value"`)
    expect(dialog).toContain(`同时把主题换成`)
    expect(dialog).toContain(`主题要到主题库里换回去`)
    expect(dialog).not.toContain(`这只是建议`)
  })

  it(`主题色点：背景用 themeColor，对读屏隐藏`, () => {
    const dot = dialog.slice(dialog.indexOf(`<span\n                  v-if="ai.themeColor.value"`))
    expect(dot).toContain(`backgroundColor: ai.themeColor.value`)
    expect(dot.slice(0, dot.indexOf(`/>`))).toContain(`aria-hidden="true"`)
  })

  it(`未采用的块沿用折叠区，列出名称和原因`, () => {
    expect(dialog).toContain(`<details v-if="ai.rejectedRows.value.length"`)
    expect(dialog).toContain(`data-ai-layout-rejected`)
    expect(dialog).toContain(`{{ item.label }}：{{ item.reason }}`)
  })

  it(`aI 目录的禁用词不出现`, () => {
    const composable = source(`apps/web/src/composables/useAiLayout.ts`)
    for (const text of [dialog, composable])
      expect(text).not.toMatch(/console\.|telemetry|trackEvent|\bfetch\b|localStorage/)
  })
})
