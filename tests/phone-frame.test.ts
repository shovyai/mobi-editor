import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPhoneFrame, PHONE_FRAME_HEIGHT, PHONE_FRAME_WIDTH, PHONE_SCREEN } from '@/utils/phone-frame'

describe(`手机外壳：iPhone 15 Pro Max（屏幕 430 × 932，外框各加 10px）`, () => {
  it(`基准尺寸`, () => {
    expect(PHONE_SCREEN).toEqual({ width: 430, height: 932 })
    expect(PHONE_FRAME_WIDTH).toBe(450)
    expect(PHONE_FRAME_HEIGHT).toBe(952)
  })

  it(`空间足够：原尺寸，不放大`, () => {
    expect(fitPhoneFrame(1200, 1200)).toEqual({ width: 450, height: 952 })
  })

  it(`高度不够：整体等比缩小，长宽比不变`, () => {
    const { width, height } = fitPhoneFrame(1000, 837)
    expect(height).toBeCloseTo(837, 0)
    expect(width / height).toBeCloseTo(450 / 952, 2)
  })

  it(`宽度不够（双屏里手机那一块）：同样等比缩小`, () => {
    const { width, height } = fitPhoneFrame(340, 900)
    expect(width).toBeCloseTo(340, 0)
    expect(width / height).toBeCloseTo(450 / 952, 2)
  })

  it(`容器还没量出来（0 或负数）：不缩到 0`, () => {
    expect(fitPhoneFrame(0, 0).width).toBeGreaterThan(0)
  })
})

describe(`接线`, () => {
  const frame = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/DeviceFrame.vue`), `utf8`)
  it(`手机外壳按容器量尺寸，不再撑满到底部`, () => {
    expect(frame).toContain(`fitPhoneFrame`)
    expect(frame).toContain(`ResizeObserver`)
  })
})
