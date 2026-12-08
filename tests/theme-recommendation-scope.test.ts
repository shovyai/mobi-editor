import { describe, expect, it } from 'vitest'
import { recommendationScopeAction } from '@/services/theme-recommendation'

describe(`推荐结果生命周期`, () => {
  const ready = {
    postId: `post-1`,
    profileId: `profile-1`,
    signature: `12:abc`,
    phase: `ready` as const,
  }

  it(`切稿、切号、成功后改正文各自清空，请求中改正文保持原请求`, () => {
    expect(recommendationScopeAction(ready, ready)).toBe(`keep`)
    expect(recommendationScopeAction(ready, { ...ready, postId: `post-2` })).toBe(`clear-post`)
    expect(recommendationScopeAction(ready, { ...ready, profileId: `profile-2` })).toBe(`clear-profile`)
    expect(recommendationScopeAction(ready, { ...ready, signature: `20:def` })).toBe(`content`)
    expect(recommendationScopeAction(
      { ...ready, phase: `loading` },
      { ...ready, signature: `20:def` },
    )).toBe(`keep`)
    expect(recommendationScopeAction(
      { ...ready, phase: `stale` },
      { ...ready, signature: `20:def` },
    )).toBe(`keep`)
    expect(recommendationScopeAction(ready, {
      postId: `post-2`,
      profileId: `profile-1`,
      signature: `20:def`,
    })).toBe(`clear-post`)
    expect(recommendationScopeAction(ready, {
      postId: `post-1`,
      profileId: `profile-2`,
      signature: `20:def`,
    })).toBe(`clear-profile`)
  })
})
