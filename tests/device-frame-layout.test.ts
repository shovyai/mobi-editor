import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveWechatPreviewFrame } from '@/utils/wechat-preview'
import { dualPhonePx } from '@/utils/workspace-layout'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

describe(`手机预览只有默认尺寸，没有机型选择`, () => {
  it(`机型表和机型存档已经删掉`, () => {
    expect(existsSync(resolve(process.cwd(), `apps/web/src/utils/phone-models.ts`))).toBe(false)
    expect(read(`apps/web/src/stores/ui.ts`)).not.toContain(`previewPhone`)
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).not.toContain(`PHONE_MODELS`)
    expect(editor).not.toContain(`phone-model-btn`)
    expect(editor).not.toContain(`phoneModel`)
    expect(read(`apps/web/src/components/layout/DeviceFrame.vue`)).not.toContain(`screenWidth`)
  })

  it(`手机模式的正文列宽是 iPhone 15 Pro Max 的 430，真手机（窄屏工作区）是 100%`, () => {
    expect(resolveWechatPreviewFrame({ device: `mobile`, compactViewport: false })?.width).toBe(`430px`)
    expect(resolveWechatPreviewFrame({ device: `mobile`, compactViewport: false, layoutStage: true })?.width).toBe(`430px`)
    expect(resolveWechatPreviewFrame({ device: `mobile`, compactViewport: true })?.width).toBe(`100%`)
  })

  it(`双屏里手机那一块的默认宽度是 392，拖过的夹在 340–480`, () => {
    expect(dualPhonePx(undefined)).toBe(392)
    expect(dualPhonePx(500)).toBe(480)
  })
})

describe(`排版页四种展示样式：按钮和展示板块的位置不随样式变`, () => {
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
  const frame = read(`apps/web/src/components/layout/DeviceFrame.vue`)

  it(`预览头不再因为手机而收窄，切换样式时按钮不动`, () => {
    expect(editor).not.toMatch(/preview-panel\[data-device='mobile'\] \.workspace-panel__header--compact/)
    expect(editor).not.toMatch(/\.preview-panel \.workspace-panel__header--compact \{[^}]*transition: width/)
  })

  it(`普通和电脑撑满同一块高度，不再切掉下缘（手机按 iPhone 15 Pro Max 的比例，见 phone-frame.test.ts）`, () => {
    expect(editor).not.toMatch(/\.is-layout :deep\(\.device-plain\) \{[^}]*border-radius: 12px 12px 0 0/)
  })

  it(`展示板块的下缘和左右两栏对齐：不再往下多伸 16px`, () => {
    expect(editor).not.toMatch(/\.is-layout \.preview-stage \{[^}]*height: calc\(100% \+ 16px\)/)
  })

  it(`普通和电脑的圆角用面板令牌，和左右两栏一致`, () => {
    expect(frame).toMatch(/\.device-plain \{[^}]*border-radius: var\(--mobi-radius-panel\)/)
    expect(frame).toMatch(/\.device-mac \{[^}]*border-radius: var\(--mobi-radius-panel\)/)
  })

  it(`电脑窗口有最大宽度，不会在宽屏上拉成两边留一大片空白`, () => {
    expect(frame).toMatch(/\.device-mac \{[^}]*max-width: 880px/)
  })
})

describe(`稿子抽屉在电脑上是浮起的圆角面板`, () => {
  const drawer = readFileSync(resolve(process.cwd(), `apps/web/src/components/drawers/SideDrawer.vue`), `utf8`)

  it(`不再贴边、不再有右边的细线；电脑上用面板圆角和阴影，手机仍整屏`, () => {
    expect(drawer).not.toMatch(/\bborder-r\b/)
    expect(drawer).toMatch(/@media \(min-width: 768px\)[\s\S]*border-radius: var\(--mobi-radius-panel\)[\s\S]*box-shadow: var\(--mobi-elev-2\)/)
    expect(drawer).toContain(`fixed inset-0`)
  })

  it(`电脑上抽屉和工作区面板同高同位：取工作区画布的范围，扣掉 8 / 16 的内边距`, () => {
    expect(drawer).toContain(`.container-main-section`)
    expect(drawer).toContain(`rect.top + 8`)
    expect(drawer).toContain(`rect.height - 8 - 16`)
    expect(drawer).toContain(`var(--drawer-top`)
    expect(drawer).toContain(`var(--drawer-h`)
  })
})

describe(`稿子抽屉用稿子页同一套设计`, () => {
  const source = readFileSync(resolve(process.cwd(), `apps/web/src/components/drawers/DraftsDrawer.vue`), `utf8`)

  it(`纸张缩略块、朱砂选中描边、按时间分组，和稿子页一致`, () => {
    expect(source).toContain(`paperTint(`)
    expect(source).toContain(`paperChar(`)
    expect(source).toContain(`最近 7 天`)
    expect(source).toMatch(/\.dd-row\.is-current \{[^}]*1\.5px var\(--mobi-primary\)/)
  })

  it(`字号全部走令牌，不写死 px / rem 字号`, () => {
    const style = source.slice(source.indexOf(`<style`))
    expect(style).not.toMatch(/font-size:\s*[\d.]+(px|rem)/)
    expect(style).toContain(`var(--mobi-fs-md)`)
  })
})
