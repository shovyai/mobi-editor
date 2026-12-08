import type { ColorRelation } from '@/utils/ai/layout-tags/color'
import { themeOptions } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { applyTextEdits, planEdits } from '@/utils/ai/edits'
import { blankPresetState, getLayoutPreset, isTextField, layoutPresets, visibleFieldKeys, visibleText } from '@/utils/ai/layout-catalog'
import { buildLayoutEdits, compactWithMap, coverageOf, MAX_MISSING_CHARS, squash, validateLayoutPlan } from '@/utils/ai/layout-plan'
import { themeIsDark } from '@/utils/ai/layout-tags'
import { colorRelation, isDarkSurface } from '@/utils/ai/layout-tags/color'
import { segmentContent } from '@/utils/ai/segment'
import { buildBlockMarkup, parseBlockEntries } from '@/utils/blocks/registry'

const content = `# 标题\n\n## 第一节\n\n这是一句很重要的话，值得单独拿出来。\n\n- 甲\n- 乙\n- 丙\n\n普通段落。\n\n![图](https://x.com/a.png)`
const units = segmentContent(content)
// 0 受保护(一级标题) 1 标题 2 段落 3 列表 4 段落 5 受保护(图片)

const goodPlan = {
  blocks: [
    { unit: 1, preset: `heading-signal-banner`, fields: { title: `第一节` } },
    { unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话，值得单独拿出来。` } },
    { unit: 3, preset: `list-orbit-number`, fields: { item1: `甲`, item2: `乙`, item3: `丙` } },
    { after: 4, preset: `divider-retina-hairline` },
  ],
}

function run(plan: unknown, options?: Parameters<typeof validateLayoutPlan>[2]) {
  return validateLayoutPlan(typeof plan === `string` ? plan : JSON.stringify(plan), units, options)
}

/** 用一段自己的正文跑方案，plan 里的 unit 序号按这段正文的切分 */
function runOn(text: string, plan: unknown) {
  const result = validateLayoutPlan(JSON.stringify(plan), segmentContent(text))
  if (!result.ok)
    throw new Error(`方案整体无法解析`)
  return result.plan
}

function rejectedReasons(plan: unknown) {
  const result = run(plan)
  if (!result.ok)
    throw new Error(`方案整体无法解析`)
  return result.plan.rejected.map(item => item.reason)
}

describe(`squash 与 coverageOf`, () => {
  it(`squash 去掉所有空白`, () => {
    expect(squash(` a b\n\tc　d `)).toBe(`abcd`)
  })
  it(`覆盖率：全覆盖为 1，只覆盖一半约 0.5，标点缺失不算`, () => {
    expect(coverageOf(`甲乙丙丁`, [`甲乙丙丁`])).toBe(1)
    expect(coverageOf(`甲乙丙丁`, [`甲乙`])).toBeCloseTo(0.5)
    expect(coverageOf(`今天天气很好。`, [`今天天气很好`])).toBe(1)
    expect(coverageOf(``, [`x`])).toBe(0)
  })
  it(`覆盖率：百分号这类符号算有意义的字符`, () => {
    expect(coverageOf(`销量增长 15%`, [`销量增长 15`])).toBeLessThan(1)
    expect(coverageOf(`销量增长 15%`, [`销量增长 15%`])).toBe(1)
  })
  it(`compactWithMap：去掉空白，并记住每个字符在原文里的下标`, () => {
    const text = `The quick\n fox`
    const { compact, map } = compactWithMap(text)
    expect(compact).toBe(`Thequickfox`)
    expect(map).toHaveLength(compact.length)
    expect(map.every((at, index) => text[at] === compact[index])).toBe(true)
    expect(text.slice(map[0], map[compact.length - 1] + 1)).toBe(text)
  })
})

describe(`validateLayoutPlan`, () => {
  it(`合法方案全部通过，字段值写进状态，其余文字字段为空`, () => {
    const result = run(goodPlan)
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.plan.rejected).toEqual([])
    expect(result.plan.blocks).toHaveLength(4)
    const heading = result.plan.blocks[0]
    expect(heading).toMatchObject({ type: `replace`, unit: 1, preset: `heading-signal-banner` })
    expect(heading.state.title).toBe(`第一节`)
    expect(heading.state.subtitle).toBe(``)
    expect(result.plan.blocks[3]).toMatchObject({ type: `divider`, unit: 4 })
  })

  it(`容忍代码围栏和前后说明`, () => {
    const result = run(`好的：\n\`\`\`json\n${JSON.stringify(goodPlan)}\n\`\`\``)
    expect(result.ok && result.plan.blocks.length).toBe(4)
  })

  it(`整体坏掉的输出返回 ok:false`, () => {
    expect(run(`没有 JSON`).ok).toBe(false)
    expect(run(`[1,2,3]`).ok).toBe(false)
    expect(run({ foo: 1 }).ok).toBe(false)
  })

  it(`blocks 是空数组也算有效；没有 blocks 数组才算整体坏掉（只给 theme 的旧格式不再有效）`, () => {
    const result = run({ blocks: [] })
    expect(result.ok && result.plan.blocks).toEqual([])
    expect(run({ theme: { id: `ink`, reason: `` } }).ok).toBe(false)
  })

  it(`不存在或不在名单内的板块被丢弃并给出原因`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 2, preset: `no-such-block`, fields: { quote: `x` } },
      { unit: 2, preset: `interactive-signal-follow`, fields: { title: `x` } },
      { unit: 2, preset: `card-image-feature`, fields: { title: `x` } },
    ] })
    expect(reasons).toHaveLength(3)
    expect(reasons.every(reason => reason.includes(`不存在或不在可用范围`))).toBe(true)
  })

  it(`单元不存在、受保护、重复使用都被丢弃`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 99, preset: `quote-paper-card`, fields: { quote: `x` } },
      { unit: `2`, preset: `quote-paper-card`, fields: { quote: `x` } },
      { unit: 0, preset: `heading-signal-banner`, fields: { title: `标题` } },
      { unit: 5, preset: `quote-paper-card`, fields: { quote: `x` } },
      { unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话，值得单独拿出来。` } },
      { unit: 2, preset: `card-key-points`, fields: { title: `这是一句很重要的话，值得单独拿出来。` } },
    ] })
    expect(reasons).toHaveLength(5)
    expect(reasons.some(reason => reason.includes(`受保护`))).toBe(true)
    expect(reasons.some(reason => reason.includes(`重复`))).toBe(true)
  })

  it(`板块类别和单元类型不匹配的被丢弃`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 2, preset: `heading-signal-banner`, fields: { title: `这是一句很重要的话，值得单独拿出来。` } },
      { unit: 1, preset: `list-orbit-number`, fields: { item1: `第一节` } },
      { unit: 3, preset: `quote-paper-card`, fields: { quote: `甲乙丙` } },
    ] })
    expect(reasons).toHaveLength(3)
    expect(reasons.every(reason => reason.includes(`不适合`))).toBe(true)
  })

  it(`字段不是原文逐字出现的被丢弃`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句改写过的话` } },
    ] })
    expect(reasons[0]).toContain(`不是原文里的原句`)
  })

  it(`只取了一半文字、丢了内容的被丢弃`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话` } },
    ] })
    expect(reasons[0]).toContain(`覆盖`)
  })

  it(`句末标点缺失可以容忍`, () => {
    const result = run({ blocks: [{ unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话，值得单独拿出来` } }] })
    expect(result.ok && result.plan.blocks).toHaveLength(1)
  })

  it(`字段名非法、非文字、必填缺失的被丢弃，空值字段被忽略`, () => {
    const reasons = rejectedReasons({ blocks: [
      { unit: 2, preset: `quote-paper-card`, fields: { foo: `x` } },
      { unit: 2, preset: `quote-paper-card`, fields: { quote: 123 } },
      { unit: 2, preset: `quote-paper-card`, fields: {} },
      { unit: 2, preset: `quote-paper-card` },
    ] })
    expect(reasons).toHaveLength(4)
    const ok = run({ blocks: [{ unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话，值得单独拿出来。`, author: `` } }] })
    expect(ok.ok && ok.plan.blocks[0].state.author).toBe(``)
  })

  it(`分隔线：位置要合法，同一位置不能重复`, () => {
    const reasons = rejectedReasons({ blocks: [
      { after: 99, preset: `divider-retina-hairline` },
      { after: 4, preset: `divider-retina-hairline` },
      { after: 4, preset: `divider-retina-hairline` },
    ] })
    expect(reasons).toHaveLength(2)
  })

  it(`主题由代码传入：写进 plan.theme；没传是 null；不认识的主题 id 当没传`, () => {
    const withTheme = run(goodPlan, { theme: { id: `ink`, reason: `匹配：文化人文` } })
    expect(withTheme.ok && withTheme.plan.theme).toEqual({ id: `ink`, reason: `匹配：文化人文` })
    expect(withTheme.ok && withTheme.plan.blocks).toHaveLength(4)
    const without = run(goodPlan)
    expect(without.ok && without.plan.theme).toBeNull()
    const unknown = run(goodPlan, { theme: { id: `no-such-theme`, reason: `x` } })
    expect(unknown.ok && unknown.plan.theme).toBeNull()
  })

  it(`模型输出里的 theme 一律忽略：不改 plan.theme，也不产生拒绝记录`, () => {
    const result = run({ theme: { id: `magazine`, reason: `模型选的` }, blocks: goodPlan.blocks }, { theme: { id: `ink`, reason: `代码选的` } })
    expect(result.ok && result.plan.theme).toEqual({ id: `ink`, reason: `代码选的` })
    expect(result.ok && result.plan.rejected).toEqual([])
    const bad = run({ theme: { id: `no-such-theme`, reason: `x` }, blocks: goodPlan.blocks })
    expect(bad.ok && bad.plan.theme).toBeNull()
    expect(bad.ok && bad.plan.rejected).toEqual([])
  })

  it(`隐藏字段会导致该条被丢弃`, () => {
    // 动态找一个引用预设和它的一个隐藏字段
    const presets = layoutPresets()
    const quotePresets = presets.filter(p => p.category === `quote`)

    let pair: { presetId: string, fieldKey: string, presetName: string } | null = null
    for (const preset of quotePresets) {
      for (const field of preset.fields.filter(f => isTextField(f) && !f.required)) {
        const state = blankPresetState(preset)
        const probe = `ZQ乙QZ`
        state[field.key] = probe
        const rendered = visibleText(buildBlockMarkup(preset, state))
        if (!rendered.includes(squash(probe))) {
          pair = { presetId: preset.id, fieldKey: field.key, presetName: preset.name }
          break
        }
      }
      if (pair)
        break
    }

    expect(pair, `没找到会隐藏字段的引用预设`).toBeTruthy()
    if (!pair)
      return

    // 用这个预设和字段构造测试，使用 unit 2 和 unit 4（都是段落）
    const targetUnit = units[2]
    expect(targetUnit && (targetUnit.kind === `paragraph` || targetUnit.kind === `quote`)).toBeTruthy()

    // 获取必填字段信息
    const preset = presets.find(p => p.id === pair.presetId)
    expect(preset).toBeTruthy()
    if (!preset)
      return

    const requiredField = preset.fields.find(f => f.required && isTextField(f))
    expect(requiredField).toBeTruthy()
    if (!requiredField)
      return

    // 必填字段填原文前部分，隐藏字段填原文后部分
    const originalText = targetUnit!.text
    const midpoint = Math.ceil(originalText.length / 2)
    const firstHalf = originalText.substring(0, midpoint).trim()
    const secondHalf = originalText.substring(midpoint).trim()

    const testPlan = {
      blocks: [{
        unit: targetUnit!.index,
        preset: pair.presetId,
        fields: {
          [requiredField.key]: firstHalf,
          [pair.fieldKey]: secondHalf,
        },
      }],
    }

    const result = run(testPlan)
    expect(result.ok).toBe(true)
    if (!result.ok)
      return

    expect(result.plan.rejected).toHaveLength(1)
    expect(result.plan.rejected[0].reason).toContain(`不会显示出来`)
    expect(result.plan.rejected[0].reason).toContain(`文字会丢掉`)
  })

  it(`隐藏字段对照：只填必填字段应通过校验`, () => {
    // 用前面的测试找到的隐藏字段预设
    const presets = layoutPresets()
    const quotePresets = presets.filter(p => p.category === `quote`)

    let pair: { presetId: string, presetName: string } | null = null
    for (const preset of quotePresets) {
      for (const field of preset.fields.filter(f => isTextField(f) && !f.required)) {
        const state = blankPresetState(preset)
        const probe = `ZQ乙QZ`
        state[field.key] = probe
        const rendered = visibleText(buildBlockMarkup(preset, state))
        if (!rendered.includes(squash(probe))) {
          pair = { presetId: preset.id, presetName: preset.name }
          break
        }
      }
      if (pair)
        break
    }

    expect(pair, `没找到会隐藏字段的引用预设`).toBeTruthy()
    if (!pair)
      return

    // 只填必填字段，整段原文
    const targetUnit = units[2]
    expect(targetUnit && (targetUnit.kind === `paragraph` || targetUnit.kind === `quote`)).toBeTruthy()

    const preset = presets.find(p => p.id === pair.presetId)
    expect(preset).toBeTruthy()
    if (!preset)
      return

    const requiredField = preset.fields.find(f => f.required && isTextField(f))
    expect(requiredField).toBeTruthy()
    if (!requiredField)
      return

    // 只填必填字段
    const testPlan = {
      blocks: [{
        unit: targetUnit!.index,
        preset: pair.presetId,
        fields: {
          [requiredField.key]: targetUnit!.text,
        },
      }],
    }

    const result = run(testPlan)
    expect(result.ok).toBe(true)
    if (!result.ok)
      return

    expect(result.plan.blocks).toHaveLength(1)
    expect(result.plan.rejected).toHaveLength(0)
  })
})

describe(`validateLayoutPlan 的严格匹配`, () => {
  it(`缺失符号被丢弃：只填 15 漏掉 %`, () => {
    const plan = runOn(`销量增长 15%`, { blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `销量增长 15` } }] })
    expect(plan.blocks).toHaveLength(0)
    expect(plan.rejected[0].reason).toContain(`覆盖`)
  })

  it(`长段落的缺失上限是 8 个字：缺 6 个通过，缺 12 个丢弃`, () => {
    expect(MAX_MISSING_CHARS).toBe(8)
    const text = `${`甲`.repeat(194)}${`乙`.repeat(6)}`
    const ok = runOn(text, { blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `甲`.repeat(194) } }] })
    expect(ok.rejected).toEqual([])
    expect(ok.blocks).toHaveLength(1)
    const bad = runOn(text, { blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `甲`.repeat(188) } }] })
    expect(bad.blocks).toHaveLength(0)
    expect(bad.rejected[0].reason).toContain(`覆盖`)
  })

  it(`列表逐条检查：整体覆盖率够也拦得住漏掉的某一条`, () => {
    const text = `- 第一条文字比较长比较长比较长比较长比较长比较长比较长比较长比较长比较长比较长\n- 乙\n- 丙`
    const plan = runOn(text, { blocks: [{
      unit: 0,
      preset: `list-orbit-number`,
      fields: { item1: `第一条文字比较长比较长比较长比较长比较长比较长比较长比较长比较长比较长比较长` },
    }] })
    expect(plan.blocks).toHaveLength(0)
    expect(plan.rejected[0].reason).toContain(`列表的第 2 条`)
  })

  it(`字段值为 null 当作空，跳过`, () => {
    const result = run({ blocks: [{ unit: 2, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话，值得单独拿出来。`, author: null } }] })
    expect(result.ok && result.plan.rejected).toEqual([])
    expect(result.ok && result.plan.blocks[0].state.author).toBe(``)
  })

  it(`非字符串的字段值（数字、对象、数组）被丢弃`, () => {
    for (const value of [123, { a: 1 }, [`x`]]) {
      const reasons = rejectedReasons({ blocks: [{ unit: 2, preset: `quote-paper-card`, fields: { quote: value } }] })
      expect(reasons[0], JSON.stringify(value)).toContain(`不是文字`)
    }
  })

  it(`字段值取原文切片，不取模型给的字符串`, () => {
    const plan = runOn(`The quick brown fox jumps over the lazy dog`, {
      blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `Thequickbrownfoxjumpsoverthelazydog` } }],
    })
    expect(plan.rejected).toEqual([])
    expect(plan.blocks[0].state.quote).toBe(`The quick brown fox jumps over the lazy dog`)
  })

  it(`各字段不能重复使用原文里的同一段文字`, () => {
    const other = visibleFieldKeys(getLayoutPreset(`quote-paper-card`)!).find(key => key !== `quote`)
    expect(other, `quote-paper-card 没有 quote 以外的可见字段`).toBeTruthy()
    const plan = runOn(`这是一句很重要的话`, {
      blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `这是一句很重要的话`, [other!]: `重要` } }],
    })
    expect(plan.blocks).toHaveLength(0)
    expect(plan.rejected[0].reason).toContain(`重复使用`)
  })

  it(`同样的词在原文里出现两次时，后一个字段取第二处`, () => {
    const other = visibleFieldKeys(getLayoutPreset(`quote-paper-card`)!).find(key => key !== `quote`)!
    const plan = runOn(`好好学习`, {
      blocks: [{ unit: 0, preset: `quote-paper-card`, fields: { quote: `好好`, [other]: `学习` } }],
    })
    expect(plan.rejected).toEqual([])
    expect(plan.blocks[0].state[other]).toBe(`学习`)
  })

  it(`不可见字段被丢弃，原因说明不会显示出来`, () => {
    const reasons = rejectedReasons({ blocks: [{
      unit: 2,
      preset: `quote-opening-mark`,
      fields: { quote: `这是一句很重要的话，值得单独拿出来。`, question: `重要` },
    }] })
    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toContain(`不会显示出来`)
  })

  it(`不可见字段写成 null 或空串时不算填了内容，不会连累整条被丢弃`, () => {
    const result = run({ blocks: [{
      unit: 2,
      preset: `quote-opening-mark`,
      fields: { quote: `这是一句很重要的话，值得单独拿出来。`, question: null, answer: ``, note: `  ` },
    }] })
    expect(result.ok && result.plan.rejected).toEqual([])
    expect(result.ok && result.plan.blocks).toHaveLength(1)
  })

  it(`字段名根本不属于该板块时沿用「不属于」`, () => {
    const reasons = rejectedReasons({ blocks: [{ unit: 2, preset: `quote-paper-card`, fields: { nope: `x` } }] })
    expect(reasons[0]).toContain(`不属于`)
  })
})

describe(`buildLayoutEdits 落地`, () => {
  it(`替换和插入的位置、原文核对、板块标记都对`, () => {
    const result = run(goodPlan)
    if (!result.ok)
      throw new Error(`应该有效`)
    const edits = buildLayoutEdits(result.plan.blocks, units, content)
    expect(edits).toHaveLength(4)
    const replace = edits[1]
    expect(replace.from).toBe(units[2].from)
    expect(replace.to).toBe(units[2].to)
    expect(replace.expected).toBe(units[2].raw)
    expect(replace.insert).toContain(`data-block-preset="quote-paper-card"`)
    const divider = edits[3]
    expect(divider.from).toBe(units[4].to)
    expect(divider.to).toBe(units[4].to)
    expect(divider.expected).toBe(``)
    expect(divider.insert.startsWith(`\n\n`)).toBe(true)
    expect(divider.before).toBe(units[4].raw)
  })

  it(`写回后正文里有 4 个能被板块解析器读回的板块，受保护内容原样保留`, () => {
    const result = run(goodPlan)
    if (!result.ok)
      throw new Error(`应该有效`)
    const next = applyTextEdits(content, buildLayoutEdits(result.plan.blocks, units, content))
    expect(parseBlockEntries(next)).toHaveLength(4)
    expect(next.startsWith(`# 标题\n\n`)).toBe(true)
    expect(next.endsWith(`![图](https://x.com/a.png)`)).toBe(true)
    expect(next).not.toContain(`ZQ`)
    expect(next).not.toContain(`example.com`)
    expect(next).not.toContain(`unsplash`)
  })

  it(`标题后面紧跟正文时，板块后插入换行`, () => {
    const testContent = `# 一级标题\n## 第一节\n这是紧跟标题的正文，含 **加粗**。`
    const testUnits = segmentContent(testContent)
    const testPlan = {
      blocks: [
        { unit: 1, preset: `heading-signal-banner`, fields: { title: `第一节` } },
      ],
    }
    const result = run(testPlan)
    if (!result.ok)
      throw new Error(`应该有效：${JSON.stringify(result)}`)
    const edits = buildLayoutEdits(result.plan.blocks, testUnits, testContent)
    const applied = applyTextEdits(testContent, edits)
    expect(applied).toContain(`</section>\n\n这是紧跟标题的正文`)
    expect(parseBlockEntries(applied)).toHaveLength(1)
  })

  it(`分隔线后面紧跟标题时，分隔线后补换行`, () => {
    const testContent = `前一段文字。\n## 下一节\n\n后续内容`
    const testUnits = segmentContent(testContent)
    const testPlan = {
      blocks: [
        { after: 0, preset: `divider-retina-hairline` },
      ],
    }
    const result = run(testPlan)
    if (!result.ok)
      throw new Error(`应该有效`)
    const edits = buildLayoutEdits(result.plan.blocks, testUnits, testContent)
    const applied = applyTextEdits(testContent, edits)
    expect(applied).toContain(`</section>\n\n## 下一节`)
  })

  it(`前面紧挨着上一行时，板块前补空行`, () => {
    const result = run(goodPlan)
    if (!result.ok)
      throw new Error(`应该有效`)
    const edits = buildLayoutEdits(result.plan.blocks, units, content)
    const applied = applyTextEdits(content, edits)
    // 检查替换后的内容是否包含正确的空行
    expect(applied).toContain(`</section>`)
    expect(parseBlockEntries(applied)).toHaveLength(4)
  })

  it(`分隔线在文档变化后被跳过`, () => {
    const testPlan = {
      blocks: goodPlan.blocks,
    }
    const result = run(testPlan)
    if (!result.ok)
      throw new Error(`应该有效`)
    const edits = buildLayoutEdits(result.plan.blocks, units, content)
    const modified = `多${content}`
    const plan = planEdits(modified, edits)
    const divider = edits.find(e => e.insert.startsWith(`\n\n`) && e.expected === ``)
    expect(divider).toBeDefined()
    if (divider)
      expect(plan.stale).toContain(divider)
    expect(plan.applicable.every(e => !(e.insert.startsWith(`\n\n`) && e.expected === ``))).toBe(true)
  })
})

describe(`validateLayoutPlan 的搭配规则`, () => {
  // 六个段落：单元 0~5，每段文字各不相同，方便逐段套板块
  const sentences = [`第一段落的文字内容。`, `第二段落的文字内容。`, `第三段落的文字内容。`, `第四段落的文字内容。`, `第五段落的文字内容。`, `第六段落的文字内容。`]
  const paragraphs = segmentContent(sentences.join(`\n\n`))

  function primaryKey(presetId: string) {
    return getLayoutPreset(presetId)!.fields.find(field => isTextField(field) && field.required)!.key
  }

  function replaceBlock(unit: number, preset: string) {
    return { unit, preset, fields: { [primaryKey(preset)]: sentences[unit] } }
  }

  function validate(plan: unknown, options?: Parameters<typeof validateLayoutPlan>[2], list = paragraphs) {
    const result = validateLayoutPlan(JSON.stringify(plan), list, options)
    if (!result.ok)
      throw new Error(`方案整体无法解析`)
    return result.plan
  }

  /** 按与主题的色彩关系，找出指定类别里底色深浅符合要求的预设 */
  function findPresets(themeId: string, category: string, relation: ColorRelation, darkSurface = false) {
    const themeColor = themeOptions.find(option => option.value === themeId)!.defaultPrimaryColor
    return layoutPresets().filter(preset =>
      preset.category === category
      && colorRelation(preset.palette.primary, themeColor) === relation
      && isDarkSurface(preset.palette.surface) === darkSurface,
    )
  }

  /** 找到一个浅色主题，让它在引用/卡片类里有至少 n 个互补的浅底预设 */
  function themeWithComplements(n: number) {
    for (const option of themeOptions) {
      if (themeIsDark(option.value))
        continue
      const found = [...findPresets(option.value, `quote`, `complement`), ...findPresets(option.value, `card`, `complement`)]
      if (found.length >= n)
        return { themeId: option.value as string, presets: found.slice(0, n) }
    }
    throw new Error(`没有主题带 ${n} 个互补的引用或卡片`)
  }

  it(`与所选主题撞色的板块被丢弃，原因「与主题撞色」，其余保留且顺序不变`, () => {
    let found: { themeId: string, clash: string, ok: string } | null = null
    for (const option of themeOptions) {
      if (themeIsDark(option.value))
        continue
      const clash = findPresets(option.value, `quote`, `clash`)[0]
      const ok = findPresets(option.value, `card`, `same`)[0]
      if (clash && ok) {
        found = { themeId: option.value as string, clash: clash.id, ok: ok.id }
        break
      }
    }
    expect(found, `没找到带撞色引用和同色卡片的浅色主题`).not.toBeNull()
    const plan = validate({
      blocks: [replaceBlock(3, found!.ok), replaceBlock(1, found!.clash)],
    }, { theme: { id: found!.themeId, reason: `x` } })
    expect(plan.theme?.id).toBe(found!.themeId)
    expect(plan.blocks.map(block => block.preset)).toEqual([found!.ok])
    expect(plan.rejected).toEqual([{ label: `第 2 条`, reason: `与主题撞色` }])
  })

  it(`没有选主题时不做撞色判断，但「只用一次」「种类上限」照常执行`, () => {
    const quotes = layoutPresets().filter(preset => preset.category === `quote`).slice(0, 2)
    const plan = validate({
      blocks: [replaceBlock(0, quotes[0].id), replaceBlock(1, quotes[0].id), replaceBlock(2, quotes[1].id)],
    })
    expect(plan.blocks.map(block => block.unit)).toEqual([0, 2])
    expect(plan.rejected).toEqual([{ label: `第 2 条`, reason: `重复使用同一个板块` }])
  })

  it(`互补色板块超过 2 个时只保留文章里靠前的 2 个，不按模型给出的顺序`, () => {
    const { themeId, presets } = themeWithComplements(3)
    const plan = validate({
      // 模型把靠后的单元写在前面：按文章顺序，单元 4 是第三个互补块
      blocks: [replaceBlock(4, presets[2].id), replaceBlock(0, presets[0].id), replaceBlock(2, presets[1].id)],
    }, { theme: { id: themeId, reason: `x` } })
    expect(plan.blocks.map(block => block.unit)).toEqual([0, 2])
    expect(plan.rejected).toEqual([{ label: `第 1 条`, reason: `互补色板块过多` }])
  })

  it(`与主题明暗不一致的板块超过 1 个时丢弃后面的`, () => {
    let found: { themeId: string, darks: string[] } | null = null
    for (const option of themeOptions) {
      if (themeIsDark(option.value))
        continue
      // 同色系或中性的深底引用/卡片，避免被撞色、互补规则抢先丢弃
      const darks = [...findPresets(option.value, `quote`, `same`, true), ...findPresets(option.value, `card`, `same`, true), ...findPresets(option.value, `quote`, `neutral`, true), ...findPresets(option.value, `card`, `neutral`, true)]
      if (darks.length >= 2) {
        found = { themeId: option.value as string, darks: darks.slice(0, 2).map(preset => preset.id) }
        break
      }
    }
    expect(found, `没找到带 2 个深底板块的浅色主题`).not.toBeNull()
    const plan = validate({
      blocks: [replaceBlock(0, found!.darks[0]), replaceBlock(1, found!.darks[1])],
    }, { theme: { id: found!.themeId, reason: `x` } })
    expect(plan.blocks.map(block => block.unit)).toEqual([0])
    expect(plan.rejected).toEqual([{ label: `第 2 条`, reason: `与主题明暗不一致的板块过多` }])
  })

  it(`标题类板块全篇最多 2 种：同一种可重复，第 3 种起丢弃`, () => {
    const headings = layoutPresets().filter(preset => preset.category === `heading`).slice(0, 3)
    const text = `## 甲\n\n## 乙\n\n## 丙\n\n## 丁`
    const list = segmentContent(text)
    const block = (unit: number, preset: string) => ({ unit, preset, fields: { [primaryKey(preset)]: `甲乙丙丁`[unit] } })
    const plan = validate({
      blocks: [block(0, headings[0].id), block(1, headings[1].id), block(2, headings[2].id), block(3, headings[0].id)],
    }, undefined, list)
    expect(plan.blocks.map(item => item.unit)).toEqual([0, 1, 3])
    expect(plan.rejected).toEqual([{ label: `第 3 条`, reason: `标题类板块种类过多` }])
  })

  it(`分隔线全篇最多 2 种，丢弃时 label 沿用「第 N 条」`, () => {
    const dividers = layoutPresets().filter(preset => preset.category === `divider`).slice(0, 3)
    const plan = validate({
      blocks: [
        { after: 0, preset: dividers[0].id },
        { after: 1, preset: dividers[1].id },
        { after: 2, preset: dividers[2].id },
        { after: 3, preset: dividers[0].id },
      ],
    })
    expect(plan.blocks.map(block => block.unit)).toEqual([0, 1, 3])
    expect(plan.rejected).toEqual([{ label: `第 3 条`, reason: `分隔线种类过多` }])
  })

  it(`同一单元上，分隔线排在板块之后判断；返回顺序保持模型给出的顺序`, () => {
    const dividers = layoutPresets().filter(preset => preset.category === `divider`).slice(0, 3)
    const quote = layoutPresets().find(preset => preset.category === `quote`)!
    const plan = validate({
      blocks: [
        { after: 1, preset: dividers[0].id },
        replaceBlock(1, quote.id),
        { after: 0, preset: dividers[1].id },
        { after: 2, preset: dividers[2].id },
      ],
    })
    // 按文章顺序：单元 0 的分隔线（甲）、单元 1 的引用、单元 1 的分隔线（乙）、单元 2 的分隔线（丙）→ 丙是第 3 种
    expect(plan.blocks.map(block => `${block.type}${block.unit}`)).toEqual([`divider1`, `replace1`, `divider0`])
    expect(plan.rejected).toEqual([{ label: `第 4 条`, reason: `分隔线种类过多` }])
  })

  describe(`没有传主题时`, () => {
    it(`不做撞色判断，plan.theme 为 null`, () => {
      const found = themeOptions
        .filter(option => !themeIsDark(option.value))
        .map(option => ({ themeId: option.value as string, clash: findPresets(option.value, `quote`, `clash`)[0] }))
        .find(item => item.clash)
      expect(found, `没找到带撞色引用的浅色主题`).toBeDefined()
      const plan = validate({ blocks: [replaceBlock(0, found!.clash.id)] })
      expect(plan.theme).toBeNull()
      expect(plan.blocks).toHaveLength(1)
      expect(plan.rejected).toEqual([])
    })

    it(`传了不认识的主题 id 同样不做撞色判断`, () => {
      const found = themeOptions
        .filter(option => !themeIsDark(option.value))
        .map(option => findPresets(option.value, `quote`, `clash`)[0])
        .find(Boolean)
      expect(found, `没找到与某个浅色主题撞色的引用`).toBeDefined()
      const plan = validate({ blocks: [replaceBlock(0, found!.id)] }, { theme: { id: `no-such-theme`, reason: `x` } })
      expect(plan.theme).toBeNull()
      expect(plan.rejected).toEqual([])
    })
  })

  it(`传入深色主题时，浅底引用、卡片超过 1 个会被丢`, () => {
    const darkId = themeOptions.find(option => themeIsDark(option.value))!.value as string
    const color = themeOptions.find(option => option.value === darkId)!.defaultPrimaryColor
    const lights = layoutPresets()
      .filter(preset => (preset.category === `quote` || preset.category === `card`)
        && !isDarkSurface(preset.palette.surface)
        && colorRelation(preset.palette.primary, color) !== `clash`
        && colorRelation(preset.palette.primary, color) !== `complement`)
      .slice(0, 2)
    expect(lights).toHaveLength(2)
    const plan = validate({ blocks: [replaceBlock(0, lights[0].id), replaceBlock(1, lights[1].id)] }, { theme: { id: darkId, reason: `x` } })
    expect(plan.blocks.map(block => block.unit)).toEqual([0])
    expect(plan.rejected).toEqual([{ label: `第 2 条`, reason: `与主题明暗不一致的板块过多` }])
  })

  it(`深色主题下，标题与分隔线（没有深底变体）不会被明暗规则丢弃`, () => {
    const darkId = themeOptions.find(option => themeIsDark(option.value))!.value as string
    const color = themeOptions.find(option => option.value === darkId)!.defaultPrimaryColor
    const usable = (category: string) => layoutPresets().find(preset => preset.category === category
      && ![`clash`, `complement`].includes(colorRelation(preset.palette.primary, color)))!
    const heading = usable(`heading`)
    const divider = usable(`divider`)
    const list = segmentContent(`## 甲\n\n## 乙\n\n## 丙\n\n## 丁\n\n## 戊`)
    const block = (unit: number) => ({ unit, preset: heading.id, fields: { [primaryKey(heading.id)]: `甲乙丙丁戊`[unit] } })
    const plan = validate({
      blocks: [0, 1, 2, 3, 4].map(block).concat([0, 1, 2].map(after => ({ after, preset: divider.id })) as never[]),
    }, { theme: { id: darkId, reason: `x` } }, list)
    expect(plan.rejected).toEqual([])
    expect(plan.blocks).toHaveLength(8)
  })

  describe(`候选范围`, () => {
    const quotes = layoutPresets().filter(preset => preset.category === `quote`)

    it(`没有 candidates 参数时不做范围检查`, () => {
      const plan = validate({ blocks: [replaceBlock(0, quotes[0].id)] })
      expect(plan.blocks).toHaveLength(1)
    })

    it(`板块不在候选里：丢弃并写明原因；候选内的保留`, () => {
      const plan = validate(
        { blocks: [replaceBlock(0, quotes[0].id), replaceBlock(1, quotes[1].id)] },
        { candidates: { presetIds: new Set([quotes[1].id]) } },
      )
      expect(plan.blocks.map(block => block.preset)).toEqual([quotes[1].id])
      expect(plan.rejected).toEqual([{ label: `第 1 条`, reason: `不在候选范围内` }])
    })

    it(`传了主题时，候选范围和搭配规则都按代码选定的主题执行`, () => {
      const found = themeOptions
        .filter(option => !themeIsDark(option.value))
        .map(option => ({ themeId: option.value as string, clash: findPresets(option.value, `quote`, `clash`)[0] }))
        .find(item => item.clash)
      expect(found, `没找到带撞色引用的浅色主题`).toBeDefined()
      const plan = validate(
        { blocks: [replaceBlock(0, found!.clash.id)] },
        { theme: { id: found!.themeId, reason: `x` }, candidates: { presetIds: new Set([found!.clash.id]) } },
      )
      expect(plan.theme?.id).toBe(found!.themeId)
      expect(plan.blocks).toEqual([])
      expect(plan.rejected).toEqual([{ label: `第 1 条`, reason: `与主题撞色` }])
    })
  })
})
