import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`桌面版停用说明`, () => {
  const pagePath = `apps/web/public/desktop.html`

  it(`提供可独立访问的中文迁移页`, () => {
    expect(existsSync(resolve(process.cwd(), pagePath))).toBe(true)

    const page = readSource(pagePath)
    expect(page).toContain(`lang="zh-CN"`)
    expect(page).toContain(`name="viewport"`)
    expect(page).toContain(`墨笔桌面版已停止提供。`)
    expect(page).toContain(`href="./"`)
    expect(page).toContain(`网页版功能相同`)
    expect(page).toContain(`已安装版可继续使用`)
    expect(page).toContain(`不再更新`)
    expect(page).toContain(`怎么把稿子搬到网页版`)
    expect(page).toContain(`文件夹`)
    expect(page).toContain(`文件 → 导出 → Markdown`)
    expect(page).toContain(`图床不用再配置`)
    expect(page).toContain(`墨笔会内置图片空间（上线后见更新说明）`)
    expect(page).toContain(`打开网页版`)
  })

  it(`无需脚本或外部资源，并适配窄屏和深色模式`, () => {
    const page = readSource(pagePath)

    expect(page).not.toMatch(/<script\b/i)
    expect(page).not.toMatch(/\son\w+\s*=/i)
    expect(page).not.toMatch(/javascript:/i)
    expect(page).not.toMatch(/<(?:link|img|iframe|video|audio|source|object)\b/i)
    expect(page).not.toMatch(/https?:\/\//i)
    expect(page).not.toMatch(/(?:@import|url\s*\()/i)
    expect(page).toMatch(/font-family:\s*(?:-apple-system|system-ui)/)
    expect(page).toContain(`@media (prefers-color-scheme: dark)`)
    expect(page).toMatch(/@media\s*\(max-width:\s*390px\)/)
  })
})
