import type { RewriteIntensity, RewriteLength } from '@/services/ai/rewrite-presets'
import { describe, expect, it } from 'vitest'
import { AI_TABOOS, BUILTIN_PRESETS, TABOOS } from '@/services/ai/rewrite-presets'
import { buildWholeMessages } from '@/services/ai/whole-prompts'

const base = {
  preset: BUILTIN_PRESETS[0],
  intensity: `heavy` as RewriteIntensity,
  length: `keep` as RewriteLength,
  allowDetail: true,
  extra: ``,
  title: `咖啡店的一天`,
  chunk: `第一段。\n\n[[KEEP-1]]\n\n第二段。`,
  first: true,
  last: true,
  requireTitle: true,
  prefix: undefined as string | undefined,
}
const intensities: RewriteIntensity[] = [`light`, `medium`, `heavy`]
const lengths: RewriteLength[] = [`keep`, `shrink`, `expand`]

function system(overrides: Partial<typeof base> = {}) {
  return buildWholeMessages({ ...base, ...overrides })[0].content
}

function user(overrides: Partial<typeof base> = {}) {
  return buildWholeMessages({ ...base, ...overrides })[1].content
}

describe(`tABOOS 拆分`, () => {
  it(`tABOOS 由「不增加原文没有的事实和数据；」加 AI_TABOOS 拼成，最终字符串不变`, () => {
    expect(TABOOS).toBe(`不增加原文没有的事实和数据；不用「值得注意的是」「总而言之」「赋能」「此外」这类 AI 腔连接词；不堆砌排比和破折号。`)
    expect(TABOOS).toBe(`不增加原文没有的事实和数据；${AI_TABOOS}`)
    expect(AI_TABOOS).not.toContain(`不增加`)
  })
})

describe(`buildWholeMessages`, () => {
  it(`消息是一条系统提示加一条用户消息，任务代号在第一行`, () => {
    const messages = buildWholeMessages(base)
    expect(messages.map(message => message.role)).toEqual([`system`, `user`])
    expect(system().split(`\n`)[0]).toBe(`任务代号：rewrite-whole`)
  })

  it(`六个预设 × 三档力度 × 三种篇幅 × 允许与否细节：关键句都在`, () => {
    for (const preset of BUILTIN_PRESETS) {
      for (const intensity of intensities) {
        for (const length of lengths) {
          for (const allowDetail of [true, false]) {
            const text = system({ preset, intensity, length, allowDetail })
            expect(text).toContain(`任务代号：rewrite-whole`)
            expect(text).toContain(`资深中文公众号编辑`)
            expect(text).toContain(`风格要求（${preset.name}）：${preset.prompt}`)
            expect(text).toContain({ light: `力度：轻改`, medium: `力度：适中`, heavy: `力度：大改` }[intensity])
            expect(text).toContain({ keep: `篇幅：与原文相当`, shrink: `篇幅：精简`, expand: `篇幅：扩写` }[length])
            expect(text).toContain(allowDetail ? `可以补充场景、例子、类比` : `靠把隐含的逻辑讲明白`)
            expect(text).not.toContain(allowDetail ? `靠把隐含的逻辑讲明白` : `可以补充场景、例子、类比`)
            expect(text).toContain(`AI 腔`)
            expect(text).toContain(`不要输出 JSON`)
          }
        }
      }
    }
  })

  it(`提示词里不出现 $ 和 ~ 两个字符`, () => {
    for (const intensity of intensities) {
      for (const length of lengths) {
        for (const allowDetail of [true, false]) {
          for (const requireTitle of [true, false]) {
            const text = system({ intensity, length, allowDetail, requireTitle, extra: `` })
            expect(text).not.toContain(`$`)
            expect(text).not.toContain(`~`)
          }
        }
      }
    }
  })

  it(`角色：要一眼看出结构和表达都变了，只换同义词、调句子顺序不算`, () => {
    const text = system()
    expect(text).toContain(`不是润色`)
    expect(text).toContain(`一眼看出结构和表达都变了`)
    expect(text).toContain(`同义词替换`)
    expect(text).toContain(`必须重写，不能原样保留`)
  })

  it(`风格行后有优先级一行：风格只管语气和措辞，篇幅优先于力度`, () => {
    const lines = system().split(`\n`)
    const styleAt = lines.findIndex(line => line.startsWith(`风格要求（`))
    expect(lines[styleAt + 1]).toBe(`风格要求只管语气和措辞。凡是涉及能否增加内容、篇幅长短的，以「篇幅」「细节」为准；与「力度」冲突时，篇幅优先。`)
  })

  it(`力度文案`, () => {
    expect(system({ intensity: `light` })).toContain(`保持原有的段落顺序和整体结构，逐句润色`)
    expect(system({ intensity: `light` })).toContain(`大部分句子都应有改动`)
    expect(system({ intensity: `medium` })).toContain(`调整段落顺序，拆分或合并段落，补过渡`)
    expect(system({ intensity: `medium` })).toContain(`二级标题（## ）分小节`)
    expect(system({ intensity: `medium` })).toContain(`几乎每个段落都应有实质改动`)
    expect(system({ intensity: `heavy` })).toContain(`先想清楚这篇文章要对谁说什么`)
    expect(system({ intensity: `heavy` })).toContain(`新增段落`)
    expect(system({ intensity: `heavy` })).toContain(`句子一律重写，不沿用原文句式`)
  })

  it(`篇幅文案`, () => {
    expect(system({ length: `keep` })).toContain(`约 1 到 1.3 倍`)
    expect(system({ length: `keep` })).toContain(`不要为了篇幅注水`)
    expect(system({ length: `shrink` })).toContain(`2/3`)
    expect(system({ length: `expand` })).toContain(`1.5 到 2 倍`)
  })

  it(`精简时提示词自洽：不让加段落、不补例子，篇幅高于力度和细节，整段里没有「新增段落」`, () => {
    for (const intensity of intensities) {
      for (const allowDetail of [true, false]) {
        const text = system({ intensity, allowDetail, length: `shrink` })
        expect(text).not.toContain(`新增段落`)
        expect(text).toContain(`不补例子`)
        expect(text).toContain(`篇幅要求高于「力度」和「细节」里关于新增内容的说法`)
      }
    }
  })

  it(`细节开：补场景、例子，虚构场景写成设想，不编造可核查的数据和出处，不改变观点`, () => {
    const text = system({ allowDetail: true })
    expect(text).toContain(`可以补充场景、例子、类比、对比和背景解释`)
    expect(text).toContain(`「比如」「假设」`)
    expect(text).toContain(`不要写成作者亲身经历`)
    expect(text).toContain(`不要编造可核查的数据、机构名称、人名、引文和出处`)
    expect(text).toContain(`不改变作者的观点、立场和结论`)
  })

  it(`细节关：不增加事实，靠讲明白逻辑、补过渡和小结来充实；与扩写同时出现时仍在`, () => {
    for (const length of lengths) {
      const text = system({ allowDetail: false, length })
      expect(text).toContain(`不增加原文没有的事实、数据和例子`)
      expect(text).toContain(`要充实，靠把隐含的逻辑讲明白、补过渡和小结、用更具体的表达、重新组织结构`)
    }
    expect(system({ allowDetail: false, length: `expand` })).toContain(`篇幅：扩写`)
  })

  it(`逐段版禁忌里的「不增加事实」不会混进来，AI 腔条目沿用`, () => {
    const text = system({ allowDetail: true })
    expect(text).not.toContain(`不增加原文没有的事实和数据`)
    expect(text).toContain(AI_TABOOS)
  })

  it(`标题：requireTitle 为真＝必须以一级标题开头，没有就拟一个`, () => {
    for (const first of [true, false]) {
      const text = system({ requireTitle: true, first })
      expect(text).toContain(`文章必须以一个一级标题`)
      expect(text).toContain(`原文没有标题，请根据内容拟一个`)
    }
  })

  it(`标题：requireTitle 为假且输入含一级标题＝保留或优化，不要再加新的`, () => {
    const text = system({ requireTitle: false, chunk: `# 原有标题\n\n正文。` })
    expect(text).toContain(`保留或优化原有的一级标题，不要再加新的`)
    expect(text).not.toContain(`文章必须以一个一级标题`)
  })

  it(`标题：requireTitle 为假且输入没有一级标题＝不要输出一级标题`, () => {
    const text = system({ requireTitle: false, chunk: `正文。\n\n[[KEEP-1]]` })
    expect(text).toContain(`不要输出一级标题（这只是文章的一部分）`)
    expect(text).not.toContain(`文章必须以一个一级标题`)
    expect(text).not.toContain(`保留或优化原有的一级标题`)
  })

  it(`标题：围栏里的 # 注释行不算输入里有一级标题`, () => {
    const text = system({ requireTitle: false, chunk: `\`\`\`py\n# 注释\n\`\`\`\n\n正文。` })
    expect(text).toContain(`不要输出一级标题`)
  })

  it(`占位符规则：只在这一块含 [[KEEP- 时才有`, () => {
    const withPlaceholder = system({ chunk: `正文。\n\n[[KEEP-1]]` })
    expect(withPlaceholder).toContain(`每个占位符必须原样保留`)
    expect(withPlaceholder).toContain(`各出现且只出现一次`)
    expect(withPlaceholder).toContain(`单独成行`)
    expect(withPlaceholder).toContain(`可以随内容调整位置`)
    expect(withPlaceholder).toContain(`图、代码、表格要放在它所属的段落附近`)

    const without = system({ chunk: `正文，没有受保护的内容。` })
    expect(without).not.toContain(`占位符`)
    expect(without).not.toContain(`KEEP`)
  })

  it(`换了前缀（KEEP-x7）：说明里的示例是真实形式 [[KEEP-x7-1]]，不再出现 [[KEEP-1]]`, () => {
    const text = system({ prefix: `KEEP-x7`, chunk: `见 [[KEEP-1]] 字面量。\n\n[[KEEP-x7-1]]\n\n正文。` })
    expect(text).toContain(`文中形如 [[KEEP-x7-1]] 的行`)
    expect(text).not.toContain(`[[KEEP-1]]`)
    expect(text).toContain(`每个占位符必须原样保留`)
    // 默认前缀：示例是 [[KEEP-1]]
    expect(system({ chunk: `正文。\n\n[[KEEP-1]]` })).toContain(`文中形如 [[KEEP-1]] 的行`)
  })

  it(`换了前缀时，只有新前缀的占位符才触发占位符规则（字面量 [[KEEP-1]] 不算）`, () => {
    expect(system({ prefix: `KEEP-x7`, chunk: `只有字面量 [[KEEP-1]] 的正文。` })).not.toContain(`占位符`)
  })

  it(`格式：只输出 Markdown 正文，不加说明；不用链接、图片、HTML、表格、代码块和特殊符号；金额和范围的写法`, () => {
    const text = system()
    expect(text).toContain(`完整 Markdown 正文`)
    expect(text).toContain(`不要用代码围栏包住全文`)
    expect(text).toContain(`不要在开头加「以下是……」之类的说明`)
    expect(text).toContain(`不要用链接、图片、HTML、表格、代码块`)
    expect(text).toContain(`反斜杠、==、++ 和 HTML 标签`)
    expect(text).toContain(`金额写成「5 美元」，数值范围写成「5 到 10」`)
  })

  it(`补充要求有内容才带`, () => {
    expect(system({ extra: `保留所有数字` })).toContain(`本次补充要求：保留所有数字`)
    expect(system({ extra: `   ` })).not.toContain(`本次补充要求`)
    expect(system({ extra: `` })).not.toContain(`本次补充要求`)
  })

  it(`自定义预设的提示词拼进风格`, () => {
    const custom = { id: `custom-a`, name: `老板口吻`, prompt: `  像老板一样说话  `, builtin: false }
    expect(system({ preset: custom })).toContain(`风格要求（老板口吻）：像老板一样说话`)
  })

  it(`用户消息：标题、（块位置提示）、说明行、遮罩文本；位置提示在头部，正文后面不附任何话`, () => {
    const only = user({ first: true, last: true })
    expect(only.split(`\n`).slice(0, 2)).toEqual([`文章标题：咖啡店的一天`, `待改写的正文：`])
    expect(only.endsWith(base.chunk)).toBe(true)
    expect(user({ title: ` ` }).split(`\n`)[0]).toBe(`文章标题：（无）`)
  })

  it(`块位置提示：开头、中间、结尾各一句，只有一块时不加`, () => {
    const opening = user({ first: true, last: false })
    expect(opening).toContain(`这是文章的开头部分，后面还有内容。写好开头，不要收尾，不要总结全文。`)
    const middle = user({ first: false, last: false })
    expect(middle).toContain(`这是文章的中间部分：不要写开场白，不要总结收尾，可以用二级标题分节。`)
    const ending = user({ first: false, last: true })
    expect(ending).toContain(`这是文章的结尾部分，自然收束，不要重复前文。`)
    const only = user({ first: true, last: true })
    expect(only).not.toContain(`部分`)

    for (const message of [opening, middle, ending]) {
      const lines = message.split(`\n`)
      expect(lines[0]).toBe(`文章标题：咖啡店的一天`)
      expect(lines[2]).toBe(`待改写的正文：`)
      expect(message.endsWith(base.chunk)).toBe(true)
    }
  })
})
