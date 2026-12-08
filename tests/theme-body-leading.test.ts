import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = resolve(process.cwd(), `packages/shared/src/configs/theme-css`)
const themes = readdirSync(dir)
  .filter(file => file.endsWith(`.css`) && !/^(?:base|skeleton|index)\./.test(file))
  .map(file => [file.replace(/\.css$/, ``), readFileSync(resolve(dir, file), `utf8`)] as const)

/** 正文行距（行高 / 字号）。缩略图和预览都按它排，一个主题偏紧，在主题库里一眼就看出来 */
describe(`所有主题的正文行距不低于 1.75（宁松不紧，和默认的 1.84 同一档）`, () => {
  it.each(themes)(`%s`, (_id, css) => {
    const declared = /--sk-body-leading:\s*[\d.]+;/.exec(css)?.[0]
    const leading = declared ? Number.parseFloat(declared.split(`:`)[1]) : 1.8
    expect(leading).toBeGreaterThanOrEqual(1.75)
  })

  it(`对照简报标题后的导语段落也不比正文紧`, () => {
    const brief = themes.find(([id]) => id === `brief`)?.[1] ?? ``
    const lead = /h1 \+ p \{[^}]*line-height:\s*([\d.]+);/.exec(brief)?.[1]
    expect(Number(lead)).toBeGreaterThanOrEqual(1.75)
  })
})
