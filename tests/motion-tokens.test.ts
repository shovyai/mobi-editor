import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MOTION_EASE, MOTION_MS } from '@/utils/motion-tokens'

const root = process.cwd()
const read = (path: string) => readFileSync(resolve(root, path), `utf8`)
const motionCss = read(`apps/web/src/assets/motion.css`)

function cssToken(name: string) {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(motionCss)?.[1].trim()
}

describe(`动效令牌只有一个来源：assets/motion.css`, () => {
  it(`时长：instant 80 / fast 150 / base 220 / exit 180 / emphasis 320，另有 loop 2400 和 spin 900`, () => {
    expect(MOTION_MS).toEqual({ instant: 80, fast: 150, base: 220, exit: 180, emphasis: 320, loop: 2400, spin: 900 })
  })

  it(`缓动：四条曲线`, () => {
    expect(MOTION_EASE).toEqual({
      standard: `cubic-bezier(.2, 0, 0, 1)`,
      emphasis: `cubic-bezier(.3, 0, 0, 1)`,
      exit: `cubic-bezier(.4, 0, 1, 1)`,
      seal: `cubic-bezier(.3, 1.4, .5, 1)`,
    })
  })

  it(`tS 里的数值与 CSS 变量逐项相等`, () => {
    for (const [name, ms] of Object.entries(MOTION_MS))
      expect(`${ms}ms`, name).toBe(cssToken(`--mobi-dur-${name}`))
    for (const [name, curve] of Object.entries(MOTION_EASE))
      expect(curve, name).toBe(cssToken(`--mobi-ease-${name}`))
  })

  it(`tokens.css 引入 motion.css，自己不再定义时长和曲线`, () => {
    const tokens = read(`apps/web/src/assets/tokens.css`)
    expect(tokens).toMatch(/@import\s+['"]\.\/motion\.css['"]/)
    expect(tokens).not.toMatch(/--mobi-dur-[\w-]+\s*:/)
    expect(tokens).not.toMatch(/--mobi-ease-[\w-]+\s*:/)
  })

  it(`动效令牌只在 :root 里，深浅色共用`, () => {
    expect(motionCss).toContain(`:root {`)
    expect(motionCss).not.toContain(`.dark`)
  })

  it(`step-motion 和 ai-motion 不再手写时长和曲线，数值取自 motion-tokens`, () => {
    for (const path of [`apps/web/src/utils/step-motion.ts`, `apps/web/src/utils/ai/ai-motion.ts`]) {
      const source = read(path)
      expect(source, path).toContain(`motion-tokens`)
      expect(source, path).not.toMatch(/cubic-bezier\(/)
      expect(source, path).not.toMatch(/=\s*(?:80|150|180|220|320)\b/)
      expect(source, path).not.toMatch(/\b(?:fast|base|emphasis):\s*\d/)
    }
  })

  it(`tailwind 的默认过渡也指向令牌，transition-colors 之类的类不会悄悄用 150ms 和 Tailwind 自带曲线`, () => {
    const css = read(`apps/web/src/assets/index.css`)
    expect(css).toMatch(/--default-transition-duration:\s*var\(--mobi-dur-fast\)/)
    expect(css).toMatch(/--default-transition-timing-function:\s*var\(--mobi-ease-standard\)/)
  })
})
