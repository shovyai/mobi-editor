import type { BuiltinTemplate } from '@/utils/templates/types'
import { themeMap } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import { getBlockCategory, getBlockPreset, parseBlockEntries } from '@/utils/blocks/registry'
import { builtinTemplates, filterTemplates, getBuiltinTemplate, templatesByGroup } from '@/utils/templates'
import { buildTemplateContent } from '@/utils/templates/build'

const sample: BuiltinTemplate = {
  id: `sample`,
  name: `样例`,
  group: `industry`,
  tags: [],
  themeId: `default`,
  summary: `测试用`,
  parts: [`# 标题`, { block: `quote-paper-card`, state: { quote: `一句话` } }, `结尾`],
}

function visibleText(html: string) {
  const holder = document.createElement(`div`)
  holder.innerHTML = html
  for (const element of Array.from(holder.querySelectorAll<HTMLElement>(`*`))) {
    if (element.hasAttribute(`hidden`) || element.style.display === `none`)
      element.remove()
  }
  return (holder.textContent ?? ``).replace(/\s+/gu, ``)
}

/** 找出没被模板覆盖、却显示给读者的预设默认示例文字 */
function findLeakedDefaults(template: BuiltinTemplate) {
  const leaks: string[] = []
  for (const part of template.parts) {
    if (typeof part === `string`)
      continue
    const preset = getBlockPreset(part.block)!
    const overridden = new Set(Object.keys(part.state ?? {}))
    const visible = visibleText(buildTemplateContent({ ...template, parts: [part] }))
    for (const field of preset.fields) {
      const fallback = field.defaultValue
      if (field.type !== `text` && field.type !== `textarea`)
        continue
      if (typeof fallback !== `string` || fallback.length < 4 || overridden.has(field.key))
        continue
      if (visible.includes(fallback.replace(/\s+/gu, ``)))
        leaks.push(`模板 ${template.id} 的板块 ${part.block} 的字段 ${field.key} 漏出了默认示例文字：${fallback}`)
    }
  }
  return leaks
}

/** 找出模板填了、却不会显示给读者的字段（例如 follow 变体填了 accountName 就不显示 title） */
function findHiddenOverrides(template: BuiltinTemplate) {
  const hidden: string[] = []
  for (const part of template.parts) {
    if (typeof part === `string`)
      continue
    const preset = getBlockPreset(part.block)!
    const visible = visibleText(buildTemplateContent({ ...template, parts: [part] }))
    for (const field of preset.fields) {
      if (field.type !== `text` && field.type !== `textarea`)
        continue
      const value = part.state?.[field.key]
      if (typeof value !== `string` || value.trim().length === 0)
        continue
      const expected = value.replace(/<br\s*\/?>/giu, ``).replace(/\s+/gu, ``)
      if (!visible.includes(expected))
        hidden.push(`模板 ${template.id} 的板块 ${part.block} 的字段 ${field.key} 填了内容却不显示：${value}`)
    }
  }
  return hidden
}

function findImageTags(template: BuiltinTemplate) {
  return /<img/iu.test(buildTemplateContent(template)) ? [`模板 ${template.id} 的正文里含有 <img`] : []
}

/** 【】必须成对且不嵌套 */
function findBracketProblems(template: BuiltinTemplate) {
  const problems: string[] = []
  let open = false
  for (const char of buildTemplateContent(template)) {
    if (char === `【`) {
      if (open) {
        problems.push(`模板 ${template.id} 的【】嵌套了`)
        break
      }
      open = true
    }
    else if (char === `】`) {
      if (!open) {
        problems.push(`模板 ${template.id} 的】前面没有【`)
        break
      }
      open = false
    }
  }
  if (open && problems.length === 0)
    problems.push(`模板 ${template.id} 的【没有对应的】`)
  return problems
}

describe(`buildTemplateContent`, () => {
  it(`文本原样保留，板块现场生成，段落之间空一行`, () => {
    const content = buildTemplateContent(sample)
    expect(content.startsWith(`# 标题\n\n`)).toBe(true)
    expect(content.endsWith(`\n\n结尾`)).toBe(true)
    expect(content).toContain(`data-block-category="quote"`)
    expect(content).toContain(`一句话`)
  })

  it(`引用了不存在的板块时抛出带 id 的错误`, () => {
    expect(() => buildTemplateContent({ ...sample, parts: [{ block: `no-such-block` }] })).toThrow(`no-such-block`)
  })

  it(`生成的板块都能被板块解析器读回来`, () => {
    const entries = parseBlockEntries(buildTemplateContent(sample))
    expect(entries).toHaveLength(1)
  })
})

describe(`内置模板数据`, () => {
  it(`id 唯一`, () => {
    const ids = builtinTemplates.map(item => item.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(builtinTemplates.map(item => [item.id, item] as const))(`%s：主题存在、板块和字段合法、能拼出正文`, (_id, template) => {
    expect(Object.keys(themeMap)).toContain(template.themeId)
    expect(template.name.length).toBeGreaterThan(0)
    expect(template.summary.length).toBeGreaterThan(0)
    for (const part of template.parts) {
      if (typeof part === `string`)
        continue
      const preset = getBlockPreset(part.block)
      expect(preset, `板块 ${part.block} 不存在`).toBeTruthy()
      expect(getBlockCategory(preset!.category)).toBeTruthy()
      const keys = new Set(preset!.fields.map(field => field.key))
      for (const key of Object.keys(part.state ?? {}))
        expect(keys.has(key), `${part.block} 没有字段 ${key}`).toBe(true)
    }
    const content = buildTemplateContent(template)
    const blockCount = template.parts.filter(part => typeof part !== `string`).length
    expect(parseBlockEntries(content)).toHaveLength(blockCount)
    expect(content).not.toMatch(/!\[[^\]]*\]\(/u)
    expect(findLeakedDefaults(template)).toEqual([])
    expect(findHiddenOverrides(template)).toEqual([])
    expect(findImageTags(template)).toEqual([])
    expect(findBracketProblems(template)).toEqual([])
  })

  it.each(builtinTemplates.map(item => [item.id, item] as const))(`%s：篇幅达标，名称和一句话说明不含英文占位`, (_id, template) => {
    const blocks = template.parts.filter(part => typeof part !== `string`)
    const paragraphs = template.parts
      .filter((part): part is string => typeof part === `string`)
      .flatMap(part => part.split(/\n\s*\n/u))
      .filter(text => text.trim().length > 0)
    expect(blocks.length).toBeGreaterThanOrEqual(2)
    expect(paragraphs.length).toBeGreaterThanOrEqual(6)
    expect(template.name).not.toMatch(/[a-z]/iu)
    expect(template.summary).not.toMatch(/[a-z]/iu)
  })

  it(`守卫能抓到没覆盖就显示出来的默认示例文字`, () => {
    const leaky: BuiltinTemplate = { ...sample, parts: [{ block: `card-key-points`, state: { title: `标题`, body: `正文` } }] }
    const leaks = findLeakedDefaults(leaky)
    expect(leaks.some(text => text.includes(`card-key-points`) && text.includes(`detail`))).toBe(true)
    expect(findLeakedDefaults({ ...leaky, parts: [{ block: `card-key-points`, state: { title: `标题`, body: `正文`, detail: `` } }] })).toEqual([])
  })

  it(`守卫能抓到填了却不显示的字段、<img、不成对或嵌套的【】`, () => {
    // follow 变体填了 accountName 就不显示 title
    const hidden: BuiltinTemplate = { ...sample, parts: [{ block: `interactive-signal-follow`, state: { title: `这句话不会显示`, accountName: `【公众号名称】`, subtitle: `副文案` } }] }
    expect(findHiddenOverrides(hidden).some(text => text.includes(`title`))).toBe(true)
    expect(findHiddenOverrides({ ...hidden, parts: [{ block: `interactive-signal-follow`, state: { accountName: `【公众号名称】`, subtitle: `这句话会显示` } }] })).toEqual([])
    expect(findImageTags({ ...sample, parts: [`正文 <IMG src="a.png">`] })).toHaveLength(1)
    expect(findImageTags(sample)).toEqual([])
    expect(findBracketProblems({ ...sample, parts: [`备份【数据：【版本】】`] })).toHaveLength(1)
    expect(findBracketProblems({ ...sample, parts: [`缺少右括号【数据`] })).toHaveLength(1)
    expect(findBracketProblems({ ...sample, parts: [`多了右括号】`] })).toHaveLength(1)
    expect(findBracketProblems({ ...sample, parts: [`【甲】和【乙】`] })).toEqual([])
  })

  it(`内置模板共 16 个：行业 8、节日 8`, () => {
    expect(builtinTemplates).toHaveLength(16)
    expect(templatesByGroup(`industry`)).toHaveLength(8)
    expect(templatesByGroup(`festival`)).toHaveLength(8)
  })

  it(`行业和节日分组各自能查到`, () => {
    expect(templatesByGroup(`industry`).every(item => item.group === `industry`)).toBe(true)
    expect(templatesByGroup(`festival`).every(item => item.group === `festival`)).toBe(true)
    expect(getBuiltinTemplate(`no-such`)).toBeUndefined()
  })

  it(`filterTemplates 只在指定分组里搜`, () => {
    expect(filterTemplates(`industry`, ``)).toEqual(templatesByGroup(`industry`))
    expect(filterTemplates(`festival`, `  `)).toEqual(templatesByGroup(`festival`))
    expect(filterTemplates(`festival`, ``).every(item => item.group === `festival`)).toBe(true)
    // 情人节在节日组，行业组里搜不到
    expect(filterTemplates(`industry`, `情人节`)).toEqual([])
  })

  it(`filterTemplates 能按名称、标签、摘要命中，搜不到返回空`, () => {
    expect(filterTemplates(`industry`, `餐饮探店`).map(item => item.id)).toContain(`industry-restaurant`)
    expect(filterTemplates(`industry`, `美食`).map(item => item.id)).toContain(`industry-restaurant`)
    const [first] = builtinTemplates
    expect(filterTemplates(first.group, first.summary.slice(0, 4)).map(item => item.id)).toContain(first.id)
    expect(filterTemplates(`industry`, `不存在的关键词zzz`)).toEqual([])
  })
})
