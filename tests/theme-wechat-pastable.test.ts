import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const themeDir = `${resolve(process.cwd(), `packages/shared/src/configs/theme-css`)}/`
// base.css 里的 position 只服务相册等版式预览，复制时由 convertMediaLayoutsForWeChat 另行改写。
const themeFiles = readdirSync(themeDir).filter(file => file.endsWith(`.css`) && file !== `base.css`)

function stripComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, ``)
}

describe(`主题只用贴进公众号后还能保留的写法`, () => {
  it.each(themeFiles)(`%s 不用 data URI 背景图、渐变和定位`, (file) => {
    const css = stripComments(readFileSync(`${themeDir}${file}`, `utf8`))
    expect(css).not.toMatch(/url\(\s*["']?data:/i)
    expect(css).not.toMatch(/gradient\s*\(/i)
    expect(css).not.toMatch(/position\s*:\s*(?:absolute|fixed|sticky)/i)
  })

  it(`base.css 同样不用 data URI 背景图和渐变`, () => {
    const css = stripComments(readFileSync(`${themeDir}base.css`, `utf8`))
    expect(css).not.toMatch(/url\(\s*["']?data:/i)
    expect(css).not.toMatch(/gradient\s*\(/i)
  })
})
