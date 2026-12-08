import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { featuredThemeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { readThemeRecommendationConfig } from '@/config/theme-recommendation'
import {
  createThemeRecommendationSession,
  formatRecommendationDiagnostic,
  formatRecommendationReason,
  THEME_RECOMMEND_CONFIRM_TEXT,
  THEME_RECOMMEND_ERROR,
  THEME_RECOMMEND_LOADING,
  THEME_RECOMMEND_STALE,
  themeRecommendRequestProps,
} from '@/services/theme-recommendation'
import { filterThemeLibrary, libraryCardThemeSource } from '@/utils/library'
import { extractRecommendationInput } from '@/utils/theme-recommendation'

const CONFIRM = `会发送标题、最多前六段正文和文章结构，用来给现有主题排序。不会发送图片、代码块正文、文件路径、号配置，也不会写入墨笔遥测。`

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

function result(overrides: Record<string, unknown> = {}) {
  return {
    model: `jev-1.13.0`,
    themes: [
      { id: `scoreboard`, probability: 0.5 },
      { id: `candy`, probability: 0.3 },
      { id: `ink`, probability: 0.2 },
    ],
    confidence: 0.96,
    genre: `technical_tutorial`,
    formality: 2,
    hasEnoughSignal: 0.03,
    usage: { input_tokens: 12, output_tokens: 3 },
    ...overrides,
  }
}

function sessionFor(options: {
  markdown?: string
  confirm?: (message: string) => boolean
  fetchImpl?: typeof fetch
  enabled?: boolean
  track?: (event: string, props: Record<string, string | number | boolean>) => void
  trackError?: (kind: string, message?: string) => void
} = {}) {
  let markdown = options.markdown ?? `# 标题\n\n一段可以拿来排序的正文。`
  return {
    get markdown() {
      return markdown
    },
    set markdown(value: string) {
      markdown = value
    },
    session: createThemeRecommendationSession({
      enabled: options.enabled ?? true,
      endpoint: `http://127.0.0.1:8790`,
      readMarkdown: () => markdown,
      confirm: options.confirm ?? (() => true),
      fetchImpl: options.fetchImpl,
      track: options.track,
      trackError: options.trackError,
    }),
  }
}

describe(`主题推荐界面`, () => {
  it(`生产界面隐藏原始模型数值，开发环境保留诊断值`, () => {
    const recommendation = result()
    expect(formatRecommendationDiagnostic(recommendation, false)).toBe(`按文章类型排序 · 仅供参考`)
    expect(formatRecommendationDiagnostic(recommendation, true)).toContain(`confidence 0.96`)
  })

  it(`默认开关不显示按钮，打开后支持本地 HTTP 和生产 HTTPS`, () => {
    expect(readThemeRecommendationConfig().enabled).toBe(false)
    expect(readThemeRecommendationConfig({ enabled: `true`, endpoint: `` }).enabled).toBe(false)
    expect(readThemeRecommendationConfig({ enabled: `true`, endpoint: `http://recommend.example.com` }).enabled).toBe(false)
    expect(readThemeRecommendationConfig({ enabled: `true`, endpoint: `https://recommend.example.invalid` }).enabled).toBe(true)
    expect(readThemeRecommendationConfig({ enabled: `true`, endpoint: `http://127.0.0.1:8790` }).enabled).toBe(true)

    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(page).toContain(`v-if="themeRecommendationEnabled"`)
    expect(page).toContain(`为这篇推荐`)
    expect(page).toContain(`data-theme-recommend-button`)
  })

  it(`确认文案逐字，取消时不发请求`, async () => {
    expect(THEME_RECOMMEND_CONFIRM_TEXT).toBe(CONFIRM)
    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    const service = readSource(`apps/web/src/services/theme-recommendation.ts`)
    expect(page).toContain(`THEME_RECOMMEND_CONFIRM_TEXT`)
    expect(`${page}\n${service}`).not.toContain(`永久不留存`)
    expect(`${page}\n${service}`).not.toContain(`不会留存`)

    let called = false
    let seen = ``
    const { session } = sessionFor({
      confirm: (message) => {
        seen = message
        return false
      },
      fetchImpl: async () => {
        called = true
        return new Response(`{}`)
      },
    })
    await session.request()
    expect(seen).toBe(CONFIRM)
    expect(called).toBe(false)
    expect(session.view().phase).toBe(`idle`)
  })

  it(`加载、成功和失败都有固定文案，低信号也不隐藏`, async () => {
    let release: (response: Response) => void = () => {}
    const pending = sessionFor({
      fetchImpl: () => new Promise((resolve) => {
        release = resolve
      }),
    })
    const running = pending.session.request()
    expect(pending.session.view().phase).toBe(`loading`)
    expect(pending.session.view().statusText).toBe(THEME_RECOMMEND_LOADING)
    expect(pending.session.view().showRecommendedSub).toBe(false)
    release(new Response(JSON.stringify(result()), { status: 200 }))
    await running
    expect(pending.session.view().phase).toBe(`ready`)
    expect(pending.session.view().showRecommendedSub).toBe(true)
    expect(pending.session.view().diagnostic).toContain(`仅供参考`)
    expect(pending.session.view().themeIds).toEqual([`scoreboard`, `candy`, `ink`])

    const failed = sessionFor({
      fetchImpl: async () => new Response(JSON.stringify({ error: `upstream` }), { status: 502 }),
    })
    await failed.session.request()
    expect(failed.session.view().phase).toBe(`error`)
    expect(failed.session.view().statusText).toBe(THEME_RECOMMEND_ERROR)
    expect(failed.session.view().themeIds).toEqual([])
    expect(failed.session.view().showRecommendedSub).toBe(false)
  })

  it(`适合这篇严格按 top3，常规浏览顺序不受推荐结果影响`, () => {
    // ThemeQuickBar.vue 已删（无人引用的死组件）；原来的断言是「快捷条自己不认识推荐」，
    // 现在主题切换统一走 ThemeLibraryPage，真实行为改成验证同一个取值函数
    // filterThemeLibrary：只有 sub === 'recommended' 才看 recommendedIds，
    // 常规分类浏览（sub === 'all'）传不传 recommendedIds 结果完全一致
    const ids = [`scoreboard`, `candy`, `ink`]
    expect(filterThemeLibrary({ sub: `recommended`, recommendedIds: ids }).map(item => item.value)).toEqual(ids)
    expect(featuredThemeOptions.map(item => item.value)).toEqual([`default`, `blueprint`, `sequence`, `minimalist`, `ink`])
    const withoutRecommendation = filterThemeLibrary({ sub: `all` }).map(item => item.value)
    const withRecommendation = filterThemeLibrary({ sub: `all`, recommendedIds: ids }).map(item => item.value)
    expect(withRecommendation).toEqual(withoutRecommendation)
  })

  it(`推荐解释是代码模板，推荐卡走主题试穿`, async () => {
    expect(formatRecommendationReason(`technical_tutorial`, 2, `蓝图工程`)).toBe(`技术教程 · 正式 → 蓝图工程`)
    const events: Array<{ event: string, props: Record<string, unknown> }> = []
    const { session } = sessionFor({
      fetchImpl: async () => new Response(JSON.stringify({
        ...result(),
        explanation: `模型生成的句子`,
      }), { status: 200 }),
      track: (event, props) => events.push({ event, props }),
    })
    await session.request()
    expect(session.view().explanations.scoreboard).toBe(`技术教程 · 正式 → 赛报计分`)
    expect(JSON.stringify(session.view().explanations)).not.toContain(`模型生成的句子`)
    expect(libraryCardThemeSource(`recommended`)).toBe(`recommendation`)
    expect(libraryCardThemeSource(`all`)).toBe(`library`)

    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    // 悬停试穿经 startHoverTrial（config/retired-features.ts 的 themeHoverTrial 开关），来源仍由 libraryCardThemeSource 决定
    expect(page).toContain(`previewTheme(id, libraryCardThemeSource(sub.value))`)
    expect(page).toContain(`commitTheme(id, \`recommendation\`)`)
    expect(page).toContain(`commitTheme(id, \`library\`)`)
    expect(page).toContain(`item.desc`)
    expect(events.some(item => item.event === `theme_recommend_result` && item.props.top1 === `scoreboard`)).toBe(true)
    expect(JSON.stringify(events)).not.toContain(`0.5`)
  })

  it(`请求期间稿子变了就丢弃，切稿清空`, async () => {
    let markdown = `# 标题\n\n一段可以拿来排序的正文。`
    let release: (response: Response) => void = () => {}
    const session = createThemeRecommendationSession({
      enabled: true,
      endpoint: `http://127.0.0.1:8790`,
      readMarkdown: () => markdown,
      confirm: () => true,
      fetchImpl: () => new Promise((resolve) => {
        release = resolve
      }),
    })
    const running = session.request()
    markdown = `# 标题\n\n稿子已经改过。`
    release(new Response(JSON.stringify(result()), { status: 200 }))
    await running
    expect(session.view().phase).toBe(`stale`)
    expect(session.view().statusText).toBe(THEME_RECOMMEND_STALE)
    expect(session.view().themeIds).toEqual([])

    const clearing = createThemeRecommendationSession({
      enabled: true,
      endpoint: `http://127.0.0.1:8790`,
      readMarkdown: () => markdown,
      confirm: () => true,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(`abort`, () => {
          const error = new Error(`aborted`)
          error.name = `AbortError`
          reject(error)
        })
      }),
    })
    const second = clearing.request()
    clearing.clear()
    await second
    expect(clearing.view().phase).toBe(`idle`)
    expect(clearing.view().themeIds).toEqual([])

    const page = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(page).toContain(`postStore.currentPostId`)
    expect(page).toContain(`profileStore.currentProfileId`)
    expect(page).toContain(`recommendationScopeAction`)
    expect(page).toContain(`onUnmounted`)
    expect(page).toContain(`session.clear()`)
  })

  it(`超时、断网、429 和其它非 2xx 都停在失败，不留下主题`, async () => {
    const cases: Array<{ name: string, message: string, statusText?: string, fetchImpl: typeof fetch }> = [
      {
        name: `timeout`,
        message: `timeout`,
        fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(`abort`, () => {
            const error = new Error(`aborted`)
            error.name = `AbortError`
            reject(error)
          })
        }),
      },
      {
        name: `network`,
        message: `network`,
        fetchImpl: async () => {
          throw new TypeError(`Failed to fetch`)
        },
      },
      {
        name: `429`,
        statusText: `今天的 AI 推荐额度已用完或请求过于频繁，请稍后再试。编辑和复制仍可使用。`,
        message: `http 429`,
        fetchImpl: async () => new Response(JSON.stringify({ error: `upstream` }), { status: 429 }),
      },
      {
        name: `503`,
        statusText: `AI 推荐暂时不可用，请稍后再试。`,
        message: `http 503`,
        fetchImpl: async () => new Response(JSON.stringify({ error: `budget_unavailable` }), { status: 503 }),
      },
      {
        name: `500`,
        message: `http 500`,
        fetchImpl: async () => new Response(JSON.stringify({ error: `upstream` }), { status: 500 }),
      },
    ]

    for (const item of cases) {
      const errors: string[] = []
      const session = createThemeRecommendationSession({
        enabled: true,
        endpoint: `http://127.0.0.1:8790`,
        readMarkdown: () => `# 标题\n\n一段可以拿来排序的正文。`,
        confirm: () => true,
        timeoutMs: item.name === `timeout` ? 20 : 8000,
        trackError: (_kind, message) => {
          if (message)
            errors.push(message)
        },
        fetchImpl: item.fetchImpl,
      })
      await session.request()
      expect(session.view().phase, item.name).toBe(`error`)
      expect(session.view().statusText, item.name).toBe(item.statusText ?? THEME_RECOMMEND_ERROR)
      expect(session.view().themeIds, item.name).toEqual([])
      expect(session.view().showRecommendedSub, item.name).toBe(false)
      expect(errors, item.name).toEqual([item.message])
    }
  })

  it(`调用方中途取消与超时、断网不是同一类`, async () => {
    const session = createThemeRecommendationSession({
      enabled: true,
      endpoint: `http://127.0.0.1:8790`,
      readMarkdown: () => `# 标题\n\n一段可以拿来排序的正文。`,
      confirm: () => true,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(`abort`, () => {
          const error = new Error(`aborted`)
          error.name = `AbortError`
          reject(error)
        })
      }),
    })
    const running = session.request()
    session.clear()
    await running
    expect(session.view().phase).toBe(`idle`)
    expect(session.view().themeIds).toEqual([])
    expect(session.view().statusText).toBe(``)
  })

  it(`请求遥测只有分桶，没有正文`, () => {
    const input = extractRecommendationInput(`# 独特标题句子\n\n独特正文句子，不要进遥测。`)
    const props = themeRecommendRequestProps(input)
    const flat = JSON.stringify(props)
    expect(flat).not.toContain(`独特标题句子`)
    expect(flat).not.toContain(`独特正文句子`)
    expect(props.chars).toBe(input.structure.charsBucket)
    expect(Object.keys(props).sort()).toEqual([`chars`, `codeBlocks`, `headings`, `images`, `lists`, `paragraphs`])
  })
})
