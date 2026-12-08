/**
 * AI 对照并排时预览收起、让宽度给对照区；切到行内或会话结束后，视图模式还给用户。
 * 纯函数：给出这一次该切到哪个模式（null 表示不动）和更新后的「用户原来的模式」。
 */
export type ViewMode = `edit` | `split` | `preview`

export interface ReviewLayoutInput {
  isMobile: boolean
  /** 整篇会话才有并排 */
  whole: boolean
  active: boolean
  /** 对照栏开着（并排） */
  side: boolean
  current: ViewMode
  /** 进入并排前用户的模式；没进过并排为 null */
  saved: ViewMode | null
}

export function resolveReviewViewMode(input: ReviewLayoutInput): { next: ViewMode | null, saved: ViewMode | null } {
  // 手机整屏编辑，对照栏盖住编辑器就行；逐段会话没有并排
  if (input.isMobile || !input.whole)
    return { next: null, saved: input.saved }

  if (input.active && input.side) {
    if (input.current === `edit`)
      return { next: null, saved: input.saved ?? `edit` }
    return { next: `edit`, saved: input.current }
  }

  if (input.saved === null)
    return { next: null, saved: null }
  // 并排期间用户自己改了模式：尊重用户，只清掉记录
  if (input.current !== `edit`)
    return { next: null, saved: null }
  // 行内要在编辑器里看，原来是纯预览的话给 split；会话结束才还原成纯预览
  const target = input.active && input.saved === `preview` ? `split` : input.saved
  return { next: target === `edit` ? null : target, saved: null }
}
