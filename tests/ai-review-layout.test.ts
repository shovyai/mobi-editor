import { describe, expect, it } from 'vitest'
import { resolveReviewViewMode } from '@/utils/ai/review-layout'

type Mode = `edit` | `split` | `preview`
const base = { isMobile: false, whole: true, active: true, side: true, current: `split` as Mode, saved: null as Mode | null }

describe(`resolveReviewViewMode：并排时预览收起，切到行内或会话结束后还给用户`, () => {
  it(`并排：预览收起（edit），并记下用户原来的模式`, () => {
    expect(resolveReviewViewMode(base)).toEqual({ next: `edit`, saved: `split` })
    expect(resolveReviewViewMode({ ...base, current: `preview` })).toEqual({ next: `edit`, saved: `preview` })
  })

  it(`已经是 edit：不用动，也不覆盖已经记下的原模式`, () => {
    expect(resolveReviewViewMode({ ...base, current: `edit`, saved: `split` })).toEqual({ next: null, saved: `split` })
  })

  it(`已经是 edit 且没记过（用户本来就是纯编辑）：记下 edit，之后还给 edit`, () => {
    expect(resolveReviewViewMode({ ...base, current: `edit` })).toEqual({ next: null, saved: `edit` })
    expect(resolveReviewViewMode({ ...base, side: false, current: `edit`, saved: `edit` })).toEqual({ next: null, saved: null })
  })

  it(`切到行内：预览回来，还原成用户原来的模式`, () => {
    expect(resolveReviewViewMode({ ...base, side: false, current: `edit`, saved: `split` })).toEqual({ next: `split`, saved: null })
  })

  it(`切到行内时原来是纯预览：行内要在编辑器里看，改成 split`, () => {
    expect(resolveReviewViewMode({ ...base, side: false, current: `edit`, saved: `preview` })).toEqual({ next: `split`, saved: null })
  })

  it(`会话结束：还原成用户原来的模式（包括纯预览）`, () => {
    expect(resolveReviewViewMode({ ...base, active: false, side: false, current: `edit`, saved: `preview` })).toEqual({ next: `preview`, saved: null })
    expect(resolveReviewViewMode({ ...base, active: false, side: false, current: `edit`, saved: `split` })).toEqual({ next: `split`, saved: null })
  })

  it(`并排期间用户自己改了模式（不再是 edit）：尊重用户，只清掉记录`, () => {
    expect(resolveReviewViewMode({ ...base, side: false, current: `split`, saved: `preview` })).toEqual({ next: null, saved: null })
    expect(resolveReviewViewMode({ ...base, active: false, side: false, current: `preview`, saved: `split` })).toEqual({ next: null, saved: null })
  })

  it(`手机不碰视图模式（手机整屏编辑，对照栏盖住编辑器就行）`, () => {
    expect(resolveReviewViewMode({ ...base, isMobile: true })).toEqual({ next: null, saved: null })
    expect(resolveReviewViewMode({ ...base, isMobile: true, saved: `split`, current: `edit`, side: false })).toEqual({ next: null, saved: `split` })
  })

  it(`逐段会话没有并排：不碰视图模式`, () => {
    expect(resolveReviewViewMode({ ...base, whole: false })).toEqual({ next: null, saved: null })
  })

  it(`没有会话也没有记录：什么都不做`, () => {
    expect(resolveReviewViewMode({ ...base, active: false, side: false })).toEqual({ next: null, saved: null })
  })
})
