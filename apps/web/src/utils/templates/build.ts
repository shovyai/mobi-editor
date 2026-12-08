import type { BuiltinTemplate } from './types'
import { attachBlockSourceKind } from '@/utils/blocks/floating-bar'
import { buildBlockMarkup, getBlockCategory, getBlockPreset } from '@/utils/blocks/registry'

export function buildTemplateContent(template: BuiltinTemplate) {
  return template.parts.map((part) => {
    if (typeof part === `string`)
      return part.trim()
    const preset = getBlockPreset(part.block)
    const category = preset ? getBlockCategory(preset.category) : undefined
    if (!preset || !category)
      throw new Error(`模板「${template.id}」引用了不存在的板块：${part.block}`)
    const state = { ...category.createDefaultState(preset), ...part.state }
    return attachBlockSourceKind(buildBlockMarkup(preset, state))
  }).join(`\n\n`)
}
