import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_PRESETS_KEY, loadCustomPresets, PRESET_NAME_MAX, PRESET_PROMPT_MAX, saveCustomPresets } from '@/services/ai/config-store'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe(`自定义预设存储`, () => {
  it(`存了能读回来`, () => {
    expect(saveCustomPresets([{ id: `custom-a`, name: `老板口吻`, prompt: `像老板一样说话` }])).toBe(true)
    expect(loadCustomPresets()).toEqual([{ id: `custom-a`, name: `老板口吻`, prompt: `像老板一样说话` }])
  })

  it(`没存过、坏数据都返回空数组`, () => {
    expect(loadCustomPresets()).toEqual([])
    localStorage.setItem(AI_PRESETS_KEY, `不是 JSON`)
    expect(loadCustomPresets()).toEqual([])
    localStorage.setItem(AI_PRESETS_KEY, `{"a":1}`)
    expect(loadCustomPresets()).toEqual([])
  })

  it(`丢掉缺字段、id 不是 custom- 开头、重复 id 的条目；名称和提示词截到上限`, () => {
    localStorage.setItem(AI_PRESETS_KEY, JSON.stringify([
      { id: `custom-a`, name: `名`.repeat(20), prompt: `词`.repeat(600) },
      { id: `custom-a`, name: `重复`, prompt: `重复` },
      { id: `blunt`, name: `冒充内置`, prompt: `x` },
      { id: `custom-b`, name: ``, prompt: `x` },
      { id: `custom-c`, name: `x` },
      null,
    ]))
    const list = loadCustomPresets()
    expect(list).toHaveLength(1)
    expect(list[0].name).toHaveLength(PRESET_NAME_MAX)
    expect(list[0].prompt).toHaveLength(PRESET_PROMPT_MAX)
  })

  it(`本机存储写不进去时返回 false`, () => {
    vi.spyOn(Storage.prototype, `setItem`).mockImplementation(() => {
      throw new Error(`full`)
    })
    expect(saveCustomPresets([{ id: `custom-a`, name: `a`, prompt: `b` }])).toBe(false)
  })
})
