import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import {
  recommendationContentSignature,
  requestThemeRecommendation,
} from '@/services/theme-recommendation'
import {
  buildThemeEvalReport,
  buildThemeRecommendationRequest,
  CHARS_BUCKETS,
  charsBucketFor,
  describeThemeRecommendationRequest,
  extractRecommendationInput,
  FORMALITY_CRITERIA,
  FORMALITY_SCORE_INSTRUCTIONS,
  GENRE_CHOICE_INSTRUCTIONS,
  GENRE_CRITERIA,
  isAmbiguousThemeCase,
  isPathInsideRoot,
  median,
  parseThemeEvalArgs,
  readThemeEvalCase,
  scrubEvalText,
  SIGNAL_CRITERIA,
  SIGNAL_NOUL_INSTRUCTIONS,
  sortThemeProbabilities,
  summarizeThemeEval,
  THEME_CHOICE_INSTRUCTIONS,
  THEME_EVAL_QUESTION_IDS,
  themeRecommendationCatalog,
  TYPESAFE_THEME_MODEL,
  unicodeLength,
} from '@/utils/theme-recommendation'
import cases from './fixtures/theme-recommendation-cases.json' with { type: 'json' }

const EXPECTED_CRITERIA = [
  ['default', '编辑黑白', 'High-contrast monochrome editorial layout for opinion columns, commentary, interviews, and general-purpose public-account articles.'],
  ['magazine', '奢刊衬线', 'Premium serif editorial style for fashion, profiles, luxury brands, and polished brand storytelling.'],
  ['press', '复古铅印', 'Vintage letterpress and newspaper style for book reviews, history, humanities, and cultural essays.'],
  ['insight', '行业洞察', 'Calm professional report style for industry analysis, research findings, market trends, and business insight.'],
  ['launch', '产品发布', 'Crisp card-based product style for product launches, feature announcements, release notes, and startup updates.'],
  ['brief', '对照简报', 'Light product-page style with bold headlines, soft rounded cards, and hairline tables for product comparisons, model reviews, spec sheets, and pricing explainers.'],
  ['legal', '琥珀手册', 'Refined warm business style for brand stories, commercial narratives, professional services, and premium guides.'],
  ['cyber', '霓虹粗野', 'Bold high-contrast expressive style for technology trends, youth culture, strong opinions, and experimental content.'],
  ['blueprint', '蓝图工程', 'Dark engineering blueprint style for software architecture, technical plans, systems thinking, and developer documentation.'],
  ['terminal', '绿屏极客', 'Dark terminal-inspired style for coding tutorials, command-line guides, security notes, and highly technical walkthroughs.'],
  ['minimalist', '留白日记', 'Airy restrained style for personal essays, lifestyle writing, calm brand content, and reflective narratives.'],
  ['academic', '研究论文', 'Formal research-paper style for methods, evidence-heavy analysis, academic summaries, and rigorous long-form reports.'],
  ['swiss', '瑞士网格', 'Precise modernist grid style for design critique, project retrospectives, portfolios, and structured creative work.'],
  ['ink', '水墨留白', 'Chinese ink-wash style for cultural essays, biographies, traditional arts, philosophy, and literary reflection.'],
  ['vermilion', '朱砂古卷', 'Traditional vermilion scroll style for festivals, heritage, classical culture, ceremonies, and Chinese seasonal topics.'],
  ['xuan', '宣纸信笺', 'Warm rice-paper letter style for letters, memoirs, intimate essays, poetry, and gentle narrative writing.'],
  ['porcelain', '青花瓷韵', 'Blue-and-white porcelain style for crafts, museums, aesthetics, traditional design, and cultural education.'],
  ['bloom', '花期柔粉', 'Soft floral style for beauty, relationships, emotional wellness, women-focused lifestyle, and gentle personal stories.'],
  ['candy', '糖果手账', 'Playful notebook style for checklists, beginner education, parenting, light science, and friendly how-to content.'],
  ['pop', '波普撞色', 'Energetic pop style for campaigns, event promotion, calls to action, sales activities, and highly shareable content.'],
  ['neon', '荧光夜行', 'Dark neon nightlife style for entertainment, music, gaming, urban youth culture, and trend-driven topics.'],
  ['sequence', '编号索引', 'Automatically numbered chapter style for tutorials, frameworks, step-by-step methods, courses, and structured guides.'],
  ['gallery', '展签白盒', 'Museum-label white-space style for portfolios, photography, exhibitions, visual work, and design essays.'],
  ['scoreboard', '赛报计分', 'Sports scoreboard style for match reports, rankings, competitions, statistics, and performance recaps.'],
] as const

const GENRE_PREFIX_COUNTS: Record<string, number> = {
  'technical-tutorial-': 2,
  'opinion-column-': 2,
  'brand-story-': 2,
  'culture-essay-': 2,
  'research-report-': 2,
  'event-promotion-': 2,
  'list-education-': 2,
  'sports-ranking-': 2,
  'emotional-lifestyle-': 2,
  'other-': 2,
  'ambiguous-': 4,
}

describe('主题推荐抽取', () => {
  it('去掉图片、链接 URL、HTML 和文件路径', () => {
    const input = extractRecommendationInput([
      '# 图',
      '',
      '看见 ![封面](https://cdn.example.com/a.png) 之后。',
      '',
      '详见 [说明](https://example.com/docs/path) 和 /tmp/not-a-real-draft.md 。',
      '',
      '<script>SECRET_HTML</script>',
      '<p>段落里有 <img src="https://cdn.example.com/b.png"> 字。</p>',
      '',
      '![本地](/home/example/drafts/private.md)',
    ].join('\n'))
    const flat = `${input.title}\n${input.paragraphs.join('\n')}`

    expect(flat).not.toContain('https://')
    expect(flat).not.toContain('example.com')
    expect(flat).not.toContain('/tmp/not-a-real-draft.md')
    expect(flat).not.toContain('/home/example/drafts/private.md')
    expect(flat).not.toContain('SECRET_HTML')
    expect(flat).not.toContain('<img')
    expect(flat).not.toContain('![')
    expect(input.paragraphs.join('\n')).toContain('说明')
    expect(input.paragraphs.join('\n')).toContain('看见')
    expect(input.paragraphs.join('\n')).toContain('段落里有')
    expect(input.structure.imageCount).toBe(3)
    expect(input).not.toHaveProperty('path')
  })

  it('测试里单独构造的文件路径不会进入请求', () => {
    const paths = [
      '/tmp/example.md',
      '/home/example/draft.md',
      'C:\\example\\draft.md',
      'file:///example/draft.md',
    ]
    const markdown = [
      '# 路径清洗',
      '',
      `稿一在 ${paths[0]} ，稿二在 ${paths[1]} 。`,
      '',
      `另一份是 ${paths[2]} ，链接是 ${paths[3]} 。`,
    ].join('\n')
    const input = extractRecommendationInput(markdown)
    const request = JSON.stringify(buildThemeRecommendationRequest(input))
    const flat = `${input.title}\n${input.paragraphs.join('\n')}\n${request}`
    for (const path of paths)
      expect(flat).not.toContain(path)
    expect(input.paragraphs.join('\n')).toContain('稿一在')
    expect(input.paragraphs.join('\n')).toContain('另一份是')
  })

  it('去掉代码块正文，只保留前后的普通段落', () => {
    const input = extractRecommendationInput([
      '# 题',
      '',
      '前面。',
      '',
      '```',
      'SECRET_UNCLOSED 后面不应出现。',
    ].join('\n'))

    expect(input.paragraphs).toEqual(['前面。'])
    expect(input.structure.codeBlockCount).toBe(1)
    expect(JSON.stringify(input)).not.toContain('SECRET_UNCLOSED')
  })

  it('闭合代码块不进入段落，列表项也不进入段落', () => {
    const input = extractRecommendationInput([
      '# 标题',
      '',
      '第一段。',
      '',
      '第二段。',
      '',
      '- 列表不该出现在段落里',
      '',
      '第三段。',
      '',
      '```bash',
      'CODE_SECRET',
      '```',
      '',
      '第四段。',
      '',
      '第五段。',
      '',
      '第六段。',
      '',
      '第七段不应出现。',
      '',
      '第八段不应出现。',
    ].join('\n'))

    expect(input.title).toBe('标题')
    expect(input.paragraphs).toEqual(['第一段。', '第二段。', '第三段。', '第四段。', '第五段。', '第六段。'])
    expect(input.structure.codeBlockCount).toBe(1)
    expect(input.structure.listCount).toBe(1)
    expect(input.structure.headingCount).toBe(1)
    expect(JSON.stringify(input)).not.toContain('CODE_SECRET')
    expect(JSON.stringify(input)).not.toContain('列表不该出现在段落里')
    expect(JSON.stringify(input)).not.toContain('第七段不应出现')
  })

  it('引用块里的句子仍作为普通段落送出', () => {
    const input = extractRecommendationInput([
      '# 访',
      '',
      '问过一句。',
      '',
      '> 老街不该只为拍照存在。',
      '',
      '我记下了。',
    ].join('\n'))

    expect(input.paragraphs).toContain('老街不该只为拍照存在。')
    expect(input.paragraphs).toContain('我记下了。')
  })

  it('总文本按 Unicode 码位截到 6000，分桶仍按截断前的全量', () => {
    const emoji = '😀'.repeat(6001)
    const emojiInput = extractRecommendationInput(emoji)
    expect(emojiInput.paragraphs).toHaveLength(1)
    expect(unicodeLength(emojiInput.paragraphs[0])).toBe(6000)
    expect(emojiInput.paragraphs[0].length).toBe(12000)
    expect(emojiInput.structure.charsBucket).toBe('extended')

    const paragraph = '甲'.repeat(1000)
    const longInput = extractRecommendationInput(['# 题', '', ...Array.from({ length: 7 }, () => paragraph)].join('\n\n'))
    const sent = unicodeLength(longInput.title) + longInput.paragraphs.reduce((sum, item) => sum + unicodeLength(item), 0)
    expect(longInput.paragraphs.length).toBeLessThanOrEqual(6)
    expect(sent).toBe(6000)
    expect(longInput.structure.charsBucket).toBe('extended')
  })

  it('字数分桶边界固定', () => {
    expect(CHARS_BUCKETS).toEqual(['empty', 'fragment', 'short', 'standard', 'long', 'extended'])
    expect(charsBucketFor(0)).toBe('empty')
    expect(charsBucketFor(40)).toBe('fragment')
    expect(charsBucketFor(41)).toBe('short')
    expect(charsBucketFor(280)).toBe('short')
    expect(charsBucketFor(281)).toBe('standard')
    expect(charsBucketFor(1200)).toBe('standard')
    expect(charsBucketFor(1201)).toBe('long')
    expect(charsBucketFor(6000)).toBe('long')
    expect(charsBucketFor(6001)).toBe('extended')
  })
})

describe('主题目录与排序', () => {
  it('目录正好 24 项，且与 themeOptions 的 id 和中文名全等', () => {
    expect(themeRecommendationCatalog).toHaveLength(24)
    expect(themeRecommendationCatalog.map(entry => entry.id)).toEqual(themeOptions.map(option => option.value))
    expect(themeRecommendationCatalog.map(entry => entry.label)).toEqual(themeOptions.map(option => option.label))
    expect(themeRecommendationCatalog.map(entry => [entry.id, entry.label, entry.criteria])).toEqual(EXPECTED_CRITERIA.map(item => [...item]))
  })

  it('概率降序，同分按 themeOptions 原顺序', () => {
    const tied = Object.fromEntries(themeOptions.map(option => [option.value, 0.2]))
    expect(sortThemeProbabilities(tied).map(item => item.id)).toEqual(themeOptions.map(option => option.value))

    const mixed = Object.fromEntries(themeOptions.map(option => [option.value, 0.01]))
    mixed.press = 0.4
    mixed.default = 0.4
    mixed.scoreboard = 0.9
    const sorted = sortThemeProbabilities({ ...mixed, 'not-a-theme': 1 })
    expect(sorted).toHaveLength(24)
    expect(sorted.map(item => item.id)).not.toContain('not-a-theme')
    expect(sorted[0]).toEqual({ id: 'scoreboard', probability: 0.9 })
    expect(sorted[1].id).toBe('default')
    expect(sorted[2].id).toBe('press')
    expect(sorted.find(item => item.id === 'magazine')?.probability).toBe(0.01)
    expect(sortThemeProbabilities({ default: 0.7 }).find(item => item.id === 'ink')?.probability).toBe(0)
  })
})

describe('评测请求与报告', () => {
  it('四个问题的指令和 criteria 逐字固定', () => {
    const request = buildThemeRecommendationRequest(extractRecommendationInput('# 题\n\n一段。'))
    expect(request.model).toBe('jev-1.13.0')
    expect(request.model).toBe(TYPESAFE_THEME_MODEL)
    expect(Object.keys(request.questions)).toEqual([...THEME_EVAL_QUESTION_IDS])
    expect(request.questions.theme.instructions).toBe(THEME_CHOICE_INSTRUCTIONS)
    expect(request.questions.theme.instructions).toBe('Choose the existing visual theme that best fits the article\'s subject, genre, tone, and structure. Judge semantic fit only. Do not infer CSS details from theme ids. Every listed option is available.')
    expect(request.questions.genre.instructions).toBe(GENRE_CHOICE_INSTRUCTIONS)
    expect(request.questions.genre.instructions).toBe('Classify the article into the single closest editorial genre.')
    expect(request.questions.genre.criteria).toEqual(GENRE_CRITERIA)
    expect(request.questions.formality.instructions).toBe(FORMALITY_SCORE_INSTRUCTIONS)
    expect(request.questions.formality.instructions).toBe('Rate the article\'s editorial formality.')
    expect(request.questions.formality.criteria).toEqual([...FORMALITY_CRITERIA])
    expect(request.questions.has_enough_signal.instructions).toBe(SIGNAL_NOUL_INSTRUCTIONS)
    expect(request.questions.has_enough_signal.instructions).toBe('Does the article contain enough topic, genre, and tone information to make a meaningful preference among the available visual themes?')
    expect(request.questions.has_enough_signal.criteria).toEqual(SIGNAL_CRITERIA)
    expect(request.questions.genre.criteria.technical_tutorial).toBe('Technical tutorial, software guide, engineering explanation, or step-by-step technical instruction')
    expect(request.questions.genre.criteria.other).toBe('None of the listed genres is a meaningful fit')
    expect(request.questions.formality.criteria[0]).toBe('Conversational or personal writing with an informal voice.')
    expect(request.questions.formality.criteria[2]).toBe('Formal report, research, policy, legal, or highly professional writing.')
    expect(request.questions.has_enough_signal.criteria.false).toBe('The text is too short, generic, fragmentary, or ambiguous to support a meaningful visual-theme preference.')
    expect(Object.keys(request.state.structure).sort()).toEqual(['charsBucket', 'codeBlockCount', 'headingCount', 'imageCount', 'listCount'])
    expect(JSON.stringify(request)).not.toContain(themeOptions[0].defaultPrimaryColor)
    expect(JSON.stringify(request)).not.toContain('编辑黑白')
  })

  it('脱敏形状不含正文', () => {
    const described = describeThemeRecommendationRequest('# 题\n\n一段独特的句子不该出现在形状里。')
    const flat = JSON.stringify(described)
    expect(flat).not.toContain('一段独特的句子')
    expect(described.questions.map(question => question.id)).toEqual([...THEME_EVAL_QUESTION_IDS])
    expect(described.totalTextChars).toBe(described.titleChars + described.paragraphChars.reduce((sum, count) => sum + count, 0))
  })

  it('报告只保留判断字段，不带 key、header 或全文', () => {
    const secret = 'sk-test-DO-NOT-LEAK-123456'
    const markdown = cases[0].markdown
    const probabilities = Object.fromEntries(themeOptions.map(option => [option.value, 0.01]))
    probabilities.terminal = 0.5
    const body = {
      model: 'jev-1.13.0',
      answers: {
        theme: { type: 'choice', choice: 'terminal', probabilities, confidence: 0.42 },
        genre: { type: 'choice', choice: 'technical_tutorial', probabilities: { technical_tutorial: 0.8 }, confidence: 0.5 },
        formality: { type: 'score', score: 1.2, legend: { 0: 'a', 1: 'b', 2: 'c' }, probabilities: { 0: 0.1, 1: 0.7, 2: 0.2 }, confidence: 0.4 },
        has_enough_signal: { type: 'noul', noul: 0.81 },
      },
      usage: { input_tokens: 1200, output_tokens: 40 },
      authorization: `Bearer ${secret}`,
      markdown,
    }
    const leaked = readThemeEvalCase({
      id: 'technical-tutorial-01',
      repeat: 1,
      attempts: 1,
      acceptableTop3: ['terminal', 'sequence'],
      latencyMs: 80,
      body,
      error: `upstream Authorization: Bearer ${secret}`,
      secret,
    })
    const report = buildThemeEvalReport({
      evaluatedAt: '2026-09-22T00:00:00.000Z',
      repeat: 1,
      cases: [leaked],
      secret,
    })
    const flat = JSON.stringify(report)
    expect(flat).not.toContain(secret)
    expect(flat).not.toContain(markdown)
    expect(flat).not.toContain('Authorization')
    expect(flat).not.toContain('Bearer')
    expect(leaked.top3Hit).toBeNull()
    expect(scrubEvalText(`Authorization: Bearer ${secret}`, secret)).toBe('[redacted]')
  })

  it('命中只看 top3 与可接受集合是否相交', () => {
    const probabilities = Object.fromEntries(themeOptions.map(option => [option.value, 0.01]))
    probabilities.default = 0.5
    const hit = readThemeEvalCase({
      id: 'opinion-column-01',
      repeat: 1,
      attempts: 1,
      acceptableTop3: ['default', 'press'],
      latencyMs: 10,
      body: sampleBody(probabilities, 'opinion_column', 0.9),
    })
    expect(hit.top3Hit).toBe(true)
    expect(hit.top3[0].id).toBe('default')
    expect(hit.model).toBe('jev-1.13.0')
    expect(hit.inputTokens).toBe(10)

    probabilities.default = 0.01
    probabilities.neon = 0.6
    const miss = readThemeEvalCase({
      id: 'sports-ranking-01',
      repeat: 1,
      attempts: 1,
      acceptableTop3: ['scoreboard'],
      latencyMs: 10,
      body: sampleBody(probabilities, 'sports_ranking', 0.2),
    })
    expect(miss.top3Hit).toBe(false)
  })

  it('汇总只给样本计数，不写阈值', () => {
    const summary = summarizeThemeEval([
      sampleRow('opinion-column-01', true, 'opinion_column', 0.8, 100, 10),
      sampleRow('opinion-column-02', false, 'opinion_column', 0.7, 300, 30),
      sampleRow('ambiguous-01', false, 'other', 0.2, 200, 5),
      sampleRow('ambiguous-02', true, 'other', 0.4, 400, 7),
    ])
    expect(summary.overallTop3Hit).toEqual({ hits: 2, of: 4 })
    expect(summary.clearTop3Hit).toEqual({ hits: 1, of: 2 })
    expect(summary.ambiguousHasEnoughSignal.of).toBe(2)
    expect(summary.ambiguousHasEnoughSignal.mean).toBeCloseTo(0.3, 10)
    expect(summary.latencyMs).toEqual({ mean: 250, median: 250, of: 4 })
    expect(summary.totalInputTokens).toBe(52)
    expect(summary.byGenre).toEqual([
      { genre: 'opinion_column', hits: 1, of: 2 },
      { genre: 'other', hits: 1, of: 2 },
    ])
    expect(summary).not.toHaveProperty('threshold')
    expect(median([1, 3, 100])).toBe(3)
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(isAmbiguousThemeCase('ambiguous-01')).toBe(true)
    expect(isAmbiguousThemeCase('other-01')).toBe(false)
  })

  it('命令参数默认一次，repeat 上限是 3', () => {
    expect(parseThemeEvalArgs([])).toMatchObject({ dryRun: false, caseId: null, repeat: 1, outPath: '/tmp/mobi-typesafe-theme-eval.json' })
    expect(parseThemeEvalArgs(['--dry-run', '--case', 'opinion-column-01', '--repeat', '2']).repeat).toBe(2)
    expect(() => parseThemeEvalArgs(['--repeat', '4'])).toThrow(/1 到 3/)
    expect(() => parseThemeEvalArgs(['--repeat', '0'])).toThrow(/1 到 3/)
    expect(isPathInsideRoot('/repo/file', '/repo')).toBe(true)
    expect(isPathInsideRoot('/repo-evil/file', '/repo')).toBe(false)
  })
})

describe('主题推荐 fixture', () => {
  it('24 条短稿、十种体裁和四条模糊稿都合法', () => {
    expect(cases).toHaveLength(24)
    const ids = cases.map(item => item.id)
    expect(new Set(ids).size).toBe(24)
    const themeIds = new Set(themeOptions.map(option => option.value))
    for (const item of cases) {
      expect(Object.keys(item).sort()).toEqual(['acceptableTop3', 'id', 'markdown', 'note', 'title'])
      expect(item.note.length).toBeGreaterThan(0)
      expect(item.markdown).toMatch(/[\u4E00-\u9FFF]/)
      expect(item.acceptableTop3.length).toBeGreaterThanOrEqual(1)
      expect(item.acceptableTop3.length).toBeLessThanOrEqual(5)
      expect(new Set(item.acceptableTop3).size).toBe(item.acceptableTop3.length)
      for (const themeId of item.acceptableTop3)
        expect(themeIds.has(themeId)).toBe(true)
    }
    for (const [prefix, count] of Object.entries(GENRE_PREFIX_COUNTS))
      expect(ids.filter(id => id.startsWith(prefix))).toHaveLength(count)
    expect(ids.filter(id => isAmbiguousThemeCase(id))).toHaveLength(4)
  })

  it('每条请求都不含 URL、代码块密文、文件路径、色值和中文主题名', () => {
    for (const item of cases) {
      const input = extractRecommendationInput(item.markdown)
      const request = buildThemeRecommendationRequest(input)
      const flat = JSON.stringify(request)
      const sent = unicodeLength(input.title) + input.paragraphs.reduce((sum, paragraph) => sum + unicodeLength(paragraph), 0)
      expect(input.paragraphs.length).toBeLessThanOrEqual(6)
      expect(sent).toBeLessThanOrEqual(6000)
      expect(flat).not.toContain('https://')
      expect(flat).not.toContain('SECRET_FENCE_9f3a')
      expect(item.markdown).not.toMatch(/\/tmp\/|\/Users\/|\/home\/|file:\/\/|[A-Za-z]:\\/)
      expect(item.markdown).not.toMatch(/device_id|anon_id|session_id/)
      expect(flat).not.toContain(themeOptions[0].defaultPrimaryColor)
      expect(flat).not.toContain('编辑黑白')
      expect(input.title).toBe(item.title)
    }
    const command = extractRecommendationInput(fixture('technical-tutorial-01').markdown)
    expect(command.structure.codeBlockCount).toBeGreaterThanOrEqual(1)
    const museum = extractRecommendationInput(fixture('culture-essay-02').markdown)
    expect(museum.structure.imageCount).toBeGreaterThanOrEqual(1)
    const festival = extractRecommendationInput(fixture('culture-essay-01').markdown)
    expect(festival.structure.imageCount).toBeGreaterThanOrEqual(1)
    const parenting = extractRecommendationInput(fixture('list-education-01').markdown)
    expect(parenting.structure.listCount).toBe(3)
    const review = extractRecommendationInput(fixture('opinion-column-01').markdown)
    expect(review.paragraphs).toContain('老街不该只为拍照存在。')
  })
})

function workerResult() {
  return {
    model: 'jev-1.13.0',
    themes: [
      { id: 'blueprint', probability: 0.7 },
      { id: 'terminal', probability: 0.2 },
      { id: 'sequence', probability: 0.1 },
    ],
    confidence: 0.66,
    genre: 'technical_tutorial',
    formality: 2,
    hasEnoughSignal: 0.81,
    usage: { input_tokens: 20, output_tokens: 4 },
  }
}

describe('主题推荐 Web service', () => {
  it('只提交抽取后的标题、段落和结构', async () => {
    let body = ''
    const markdown = [
      '# 标题',
      '',
      '看见 ![封面](https://cdn.example.com/a.png) 之后。',
      '',
      '```',
      'SECRET_CODE',
      '```',
      '',
      '正文段落。',
    ].join('\n')
    const outcome = await requestThemeRecommendation({
      markdown,
      endpoint: 'http://127.0.0.1:8790',
      fetchImpl: async (_url, init) => {
        body = String(init?.body ?? '')
        return new Response(JSON.stringify(workerResult()), { status: 200 })
      },
    })
    expect(outcome.ok).toBe(true)
    const posted = JSON.parse(body)
    expect(posted).toEqual(extractRecommendationInput(markdown))
    expect(body).not.toContain('https://')
    expect(body).not.toContain('SECRET_CODE')
    expect(Object.keys(posted).sort()).toEqual(['paragraphs', 'structure', 'title'])
  })

  it('调用方 abort 后不再发请求', async () => {
    const controller = new AbortController()
    controller.abort()
    let called = false
    const outcome = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      signal: controller.signal,
      fetchImpl: async () => {
        called = true
        return new Response('{}', { status: 200 })
      },
    })
    expect(called).toBe(false)
    expect(outcome).toEqual({ ok: false, reason: 'abort' })
  })

  it('超过时限记为 timeout', async () => {
    const outcome = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      timeoutMs: 20,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      }),
    })
    expect(outcome).toEqual({ ok: false, reason: 'timeout' })
  })

  it('返回了 24 套之外的 theme id 就拒绝', async () => {
    const outcome = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      fetchImpl: async () => new Response(JSON.stringify({
        ...workerResult(),
        themes: [
          { id: 'not-a-theme', probability: 0.5 },
          { id: 'blueprint', probability: 0.3 },
          { id: 'ink', probability: 0.2 },
        ],
      }), { status: 200 }),
    })
    expect(outcome).toEqual({ ok: false, reason: 'invalid' })
  })

  it('内容签名变了就丢掉这次结果', async () => {
    const markdown = '# 标题\n\n原来的段落'
    let current = recommendationContentSignature(markdown)
    const outcome = await requestThemeRecommendation({
      markdown,
      endpoint: 'http://127.0.0.1:8790',
      readSignature: () => current,
      fetchImpl: async () => {
        current = recommendationContentSignature('# 标题\n\n改过的段落')
        return new Response(JSON.stringify(workerResult()), { status: 200 })
      },
    })
    expect(outcome).toEqual({ ok: false, reason: 'stale' })
    expect(JSON.stringify(outcome)).not.toContain('blueprint')
    expect(recommendationContentSignature(markdown)).not.toBe(markdown)
  })

  it('请求过程中 abort、超时、断网、429 和其它非 2xx 各走各的失败', async () => {
    const controller = new AbortController()
    const aborted = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      signal: controller.signal,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
        controller.abort()
      }),
    })
    expect(aborted).toEqual({ ok: false, reason: 'abort' })

    const timedOut = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      timeoutMs: 20,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        })
      }),
    })
    expect(timedOut).toEqual({ ok: false, reason: 'timeout' })

    const offline = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    expect(offline).toEqual({ ok: false, reason: 'network' })

    const limited = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      fetchImpl: async () => new Response('nope', { status: 429 }),
    })
    expect(limited).toEqual({ ok: false, reason: 'http', status: 429 })

    const failed = await requestThemeRecommendation({
      markdown: '# 标题\n\n段落',
      endpoint: 'http://127.0.0.1:8790',
      fetchImpl: async () => new Response('nope', { status: 500 }),
    })
    expect(failed).toEqual({ ok: false, reason: 'http', status: 500 })
    expect(JSON.stringify(failed)).not.toContain('blueprint')
  })
})

function sampleBody(probabilities: Record<string, number>, genre: string, signal: number, inputTokens = 10) {
  return {
    model: 'jev-1.13.0',
    answers: {
      theme: { type: 'choice', choice: 'default', probabilities, confidence: 0.2 },
      genre: { type: 'choice', choice: genre, probabilities: { [genre]: 0.7 }, confidence: 0.4 },
      formality: { type: 'score', score: 1, legend: {}, probabilities: { 0: 0, 1: 1, 2: 0 }, confidence: 0.5 },
      has_enough_signal: { type: 'noul', noul: signal },
    },
    usage: { input_tokens: inputTokens, output_tokens: 4 },
  }
}

function fixture(id: string) {
  const found = cases.find(item => item.id === id)
  if (!found)
    throw new Error(id)
  return found
}

function sampleRow(id: string, hit: boolean, genre: string, signal: number, latencyMs: number, inputTokens: number) {
  return readThemeEvalCase({
    id,
    repeat: 1,
    attempts: 1,
    acceptableTop3: hit ? ['default'] : ['ink'],
    latencyMs,
    body: sampleBody({ default: hit ? 0.9 : 0.01, scoreboard: hit ? 0.01 : 0.9 }, genre, signal, inputTokens),
  })
}
