import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EASE_STANDARD, MOTION_MS, resolveStepMotion, shouldPulseSave } from '@/utils/step-motion'

const tokens = readFileSync(resolve(process.cwd(), `apps/web/src/assets/motion.css`), `utf8`)

function token(name: string) {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1].trim()
}

describe(`动效数值与设计令牌一致`, () => {
  it(`时长和缓动取自 tokens.css，不另起一套`, () => {
    expect(`${MOTION_MS.fast}ms`).toBe(token(`--mobi-dur-fast`))
    expect(`${MOTION_MS.base}ms`).toBe(token(`--mobi-dur-base`))
    expect(`${MOTION_MS.emphasis}ms`).toBe(token(`--mobi-dur-emphasis`))
    expect(EASE_STANDARD).toBe(token(`--mobi-ease-standard`))
  })
})

describe(`步骤切换的入场方向`, () => {
  const motion = { reducedMotion: false }

  it(`往前走（写 → 排版 → 发布）：从右边进来`, () => {
    expect(resolveStepMotion(`write`, `layout`, motion)?.x).toBeGreaterThan(0)
    expect(resolveStepMotion(`layout`, `publish`, motion)?.x).toBeGreaterThan(0)
  })

  it(`往回走：从左边进来`, () => {
    expect(resolveStepMotion(`publish`, `layout`, motion)?.x).toBeLessThan(0)
    expect(resolveStepMotion(`layout`, `write`, motion)?.x).toBeLessThan(0)
  })

  it(`稿子库在「写」的左边：进稿子库从左进，从稿子库回来从右进`, () => {
    expect(resolveStepMotion(`write`, `drafts`, motion)?.x).toBeLessThan(0)
    expect(resolveStepMotion(`drafts`, `write`, motion)?.x).toBeGreaterThan(0)
  })

  it(`位移很小（不超过 16px），时长用基准时长，不拖沓`, () => {
    const result = resolveStepMotion(`write`, `layout`, motion)!

    expect(Math.abs(result.x)).toBeLessThanOrEqual(16)
    expect(result.duration).toBe(MOTION_MS.base)
    expect(result.easing).toBe(EASE_STANDARD)
  })

  it(`没有上一步（首次打开）或原地不动：不播放`, () => {
    expect(resolveStepMotion(null, `write`, motion)).toBeNull()
    expect(resolveStepMotion(undefined, `write`, motion)).toBeNull()
    expect(resolveStepMotion(`write`, `write`, motion)).toBeNull()
  })

  it(`用户设置了「减少动态效果」：不位移，只留一次很短的淡入`, () => {
    const result = resolveStepMotion(`write`, `layout`, { reducedMotion: true })!

    expect(result.x).toBe(0)
    expect(result.duration).toBeLessThanOrEqual(MOTION_MS.fast)
  })

  it(`起始透明度不是全透明，避免闪出空白`, () => {
    const result = resolveStepMotion(`write`, `layout`, motion)!

    expect(result.opacity).toBeGreaterThan(0)
    expect(result.opacity).toBeLessThan(1)
  })
})

describe(`保存涟漪的节流`, () => {
  it(`连续打字时不要每次都漾：离上一次不到 2 秒不再触发`, () => {
    expect(shouldPulseSave(10_000, 9_000)).toBe(false)
    expect(shouldPulseSave(10_000, 7_900)).toBe(true)
  })

  it(`第一次（没有上一次）会触发`, () => {
    expect(shouldPulseSave(10_000, 0)).toBe(true)
  })
})
