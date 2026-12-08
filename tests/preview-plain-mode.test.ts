import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PREVIEW_DEVICE,
  nextPreviewDevice,
  normalizePreviewDevice,
  PREVIEW_DEVICE_LABELS,
} from '@/utils/preview-device'
import { resolveWechatPreviewFrame } from '@/utils/wechat-preview'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

describe(`预览模式取值`, () => {
  it(`新用户默认「普通」`, () => {
    expect(DEFAULT_PREVIEW_DEVICE).toBe(`plain`)
  })

  it(`三种合法值原样保留，已存下来的手机、电脑选择不被改掉`, () => {
    expect(normalizePreviewDevice(`plain`)).toBe(`plain`)
    expect(normalizePreviewDevice(`mobile`)).toBe(`mobile`)
    expect(normalizePreviewDevice(`desktop`)).toBe(`desktop`)
  })

  it(`读到空值或未知值时回落到「普通」`, () => {
    expect(normalizePreviewDevice(undefined)).toBe(`plain`)
    expect(normalizePreviewDevice(null)).toBe(`plain`)
    expect(normalizePreviewDevice(``)).toBe(`plain`)
    expect(normalizePreviewDevice(`tablet`)).toBe(`plain`)
  })

  it(`底栏按钮按 普通 → 手机 → 电脑 → 普通 循环`, () => {
    expect(nextPreviewDevice(`plain`)).toBe(`mobile`)
    expect(nextPreviewDevice(`mobile`)).toBe(`desktop`)
    expect(nextPreviewDevice(`desktop`)).toBe(`plain`)
  })

  it(`每种模式都有中文名`, () => {
    expect(PREVIEW_DEVICE_LABELS).toEqual({ plain: `普通`, mobile: `手机`, desktop: `电脑` })
  })
})

describe(`普通模式的预览宽度`, () => {
  it(`桌面工作区按 390px 宽、18px 正文边距，没有边框`, () => {
    expect(resolveWechatPreviewFrame({ device: `plain`, compactViewport: false })).toEqual({
      width: `390px`,
      maxWidth: `100%`,
      paddingLeft: `18px`,
      paddingRight: `18px`,
      boxSizing: `border-box`,
      border: `0`,
    })
  })

  it(`窄屏工作区铺满`, () => {
    expect(resolveWechatPreviewFrame({ device: `plain`, compactViewport: true })?.width).toBe(`100%`)
  })

  it(`手机是 430px，电脑仍不限宽`, () => {
    expect(resolveWechatPreviewFrame({ device: `mobile`, compactViewport: false })?.width).toBe(`430px`)
    expect(resolveWechatPreviewFrame({ device: `desktop`, compactViewport: false })).toBeUndefined()
  })
})

describe(`普通模式接入界面`, () => {
  it(`设备框有「普通」分支，且不画外壳`, () => {
    const frame = read(`apps/web/src/components/layout/DeviceFrame.vue`)
    expect(frame).toContain(`data-device="plain"`)
    expect(frame).toContain(`'plain' | 'mobile' | 'desktop'`)
    // 手机和电脑外壳保持原样
    expect(frame).toContain(`data-device="iphone"`)
    expect(frame).toContain(`data-device="mac"`)
  })

  it(`预览头有三个按钮，顺序为 普通 / 手机 / 电脑`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    const plain = editor.indexOf(`setPreviewDevice('plain')`)
    const mobile = editor.indexOf(`setPreviewDevice('mobile')`)
    const desktop = editor.indexOf(`setPreviewDevice('desktop')`)
    expect(plain).toBeGreaterThan(-1)
    expect(plain).toBeLessThan(mobile)
    expect(mobile).toBeLessThan(desktop)
  })

  it(`ui store 用统一的取值函数，togglePreviewDevice 走循环`, () => {
    // Footer.vue 已删（无人引用的死组件，HEAD 之前也只被这份测试和自动生成的
    // components.d.ts 提到，没有任何模板渲染过它）。它原来是手机底栏那个单按钮循环切设备的入口，
    // 现在排版页桌面端是三/四个按钮的分段控件（CodemirrorEditor.vue 的 device-seg），
    // 手机端目前没有预览设备切换入口；这里只验证 store 自己的取值函数仍然统一
    const ui = read(`apps/web/src/stores/ui.ts`)
    expect(ui).toContain(`normalizePreviewDevice`)
    expect(ui).toContain(`nextPreviewDevice`)
    expect(ui).toMatch(/function togglePreviewDevice\(\) \{[\s\S]*nextPreviewDevice/)
  })

  it(`导出长图时普通模式按手机宽度，电脑仍是 860`, () => {
    const exp = read(`apps/web/src/stores/export.ts`)
    expect(exp).toContain("uiStore.previewDevice === `desktop` ? 860 : 393")
  })
})
