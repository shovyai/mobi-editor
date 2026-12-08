import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  blockCategories,
  convertBlocksForWeChat,
} from '@/utils/blocks/registry'

const blockDir = resolve(process.cwd(), `apps/web/src/utils/blocks`)

function collectTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      return collectTsFiles(path)
    }
    return entry.name.endsWith(`.ts`) ? [path] : []
  })
}

function stripComments(source: string) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ``)
    .replace(/^\s*\/\/.*$/gm, ``)
}

const sourceFiles = collectTsFiles(blockDir).map(path => path.slice(blockDir.length + 1))
const allPresets = blockCategories.flatMap(category => (
  category.presets.map(preset => ({ category, preset }))
))

describe(`板块库只用贴进公众号后还能保留的写法`, () => {
  it.each(sourceFiles)(`%s 不用 data URI 背景图和渐变`, (file) => {
    const source = stripComments(readFileSync(`${blockDir}/${file}`, `utf8`))
    expect(source).not.toMatch(/data:image/i)
    expect(source).not.toMatch(/(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i)
  })

  it.each(allPresets)(`$preset.id 预览和导出都不带 data URI 或渐变`, ({ category, preset }) => {
    const preview = category.build(preset, category.createDefaultState(preset))
    const holder = document.createElement(`div`)
    holder.innerHTML = preview
    convertBlocksForWeChat(holder)

    for (const html of [preview, holder.innerHTML]) {
      expect(html, preset.id).not.toMatch(/data:image/i)
      expect(html, preset.id).not.toMatch(/(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i)
    }
  })
})
