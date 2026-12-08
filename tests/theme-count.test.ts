import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { themeCategoryOptions } from '@mobi/shared/configs/theme'
import { describe, expect, it } from 'vitest'
import { themeCountPlugin } from '../apps/web/plugins/vite-plugin-theme-count'
import { themeCount } from '../scripts/lib/theme-count.mjs'

describe(`共享主题数量`, () => {
  it(`等于所有主题分类的 themes 数组长度之和`, () => {
    expect(themeCount()).toBe(themeCategoryOptions.reduce((sum, category) => sum + category.themes.length, 0))
  })

  it(`配置中没有主题时直接失败`, () => {
    const dir = mkdtempSync(resolve(tmpdir(), `mobi-themes-`))
    try {
      const file = resolve(dir, `theme.ts`)
      writeFileSync(file, `export const themeCategoryOptions = [{ themes: [] }]`)
      expect(() => themeCount(file)).toThrow(/主题数量/)
    }
    finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it.each([`serve`, `build`])(`%s 的 HTML 转换替换全部占位符`, () => {
    const plugin = themeCountPlugin()
    const hook = plugin.transformIndexHtml as { handler: (html: string) => string }
    expect(hook.handler(`{{themeCount}} 套主题 {{themeCount}}`)).toBe(`${themeCount()} 套主题 ${themeCount()}`)
    expect(plugin.apply).toBeUndefined()
  })

  it(`最终构建资产残留占位符时失败`, () => {
    const hook = themeCountPlugin().generateBundle as (...args: unknown[]) => unknown
    expect(() => hook.call({}, {}, { 'index.html': { type: `asset`, fileName: `index.html`, source: `{{themeCount}}` } })).toThrow(/themeCount/)
  })
})
