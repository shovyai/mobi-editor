import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AI_BAR_SHIFT_PX,
  AI_CARD_SHIFT_PX,
  EASE_EXIT,
  MOTION_EXIT_MS,
  resolveBarMotion,
  resolveFadeOut,
  resolveKeepHold,
  resolveProgressScale,
} from '@/utils/ai/ai-motion'
import { EASE_STANDARD, MOTION_MS } from '@/utils/step-motion'

const root = process.cwd()
const tokens = readFileSync(resolve(root, `apps/web/src/assets/motion.css`), `utf8`)

function token(name: string) {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1].trim()
}

describe(`aI 改写动效数值与设计令牌一致`, () => {
  it(`退出时长和缓动取自 tokens.css，不另起一套`, () => {
    expect(`${MOTION_EXIT_MS}ms`).toBe(token(`--mobi-dur-exit`))
    expect(EASE_EXIT).toBe(token(`--mobi-ease-exit`))
  })
})

describe(`修订栏的出现和收起`, () => {
  const normal = { reducedMotion: false }

  it(`出现：从上方 8px 落下并淡入，和面板切换同一套时长与缓动`, () => {
    const motion = resolveBarMotion(`enter`, normal)
    expect(AI_BAR_SHIFT_PX).toBe(8)
    expect(motion.from).toEqual({ y: -8, opacity: 0.4 })
    expect(motion.to).toEqual({ y: 0, opacity: 1 })
    expect(motion.duration).toBe(MOTION_MS.base)
    expect(motion.easing).toBe(EASE_STANDARD)
  })

  it(`收起：用退出时长和退出曲线，起点是当前位置`, () => {
    const motion = resolveBarMotion(`exit`, normal)
    expect(motion.from).toEqual({ y: 0, opacity: 1 })
    expect(motion.to.opacity).toBe(0)
    expect(motion.to.y).toBe(-AI_BAR_SHIFT_PX)
    expect(motion.duration).toBe(MOTION_EXIT_MS)
    expect(motion.easing).toBe(EASE_EXIT)
  })

  it(`减少动态效果：不位移，只留很短的淡入淡出`, () => {
    const enter = resolveBarMotion(`enter`, { reducedMotion: true })
    const exit = resolveBarMotion(`exit`, { reducedMotion: true })
    expect(enter.from.y).toBe(0)
    expect(enter.to.y).toBe(0)
    expect(enter.duration).toBeLessThanOrEqual(MOTION_MS.fast)
    expect(exit.to.y).toBe(0)
    expect(exit.duration).toBeLessThanOrEqual(MOTION_MS.fast)
  })
})

describe(`淡出（折叠项收起）`, () => {
  it(`用退出时长和退出曲线`, () => {
    expect(resolveFadeOut({ reducedMotion: false })).toEqual({ duration: MOTION_EXIT_MS, easing: EASE_EXIT })
  })

  it(`减少动态效果：缩到最短`, () => {
    expect(resolveFadeOut({ reducedMotion: true }).duration).toBeLessThanOrEqual(MOTION_MS.fast)
  })
})

describe(`点「全部保留」后等涟漪播一会儿再收起`, () => {
  it(`正常：等一个强调时长；减少动态效果：不等`, () => {
    expect(resolveKeepHold({ reducedMotion: false })).toBe(MOTION_MS.emphasis)
    expect(resolveKeepHold({ reducedMotion: true })).toBe(0)
  })
})

describe(`生成中的进度条`, () => {
  it(`按批数算比例，限制在 0 到 1`, () => {
    expect(resolveProgressScale(1, 4)).toBeCloseTo(0.25)
    expect(resolveProgressScale(4, 4)).toBe(1)
    expect(resolveProgressScale(9, 4)).toBe(1)
    expect(resolveProgressScale(-1, 4)).toBeGreaterThan(0)
  })

  it(`还没有批数（正在发送）也留一小截，让人看出在动`, () => {
    const start = resolveProgressScale(0, 0)
    expect(start).toBeGreaterThan(0)
    expect(start).toBeLessThanOrEqual(0.1)
    expect(resolveProgressScale(0, 4)).toBe(start)
  })

  it(`比例只会变大，不会比起点还小`, () => {
    expect(resolveProgressScale(0, 10)).toBeLessThanOrEqual(resolveProgressScale(1, 10))
  })
})

describe(`原句卡片出现的位移`, () => {
  it(`上移 4px`, () => {
    expect(AI_CARD_SHIFT_PX).toBe(4)
  })
})

describe(`aI 改写的样式只引用令牌`, () => {
  const files = [`ai-motion.css`, `ai-revision.css`, `ai-compare.css`, `ai-panel.css`]
  const sources = files.map(name => ({ name, css: readFileSync(resolve(root, `apps/web/src/components/ai/${name}`), `utf8`) }))
  const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, ``)

  it.each(sources)(`$name 没有写死的毫秒时长和缓动曲线`, ({ css }) => {
    const code = uncommented(css)
    expect(code).not.toMatch(/cubic-bezier\(/)
    // 「减少动态效果」时压成 1ms 是项目里已有的写法，不算新时长
    expect(code.replace(/transition-duration:\s*1ms/g, ``)).not.toMatch(/(?<![\w#-])(?:\d+(?:\.\d+)?|\.\d+)m?s(?![-\w])/)
  })

  it.each(sources)(`$name 的过渡只动 opacity / transform / translate / 颜色`, ({ css }) => {
    const code = uncommented(css)
    const declarations = Array.from(code.matchAll(/transition(?:-property)?:([^;]+);/g)).map(match => match[1].trim())
    const allowed = new Set([`opacity`, `transform`, `translate`, `background-color`, `border-color`, `color`])
    for (const value of declarations) {
      const properties = value.split(/,(?![^(]*\))/).map(part => part.trim().split(/\s+/)[0]).filter(Boolean)
      for (const property of properties)
        expect(allowed.has(property) || property === `none`, `${property} 不在允许的动画属性里`).toBe(true)
    }
  })

  it.each(sources)(`$name 里 @keyframes 只动 opacity / transform / translate`, ({ css }) => {
    const code = uncommented(css)
    for (const block of code.matchAll(/@keyframes[^{]+\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      const props = Array.from(block[1].matchAll(/([a-z-]+):[^;}]+[;}]/g)).map(match => match[1])
      for (const prop of props)
        expect([`opacity`, `transform`, `translate`].includes(prop), `${prop} 不该出现在 keyframes 里`).toBe(true)
    }
  })
})
