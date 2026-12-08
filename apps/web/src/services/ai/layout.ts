import type { RequestOptions } from './client'
import type { AiConfig } from './config-store'
import type { LayoutPlan } from '@/utils/ai/layout-plan'
import type { TextUnit } from '@/utils/ai/segment'
import { layoutThemeColor } from '@/utils/ai/layout-catalog'
import { validateLayoutPlan } from '@/utils/ai/layout-plan'
import { buildCandidates } from '@/utils/ai/layout-tags/candidates'
import { AiRequestError, chatCompletion } from './client'
import { requestProfile } from './layout-profile'
import { buildLayoutMessages } from './prompts'

export type LayoutStage = `profile` | `compose`

export interface LayoutRequestOptions extends RequestOptions {
  /** 每进入一个阶段回调一次，界面据此换加载提示 */
  onStage?: (stage: LayoutStage) => void
}

/**
 * 两段式：先识别文章画像，代码按画像定主题并筛出候选板块，再让模型只在候选里搭配板块并校验。
 * 主题由代码定（plan.theme、plan.themeColor），模型给的 theme 一律忽略。
 * 整体无法解析抛 bad-output；单条不合格由校验丢弃并记在 plan.rejected 里。
 * 两次请求共用 options.signal，取消一次就两边都停。
 */
export async function requestLayoutPlan(config: AiConfig, units: TextUnit[], options: LayoutRequestOptions = {}): Promise<LayoutPlan> {
  const { onStage, ...requestOptions } = options
  onStage?.(`profile`)
  const profile = await requestProfile(config, units, requestOptions)
  const candidates = buildCandidates(profile)

  onStage?.(`compose`)
  const raw = await chatCompletion({ config, messages: buildLayoutMessages(units, candidates), ...requestOptions })
  const result = validateLayoutPlan(raw, units, {
    candidates,
    theme: { id: candidates.themeId, reason: candidates.theme.reason },
  })
  if (!result.ok)
    throw new AiRequestError(`bad-output`)
  return { ...result.plan, profile, themeColor: layoutThemeColor(candidates.themeId) }
}
