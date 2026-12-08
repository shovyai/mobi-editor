import type { IStylePreset } from '@mobi/shared/configs'
import { defaultStyleConfig } from '@mobi/shared/configs'
import { describe, expect, it } from 'vitest'
import {
  migrateStylePresets,
  sanitizeCustomThemeStyle,
  stylePresetToCustomThemeStyle,
} from '../apps/web/src/utils/theme-designer/style-snapshot'

let seq = 0
const createId = () => `id-${++seq}`

/** 旧版「方案」存在 localStorage 里的样子 */
const legacyPreset: IStylePreset = {
  label: `周报版`,
  value: `custom-0`,
  scene: ``,
  desc: ``,
  theme: `sequence`,
  fontFamily: `serif`,
  fontSize: `15px`,
  primaryColor: `#0f4c81`,
  codeBlockTheme: `https://example.com/xcode.min.css`,
  legend: `alt`,
  headingStyles: { h2: `border-left`, h3: `color-only` },
  isShowCodeLanguage: true,
  isShowLineNumber: false,
  isCiteStatus: true,
  isUseIndent: true,
  isUseJustify: false,
  previewSurface: `#ffffff`,
  previewInk: `#111111`,
}

const fullStyle = {
  fontFamily: `serif`,
  fontSize: `16px`,
  primaryColor: `#0f4c81`,
  primaryColorSource: `manual`,
  lineHeight: `loose`,
  headingStyles: { h2: `border-left` },
  isUseIndent: true,
  isUseJustify: true,
  codeBlockTheme: `https://example.com/github.min.css`,
  codeBlockFrame: `mac`,
  codeBlockTone: `dark`,
  isShowCodeLanguage: false,
  isShowLineNumber: true,
  isCiteStatus: true,
  isCountStatus: true,
  legend: `alt`,
}

describe(`我的主题的样式快照`, () => {
  it(`完整快照原样通过校验`, () => {
    expect(sanitizeCustomThemeStyle(fullStyle)).toEqual(fullStyle)
  })

  it(`没有快照的旧主题保持没有，不凭空补一份默认值`, () => {
    expect(sanitizeCustomThemeStyle(undefined)).toBeUndefined()
    expect(sanitizeCustomThemeStyle(null)).toBeUndefined()
    expect(sanitizeCustomThemeStyle(`oops`)).toBeUndefined()
  })

  it(`字段类型不对时回落到默认值，不让坏数据进渲染`, () => {
    const style = sanitizeCustomThemeStyle({
      ...fullStyle,
      fontSize: 16,
      lineHeight: `huge`,
      codeBlockFrame: `neon`,
      codeBlockTone: 3,
      isUseIndent: `yes`,
      primaryColorSource: `other`,
      headingStyles: { h2: `border-left`, h9: `x`, h3: 42 },
    })

    expect(style).toMatchObject({
      fontSize: defaultStyleConfig.fontSize,
      lineHeight: `normal`,
      codeBlockFrame: `theme`,
      codeBlockTone: `theme`,
      isUseIndent: false,
      primaryColorSource: `manual`,
      headingStyles: { h2: `border-left` },
    })
  })

  it(`旧方案转成快照时字段一一对应，行距取适中`, () => {
    const preset = legacyPreset
    const style = stylePresetToCustomThemeStyle(preset)

    expect(style).toMatchObject({
      fontFamily: preset.fontFamily,
      fontSize: preset.fontSize,
      primaryColor: preset.primaryColor,
      primaryColorSource: `manual`,
      lineHeight: `normal`,
      headingStyles: preset.headingStyles,
      isUseIndent: preset.isUseIndent,
      isUseJustify: preset.isUseJustify,
      codeBlockTheme: preset.codeBlockTheme,
      legend: preset.legend,
    })
  })

  describe(`把已保存的方案迁成我的主题`, () => {
    const saved = (label: string, value: string): IStylePreset => ({ ...legacyPreset, label, value })

    it(`每个方案变成一套主题，保留名字和基础主题，不动已有主题`, () => {
      const existing = [{
        id: `a`,
        name: `老版式`,
        baseTheme: `default`,
        tokens: {},
        createdAt: 1,
        updatedAt: 1,
      }]
      const migrated = migrateStylePresets([saved(`写周报`, `custom-1`)], existing, 100, createId)

      expect(migrated).toHaveLength(1)
      expect(migrated[0]).toMatchObject({
        name: `写周报`,
        baseTheme: legacyPreset.theme,
        tokens: {},
        createdAt: 100,
        updatedAt: 100,
      })
      expect(migrated[0].style?.fontSize).toBe(legacyPreset.fontSize)
      expect(migrated[0].id).toMatch(/^id-/)
    })

    it(`与已有主题重名时加「（方案）」后缀，同批重名也不冲突`, () => {
      const existing = [{
        id: `a`,
        name: `写周报`,
        baseTheme: `default`,
        tokens: {},
        createdAt: 1,
        updatedAt: 1,
      }]
      const names = migrateStylePresets(
        [saved(`写周报`, `custom-1`), saved(`写周报`, `custom-2`)],
        existing,
        100,
        createId,
      ).map(item => item.name)

      expect(names).toEqual([`写周报（方案）`, `写周报（方案 2）`])
    })

    it(`跳过损坏的条目`, () => {
      const broken = [null, { label: `坏的` }, `str`] as unknown as IStylePreset[]

      expect(migrateStylePresets(broken, [], 100, createId)).toEqual([])
    })
  })
})
