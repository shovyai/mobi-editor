import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`步骤导航：胶囊滑块滑动`, () => {
  const tabs = readSource(`apps/web/src/components/shell/StepTabs.vue`)

  it(`滑块是一个常驻的胶囊，用位移和宽度过渡，不再是每个标签各自 v-if 出现`, () => {
    expect(tabs).not.toMatch(/v-if="step === item\.id"\s+class="absolute inset-x-3/)
    expect(tabs).toContain(`steps-thumb`)
    expect(tabs).toMatch(/transition:[^;]*transform[^;]*var\(--mobi-dur-emphasis\)[^;]*var\(--mobi-ease-emphasis\)/)
  })

  it(`首次渲染不播放滑入，量好位置之后才开过渡`, () => {
    expect(tabs).toContain(`is-ready`)
  })

  it(`尊重减少动态效果`, () => {
    expect(tabs).toMatch(/prefers-reduced-motion[\s\S]*steps-thumb[\s\S]*transition:\s*none/)
  })

  it(`不在三步之内（稿子库页）时下划线隐藏`, () => {
    expect(tabs).toMatch(/opacity/)
  })
})

describe(`步骤切换有方向感`, () => {
  const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`切换步骤时对新出现的页面播放入场`, () => {
    expect(editor).toContain(`resolveStepMotion`)
    expect(editor).toContain(`playStepEntry`)
    expect(editor).toMatch(/watch\(step, \(to, from\)/)
  })
})

describe(`按钮手感`, () => {
  it(`主按钮和墨色按钮按下时下沉 1px，用最短时长`, () => {
    const source = readSource(`apps/web/src/components/ui/button/index.ts`)

    expect(source).toMatch(/default: `[^`]*active:translate-y-px/)
    expect(source).toMatch(/ink: `[^`]*active:translate-y-px/)
    expect(source).toContain(`motion-reduce:active:translate-y-0`)
  })

  it(`「下一步」的箭头悬停时前探 2px`, () => {
    const source = readSource(`apps/web/src/components/shell/NextStepButton.vue`)

    expect(source).toContain(`group`)
    expect(source).toMatch(/group-hover:translate-x-0\.5/)
    expect(source).toContain(`motion-reduce:transform-none`)
  })
})

describe(`印章不再压住按钮`, () => {
  it(`印章挂在卡片边角，而不是盖在右上角的按钮上`, () => {
    const source = readSource(`apps/web/src/components/publish/SealStamp.vue`)
    const top = Number(/\.seal \{[^}]*top:\s*(-?\d+)px/.exec(source)?.[1])

    expect(top).toBeLessThan(0)
  })
})

describe(`保存与换主题的细小反馈`, () => {
  it(`存档圆点在保存时漾出一圈朱砂涟漪（节流、可关闭）`, () => {
    const source = readSource(`apps/web/src/components/shell/SaveState.vue`)

    expect(source).toContain(`playSavePulse`)
    expect(source).toContain(`shouldPulseSave`)
    expect(source).toContain(`updateDatetime`)
  })

  it(`确认换主题后，预览有一次轻微的定稿淡入；悬停试穿不触发`, () => {
    const source = readSource(`apps/web/src/composables/useThemeChange.ts`)
    const themeChanged = /function themeChanged[\s\S]*?\n {2}\}\n/.exec(source)?.[0] ?? ``
    const previewTheme = /function previewTheme[\s\S]*?\n {2}\}\n/.exec(source)?.[0] ?? ``

    expect(themeChanged).toContain(`playPreviewSettle`)
    expect(previewTheme).not.toContain(`playPreviewSettle`)
  })

  it(`动效工具函数都先看用户的「减少动态效果」`, () => {
    const source = readSource(`apps/web/src/utils/motion.ts`)

    expect(source).toContain(`prefers-reduced-motion`)
    expect(source).toContain(`export function playStepEntry`)
    expect(source).toContain(`export function playPreviewSettle`)
    expect(source).toContain(`export function playSavePulse`)
  })
})

describe(`手机端发布页：复制按钮始终在手边`, () => {
  const source = readSource(`apps/web/src/views/PublishView.vue`)
  const mobile = /@media \(max-width: 767px\)\s*\{([\s\S]*?)\n\}\n/.exec(source)?.[1] ?? ``

  it(`窄屏下页面用 flex 纵向排列，复制卡片吸在底部（grid 子项的 sticky 只在自己那一格里生效，所以必须换成 flex）`, () => {
    expect(mobile).toMatch(/\.publish-page\s*\{[^}]*display:\s*flex/)
    expect(mobile).toMatch(/\.pg-copy\s*\{[^}]*position:\s*sticky/)
    expect(mobile).toMatch(/\.pg-copy\s*\{[^}]*bottom:\s*0/)
  })

  it(`吸底时让出安全区，并有阴影和底色与下面滚动的内容分开`, () => {
    expect(mobile).toContain(`env(safe-area-inset-bottom)`)
    expect(mobile).toMatch(/\.pg-copy\s*\{[^}]*box-shadow/)
    expect(mobile).toMatch(/\.pg-copy\s*\{[^}]*background/)
  })

  it(`桌面端的两列布局不受影响`, () => {
    // 第 4 批改成浮起面板后两列宽度变了（左 700 封顶、右 380–460），仍是桌面两列
    expect(source).toMatch(/@media \(min-width: 768px\)\s*\{[\s\S]*grid-template-columns:\s*minmax\(0, 700px\) minmax\(380px, 460px\)/)
  })
})
