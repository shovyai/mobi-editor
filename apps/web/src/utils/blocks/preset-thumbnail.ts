import type { BlockPreset } from '@/utils/blocks/types'
import { buildBlockMarkup, getBlockCategory } from '@/utils/blocks/registry'
import { applyWechatPreviewTextureDowngradeToHtml } from '@/utils/wechat-preview'

export function buildPresetThumbnailHtml(preset: BlockPreset) {
  const category = getBlockCategory(preset.category)
  const state = category?.createDefaultState(preset) ?? {}
  return applyWechatPreviewTextureDowngradeToHtml(buildBlockMarkup(preset, state, true))
}
