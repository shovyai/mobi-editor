import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COVER_RATIOS, coverCropPayload, cropFrameStyle, initialCrop, maxCrop, moveCrop, toPicCrop, zoomCrop, zoomLevel } from '../apps/web/src/utils/cover-crop'

describe(`公众号封面裁剪`, () => {
  it(`最大框保持比例并居中：宽图裁两边，高图裁上下`, () => {
    const wide = maxCrop(2000, 1000, COVER_RATIOS.c11.ratio)
    expect(wide).toMatchObject({ y: 0, h: 1 })
    expect(wide.w).toBeCloseTo(0.5)
    expect(wide.x).toBeCloseTo(0.25)
    const tall = initialCrop(1000, 2000, COVER_RATIOS.c235.ratio)
    expect(tall.w).toBe(1)
    expect(tall.h).toBeCloseTo((0.5) / 2.35)
    expect(tall.y).toBeCloseTo((1 - tall.h) / 2)
    // 刚好是 2.35:1 的图不需要裁
    const exact = maxCrop(2350, 1000, 2.35)
    expect(exact.w).toBeCloseTo(1)
    expect(exact.h).toBeCloseTo(1)
  })

  it(`拖动不会出图，缩放围绕中心、保持比例、不超过最大框也不会缩到看不见`, () => {
    const start = initialCrop(2000, 1000, 1)
    expect(moveCrop(start, -1, 5)).toMatchObject({ x: 0, y: 0 })
    expect(moveCrop(start, 1, 0).x).toBeCloseTo(1 - start.w)
    const bigger = zoomCrop(start, 3, 2000, 1000, 1)
    expect(bigger.w).toBeCloseTo(start.w)
    const smaller = zoomCrop(start, 0.5, 2000, 1000, 1)
    expect(smaller.w).toBeCloseTo(start.w / 2)
    expect((smaller.w * 2000) / (smaller.h * 1000)).toBeCloseTo(1)
    expect(smaller.x + smaller.w / 2).toBeCloseTo(start.x + start.w / 2)
    const tiny = zoomCrop(start, 0.001, 2000, 1000, 1)
    expect(tiny.h).toBeGreaterThanOrEqual(0.09)
    expect(zoomLevel(smaller, 2000, 1000, 1)).toBeCloseTo(0.5)
  })

  it(`交给公众号的写法是 X1_Y1_X2_Y2，只发动过的那种`, () => {
    expect(toPicCrop({ x: 0, y: 0.25, w: 1, h: 0.4 })).toBe(`0_0.25_1_0.65`)
    expect(toPicCrop({ x: 0.1234567, y: 0, w: 0.5, h: 1 })).toBe(`0.123457_0_0.623457_1`)
    expect(coverCropPayload({})).toBeUndefined()
    expect(coverCropPayload({ c11: { x: 0.25, y: 0, w: 0.5, h: 1 } })).toEqual({ c11: `0.25_0_0.75_1` })
    expect(coverCropPayload({ c235: { x: 0, y: 0.3, w: 1, h: 0.4 }, c11: { x: 0, y: 0, w: 1, h: 1 } })).toEqual({ c235: `0_0.3_1_0.7`, c11: `0_0_1_1` })
  })

  it(`预览小框的放图样式让裁剪框铺满`, () => {
    expect(cropFrameStyle({ x: 0.25, y: 0, w: 0.5, h: 1 })).toEqual({ width: `200.0000%`, left: `-50.0000%`, top: `0.0000%` })
  })
})

describe(`推送表单接上了封面裁切`, () => {
  const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

  it(`封面区有 2.35:1 和 1:1 预览与裁切入口，推送时带上动过的裁剪`, () => {
    const form = read(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(form).toContain(`<CoverCropDialog`)
    expect(form).toContain(`裁切封面`)
    expect(form).toContain(`coverCropPayload(coverCrops.value)`)
    expect(read(`apps/web/src/services/wechat-draft/api.ts`)).toContain(`coverCrop?: { c235?: string, c11?: string }`)
  })
})

describe(`推送进度`, () => {
  const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

  it(`百分比随阶段推进，有图时按每张图走到哪一步折算，没图时图片段不占位`, async () => {
    const { pushPercent, pushStages } = await import(`../apps/web/src/services/wechat-draft/progress`)
    expect(pushPercent(`preparing`, { done: 0, total: 0 })).toBe(3)
    expect(pushPercent(`token`, { done: 0, total: 2 })).toBe(8)
    const images = [{ status: `done` }, { status: `uploading` }, { status: `waiting` }, { status: `compressing` }]
    expect(pushPercent(`images`, { done: 1, total: 4 }, images)).toBe(Math.round(10 + 60 * ((1 + 0.7 + 0 + 0.4) / 4)))
    expect(pushPercent(`cover`, { done: 2, total: 2 })).toBe(78)
    expect(pushPercent(`cover`, { done: 0, total: 0 })).toBe(45)
    expect(pushPercent(`draft`, { done: 2, total: 2 })).toBe(92)
    expect(pushPercent(`done`, { done: 2, total: 2 })).toBe(100)

    expect(pushStages(`images`, { done: 1, total: 4 }).map(item => item.state)).toEqual([`done`, `active`, `todo`, `todo`])
    expect(pushStages(`images`, { done: 1, total: 4 })[1].detail).toBe(`1/4`)
    expect(pushStages(`cover`, { done: 0, total: 0 }).map(item => item.state)).toEqual([`done`, `skipped`, `active`, `todo`])
    expect(pushStages(`done`, { done: 2, total: 2 }).every(item => item.state === `done`)).toBe(true)
  })

  it(`表单里有进度条和推送按钮转圈`, () => {
    const form = read(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(form).toContain(`<PushProgress`)
    expect(form).toContain(`正在推送…`)
    expect(form).toContain(`正在处理封面…`)
    expect(read(`apps/web/src/components/wechat-draft/PushProgress.vue`)).toContain(`role="progressbar"`)
  })
})

describe(`大封面走图片空间`, () => {
  const read = (path: string) => readFileSync(resolve(__dirname, `..`, path), `utf8`)

  it(`图片空间开着时本地封面先存空间、按地址推送，最大 10MB；没开才退回压缩上传`, () => {
    const form = read(`apps/web/src/components/wechat-draft/WechatDraftDialog.vue`)
    expect(form).toContain(`const MAX_COVER_BYTES = 10 * 1024 * 1024`)
    expect(form).toContain(`isAssetLibraryEnabled() && await uploadCoverToSpace(next)`)
    expect(form).toContain(`await pickCover(next)`)
  })
})
