import { describe, expect, it } from 'vitest'
import { swipeDirection } from '@/utils/touch-swipe'

describe(`swipeDirection：横滑翻页`, () => {
  it(`向左滑超过 48px 且基本水平：下一个（1）；向右滑：上一个（-1）`, () => {
    expect(swipeDirection(-60, 4)).toBe(1)
    expect(swipeDirection(60, -6)).toBe(-1)
  })

  it(`距离不够（≤ 48）或不够水平（竖向位移超过横向的一半）：不翻页，免得和竖向滚动混`, () => {
    expect(swipeDirection(-48, 0)).toBe(0)
    expect(swipeDirection(-30, 0)).toBe(0)
    expect(swipeDirection(-80, 60)).toBe(0)
    expect(swipeDirection(0, 0)).toBe(0)
  })

  it(`阈值可调`, () => {
    expect(swipeDirection(-30, 0, 20)).toBe(1)
  })
})
