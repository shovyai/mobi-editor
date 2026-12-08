import { describe, expect, it } from 'vitest'
import { computeStepThumbRect } from '@/utils/step-tabs-thumb'

describe(`顶栏步骤条滑块位置：贴合当前标签的矩形`, () => {
  it(`滑块左边 = 标签左边 - 容器左边，宽度 = 标签宽度`, () => {
    expect(computeStepThumbRect(100, 120, 64)).toEqual({ x: 20, width: 64 })
  })

  it(`标签就在容器最左边时，滑块贴着容器左边`, () => {
    expect(computeStepThumbRect(0, 4, 50)).toEqual({ x: 4, width: 50 })
  })

  it(`容器整体滚动时也只按差值算，不受绝对坐标影响`, () => {
    expect(computeStepThumbRect(500, 560, 80)).toEqual({ x: 60, width: 80 })
  })
})
