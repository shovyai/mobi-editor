import type { ThemeName } from '@mobi/shared/configs'
import type { BlockState } from '@/utils/blocks/types'

export type TemplateGroup = `industry` | `festival`

export type TemplatePart = string | { block: string, state?: BlockState }

export interface BuiltinTemplate {
  id: string
  name: string
  group: TemplateGroup
  tags: string[]
  themeId: ThemeName
  /** 一句话说明，显示在模板卡上 */
  summary: string
  parts: TemplatePart[]
}
