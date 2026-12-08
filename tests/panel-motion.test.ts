import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LIST_ENTER_MAX, LIST_ENTER_STAGGER_MS, measureThumb, resolveDeviceMotion, resolveListEnter, resolvePanelMotion, resolveThumbStart, THUMB_CARRY_MS } from '@/utils/panel-motion'
import { MOTION_MS } from '@/utils/step-motion'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

const box = { offsetLeft: 40, offsetTop: 4, offsetWidth: 96, offsetHeight: 32 }

describe(`滑块的位置`, () => {
  it(`分段控件：滑块盖住选中的那一格`, () => {
    expect(measureThumb(`segment`, box)).toEqual({ x: 40, y: 4, width: 96, height: 32 })
  })

  it(`下划线标签：滑块是选中标签底边的 2px 线`, () => {
    expect(measureThumb(`underline`, box)).toEqual({ x: 40, y: 34, width: 96, height: 2 })
  })
})

describe(`控件被重建时滑块从上一个位置接着滑`, () => {
  const prev = { mode: `segment` as const, box: { x: 2, y: 2, width: 141, height: 32 }, at: 1_000 }

  it(`同一个控件在短时间内重新出现：从上次的位置开始`, () => {
    expect(resolveThumbStart(prev, `segment`, 1_000 + 100)).toEqual(prev.box)
  })

  it(`隔了很久才出现（比如过一会儿才再打开这一栏）：不接着滑，直接就位`, () => {
    expect(resolveThumbStart(prev, `segment`, 1_000 + THUMB_CARRY_MS + 1)).toBeNull()
  })

  it(`样式不同（分段 / 下划线）不接`, () => {
    expect(resolveThumbStart(prev, `underline`, 1_100)).toBeNull()
  })

  it(`没有记录：不接`, () => {
    expect(resolveThumbStart(undefined, `segment`, 1_100)).toBeNull()
  })
})

describe(`列表入场的错峰`, () => {
  it(`逐项错开 24ms，最多只动前 10 项，后面的直接出现（长列表不拖沓）`, () => {
    const plan = resolveListEnter(40, false)

    expect(plan).toHaveLength(LIST_ENTER_MAX)
    expect(plan[0]).toEqual({ index: 0, delay: 0 })
    expect(plan[3]).toEqual({ index: 3, delay: 3 * LIST_ENTER_STAGGER_MS })
    expect(plan.at(-1)!.delay).toBe((LIST_ENTER_MAX - 1) * LIST_ENTER_STAGGER_MS)
  })

  it(`项目少时只动现有的`, () => {
    expect(resolveListEnter(3, false).map(item => item.index)).toEqual([0, 1, 2])
  })

  it(`没有项目、或用户要求减少动态效果：不播放`, () => {
    expect(resolveListEnter(0, false)).toEqual([])
    expect(resolveListEnter(12, true)).toEqual([])
  })

  it(`整段入场的总时长不超过 450ms，用户感觉不到「在等」`, () => {
    const last = resolveListEnter(40, false).at(-1)!

    expect(last.delay + MOTION_MS.base).toBeLessThanOrEqual(450)
  })
})

describe(`面板切换的方向`, () => {
  const motion = { reducedMotion: false }

  it(`往右边的面板切：从右进；往左边切：从左进`, () => {
    expect(resolvePanelMotion(0, 1, motion)?.x).toBeGreaterThan(0)
    expect(resolvePanelMotion(1, 0, motion)?.x).toBeLessThan(0)
  })

  it(`位移比步骤切换更小（面板是局部内容），时长用基准时长`, () => {
    const result = resolvePanelMotion(0, 1, motion)!

    expect(Math.abs(result.x)).toBeLessThanOrEqual(8)
    expect(result.duration).toBe(MOTION_MS.base)
  })

  it(`没有上一个或原地不动：不播放`, () => {
    expect(resolvePanelMotion(null, 1, motion)).toBeNull()
    expect(resolvePanelMotion(undefined, 1, motion)).toBeNull()
    expect(resolvePanelMotion(1, 1, motion)).toBeNull()
  })

  it(`减少动态效果：不位移，只留短淡入`, () => {
    const result = resolvePanelMotion(0, 1, { reducedMotion: true })!

    expect(result.x).toBe(0)
    expect(result.duration).toBeLessThanOrEqual(MOTION_MS.fast)
  })
})

describe(`滑动滑块指令`, () => {
  const directive = readSource(`apps/web/src/directives/sliding-thumb.ts`)
  const css = readSource(`apps/web/src/directives/sliding-thumb.css`)

  it(`监听选中态变化和尺寸变化，窗口或字体变了滑块也跟着对齐`, () => {
    expect(directive).toContain(`MutationObserver`)
    expect(directive).toContain(`ResizeObserver`)
    expect(directive).toContain(`offsetLeft`)
  })

  it(`识别项目里已有的几种选中写法`, () => {
    for (const marker of [`.is-on`, `aria-pressed`, `data-active`, `aria-selected`])
      expect(directive).toContain(marker)
  })

  it(`用 v-sliding-thumb:名字 给重建的控件记位置（主题 / 组件开关切换时整页重建）`, () => {
    expect(directive).toContain(`binding.arg`)
    expect(directive).toContain(`resolveThumbStart`)
    expect(readSource(`apps/web/src/components/library/LayoutLeftSwitch.vue`)).toContain(`v-sliding-thumb:left-switch`)
    expect(readSource(`apps/web/src/components/library/ComponentKindSwitch.vue`)).toContain(`v-sliding-thumb:kind-switch`)
  })

  it(`第一次量好位置之前不开过渡`, () => {
    expect(directive).toContain(`is-ready`)
    expect(css).toMatch(/\.is-ready\s*\{[^}]*transition:/)
  })

  it(`用现成的动效令牌，并尊重减少动态效果`, () => {
    expect(css).toContain(`var(--mobi-dur-emphasis)`)
    expect(css).toContain(`var(--mobi-ease-emphasis)`)
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*transition:\s*none/)
  })

  it(`滑块接管选中的底色，按钮自己的选中底色让出来`, () => {
    expect(css).toMatch(/has-thumb--segment[^{]*\{[^}]*background:\s*transparent/)
    expect(css).toMatch(/has-thumb--underline[^{]*\{[^}]*box-shadow:\s*none/)
  })
})

describe(`动效接到各个控件上`, () => {
  it.each([
    [`apps/web/src/components/library/LayoutLeftSwitch.vue`, `主题 / 组件`],
    [`apps/web/src/components/library/ComponentKindSwitch.vue`, `板块 / 图排版`],
  ])(`%s（%s）用滑块`, (path) => {
    expect(readSource(path)).toContain(`v-sliding-thumb`)
  })

  it(`样式面板：样式范围、字号、行距三个分段控件都用滑块`, () => {
    const source = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)

    expect(source.match(/v-sliding-thumb/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it(`样式面板：全局样式 / 当前组件切换时内容有方向入场`, () => {
    const source = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)

    expect(source).toContain(`resolvePanelMotion`)
    expect(source).toContain(`playPanelSwap`)
    expect(source).toMatch(/watch\(activePanel/)
  })

  it(`排版页的分类标签用下划线滑块；切分类时列表错峰入场，输入搜索时不入场`, () => {
    const source = readSource(`apps/web/src/components/library/LibraryColumn.vue`)

    expect(source).toMatch(/v-sliding-thumb="'underline'"/)
    expect(source).toContain(`playListEnter`)
    expect(source).toMatch(/watch\(\[category, sub\]/)
    expect(source).not.toMatch(/watch\([^)]*searchQuery[^)]*playListEnter/)
  })

  it(`列表第一次出现（含从主题切到组件）也有入场`, () => {
    expect(readSource(`apps/web/src/components/library/LibraryColumn.vue`)).toMatch(/onMounted\([\s\S]*playListEnter/)
  })

  it(`主题卡片、色板、小标题卡片有悬停和按下的过渡`, () => {
    const themes = readSource(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    const panel = readSource(`apps/web/src/components/layout/LayoutStylePanel.vue`)

    expect(themes).toMatch(/\.theme-library__card\s*\{[^}]*transition:/)
    expect(themes).toContain(`.theme-library__card:active`)
    expect(panel).toMatch(/\.swatch\s*\{[^}]*transition:/)
    expect(panel).toContain(`.swatch:hover`)
    expect(panel).toMatch(/\.heading-card\s*\{[^}]*transition:/)
  })
})

describe(`预览设备（普通 / 手机 / 电脑）切换`, () => {
  const motion = { reducedMotion: false }

  it(`换了外框：新外框带一次轻微的落定（略小、略低、半透明 → 就位）`, () => {
    const result = resolveDeviceMotion(`plain`, `mobile`, motion)!

    expect(result.scale).toBeGreaterThan(0.9)
    expect(result.scale).toBeLessThan(1)
    expect(result.y).toBeGreaterThan(0)
    expect(result.y).toBeLessThanOrEqual(12)
    expect(result.opacity).toBeGreaterThan(0)
    expect(result.opacity).toBeLessThan(1)
    expect(result.duration).toBe(MOTION_MS.base)
  })

  it(`从小外框换到大外框（普通 → 电脑）比反过来多放大一点，让人感到「展开」`, () => {
    const grow = resolveDeviceMotion(`plain`, `desktop`, motion)!
    const shrink = resolveDeviceMotion(`desktop`, `plain`, motion)!

    expect(grow.scale).toBeLessThan(shrink.scale)
  })

  it(`没有上一个、或没换：不播放`, () => {
    expect(resolveDeviceMotion(null, `mobile`, motion)).toBeNull()
    expect(resolveDeviceMotion(undefined, `mobile`, motion)).toBeNull()
    expect(resolveDeviceMotion(`mobile`, `mobile`, motion)).toBeNull()
  })

  it(`减少动态效果：不缩放不位移，只留短淡入`, () => {
    const result = resolveDeviceMotion(`plain`, `mobile`, { reducedMotion: true })!

    expect(result.scale).toBe(1)
    expect(result.y).toBe(0)
    expect(result.duration).toBeLessThanOrEqual(MOTION_MS.fast)
  })
})

describe(`预览设备切换接到界面上`, () => {
  it(`切换按钮用滑块`, () => {
    expect(readSource(`apps/web/src/views/CodemirrorEditor.vue`)).toMatch(/<div v-if="!isMobile" v-sliding-thumb class="device-seg"/)
  })

  it(`设备外框切换时播放入场，并尊重减少动态效果`, () => {
    const source = readSource(`apps/web/src/components/layout/DeviceFrame.vue`)

    expect(source).toContain(`resolveDeviceMotion`)
    expect(source).toContain(`playDeviceEnter`)
    expect(source).toMatch(/watch\(\(\) => props\.device/)
    expect(source).toContain(`prefersReducedMotion`)
  })
})
