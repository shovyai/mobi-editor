/**
 * 「我的主题」里的整套设置快照
 * 存的是快捷面板里能调的那些值（主色、字号、行距、小标题……），
 * 读回来时逐项校验，坏数据回落到默认值，不会进渲染。
 */

import type { HeadingLevel, HeadingStyles, IStylePreset } from '@mobi/shared/configs'
import type { CustomTheme, CustomThemeStyle } from './types'
import { defaultStyleConfig, headingStyleOptions, normalizeCodeBlockFrame, normalizeCodeBlockTone } from '@mobi/shared/configs'

const LINE_HEIGHTS = [`tight`, `normal`, `loose`] as const
const HEADING_LEVELS: readonly string[] = [`h1`, `h2`, `h3`, `h4`, `h5`, `h6`]
const HEADING_STYLES: readonly string[] = [...headingStyleOptions.map(option => option.value), `custom`]

function text(value: unknown, fallback: string) {
  return typeof value === `string` && value ? value : fallback
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === `boolean` ? value : fallback
}

function sanitizeHeadingStyles(raw: unknown): HeadingStyles {
  if (!raw || typeof raw !== `object`)
    return {}

  const result: Record<string, string> = {}
  for (const [level, style] of Object.entries(raw as Record<string, unknown>)) {
    if (HEADING_LEVELS.includes(level) && typeof style === `string` && HEADING_STYLES.includes(style))
      result[level as HeadingLevel] = style
  }
  return result as HeadingStyles
}

export function sanitizeCustomThemeStyle(raw: unknown): CustomThemeStyle | undefined {
  if (!raw || typeof raw !== `object`)
    return undefined

  const source = raw as Record<string, unknown>
  return {
    fontFamily: text(source.fontFamily, defaultStyleConfig.fontFamily),
    fontSize: text(source.fontSize, defaultStyleConfig.fontSize),
    primaryColor: text(source.primaryColor, String(defaultStyleConfig.primaryColor)),
    primaryColorSource: source.primaryColorSource === `theme` ? `theme` : `manual`,
    lineHeight: LINE_HEIGHTS.find(item => item === source.lineHeight) ?? `normal`,
    headingStyles: sanitizeHeadingStyles(source.headingStyles),
    isUseIndent: flag(source.isUseIndent, false),
    isUseJustify: flag(source.isUseJustify, false),
    codeBlockTheme: text(source.codeBlockTheme, defaultStyleConfig.codeBlockTheme),
    codeBlockFrame: normalizeCodeBlockFrame(source.codeBlockFrame),
    codeBlockTone: normalizeCodeBlockTone(source.codeBlockTone),
    isShowCodeLanguage: flag(source.isShowCodeLanguage, defaultStyleConfig.isShowCodeLanguage),
    isShowLineNumber: flag(source.isShowLineNumber, defaultStyleConfig.isShowLineNumber),
    isCiteStatus: flag(source.isCiteStatus, defaultStyleConfig.isCiteStatus),
    isCountStatus: flag(source.isCountStatus, defaultStyleConfig.isCountStatus),
    legend: text(source.legend, defaultStyleConfig.legend),
  }
}

/** 旧「方案」没有行距和字数开关，按适中、关闭处理 */
export function stylePresetToCustomThemeStyle(preset: IStylePreset): CustomThemeStyle {
  return sanitizeCustomThemeStyle({
    fontFamily: preset.fontFamily,
    fontSize: preset.fontSize,
    primaryColor: preset.primaryColor,
    primaryColorSource: `manual`,
    lineHeight: `normal`,
    headingStyles: preset.headingStyles,
    isUseIndent: preset.isUseIndent,
    isUseJustify: preset.isUseJustify,
    codeBlockTheme: preset.codeBlockTheme,
    codeBlockFrame: preset.codeBlockFrame,
    codeBlockTone: preset.codeBlockTone,
    isShowCodeLanguage: preset.isShowCodeLanguage,
    isShowLineNumber: preset.isShowLineNumber,
    isCiteStatus: preset.isCiteStatus,
    isCountStatus: false,
    legend: preset.legend,
  })!
}

function uniqueName(name: string, taken: Set<string>) {
  if (!taken.has(name))
    return name

  let candidate = `${name}（方案）`
  for (let index = 2; taken.has(candidate); index += 1)
    candidate = `${name}（方案 ${index}）`
  return candidate
}

/** 把用户自己存下的旧方案转成我的主题；只返回新增的那部分，已有主题不动 */
export function migrateStylePresets(
  presets: IStylePreset[],
  existing: CustomTheme[],
  now: number,
  createId: () => string,
): CustomTheme[] {
  const taken = new Set(existing.map(item => item.name))
  const migrated: CustomTheme[] = []

  for (const preset of presets) {
    if (!preset || typeof preset !== `object` || typeof preset.label !== `string` || !preset.label.trim() || typeof preset.theme !== `string`)
      continue

    const name = uniqueName(preset.label.trim(), taken)
    taken.add(name)
    migrated.push({
      id: createId(),
      name,
      baseTheme: preset.theme,
      tokens: {},
      style: stylePresetToCustomThemeStyle(preset),
      createdAt: now,
      updatedAt: now,
    })
  }

  return migrated
}
