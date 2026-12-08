import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, `..`)
const SRC = `apps/web/src`
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

const componentPath = `${SRC}/components/ui/illustration/EmptyIllustration.vue`
const indexPath = `${SRC}/components/ui/illustration/index.ts`
const component = existsSync(resolve(ROOT, componentPath)) ? read(componentPath) : ``
const template = component.slice(component.indexOf(`<template>`), component.indexOf(`</template>`))
const style = component.slice(component.indexOf(`<style`))

/** 取出一条 CSS 规则的声明块；找不到就让用例失败 */
function rule(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, `\\$&`)
  const match = source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, `u`))
  expect(match, selector).not.toBeNull()
  return match![1]
}

const LABELS: Record<string, string> = {
  paper: `一张空白稿纸和一支毛笔`,
  images: `两张叠在一起的画框`,
  search: `放大镜没有找到内容`,
  error: `撕开的稿纸和一滴墨`,
}

describe(`空状态插画组件`, () => {
  it(`组件和 index.ts 都在，index 导出 EmptyIllustration`, () => {
    expect(existsSync(resolve(ROOT, componentPath))).toBe(true)
    expect(existsSync(resolve(ROOT, indexPath))).toBe(true)
    expect(read(indexPath)).toMatch(/export \{ default as EmptyIllustration \} from '\.\/EmptyIllustration\.vue'/u)
  })

  it(`props：name 四个取值，compact 可选`, () => {
    expect(component).toMatch(/name: `paper` \| `images` \| `search` \| `error`/u)
    expect(component).toMatch(/compact\?: boolean/u)
  })

  it(`四张 SVG 都有：v-if / v-else-if 对应四个 name，根 svg 带 role="img" 和中文 aria-label`, () => {
    const svgs = [...template.matchAll(/<svg\b[^>]*>/gu)].map(m => m[0])
    expect(svgs).toHaveLength(4)
    for (const [name, label] of Object.entries(LABELS)) {
      expect(template, name).toMatch(new RegExp(`v-(?:else-)?if="name === \`${name}\`"|v-(?:else-)?if="name === '${name}'"`, `u`))
      expect(svgs.some(tag => tag.includes(`aria-label="${label}"`)), label).toBe(true)
    }
    for (const tag of svgs) {
      expect(tag).toContain(`role="img"`)
      expect(tag).toMatch(/aria-label="[^"]+"/u)
      expect(tag).toContain(`viewBox="0 0 200 130"`)
      expect(tag).not.toContain(`aria-hidden`)
      expect(tag).toContain(`mobi-illustration`)
    }
  })

  it(`紧凑版加 mobi-illustration--compact 修饰`, () => {
    expect(template).toContain(`mobi-illustration--compact`)
    expect(template).toMatch(/compact/u)
  })

  it(`颜色只用令牌：没有十六进制色，也没有 rgb(`, () => {
    expect(component).not.toMatch(/#[0-9a-f]{3,8}\b/iu)
    expect(component).not.toMatch(/rgba?\(/iu)
  })

  it(`用到的颜色只有 tint 四色、surface、primary、text-on-primary、text 和 currentColor`, () => {
    const vars = new Set([...component.matchAll(/var\((--[\w-]+)/gu)].map(m => m[1]))
    const allowed = new Set([
      `--mobi-tint-sand`,
      `--mobi-tint-peri`,
      `--mobi-tint-butter`,
      `--mobi-tint-blush`,
      `--mobi-surface`,
      `--mobi-primary`,
      `--mobi-text-on-primary`,
      `--mobi-text`,
      `--ill-sw`,
    ])
    for (const v of vars)
      expect(allowed.has(v), v).toBe(true)
    for (const tint of [`sand`, `peri`, `butter`, `blush`])
      expect(vars.has(`--mobi-tint-${tint}`), tint).toBe(true)
    expect(vars.has(`--mobi-surface`)).toBe(true)
    expect(vars.has(`--mobi-primary`)).toBe(true)
    expect(vars.has(`--mobi-text-on-primary`)).toBe(true)
    expect(component).toContain(`currentColor`)
  })

  it(`类名带 mi- 前缀，不用 .ill / .pp 之类的短名`, () => {
    for (const cls of [`mi-ln`, `mi-pp`, `mi-tx`, `mi-ink`, `mi-seal`, `mi-mark`])
      expect(component, cls).toContain(cls)
    expect(component).not.toMatch(/class="(?:ill|pp|tx|ln|ink|seal|mark)[" ]/u)
    expect(style).not.toMatch(/\.(?:ill|pp|tx|ln|ink|seal|mark)\b/u)
  })

  it(`完整版 200×130、描边 1.75；紧凑版 120×78、描边 2.9；块级、文字色`, () => {
    const base = rule(style, `.mobi-illustration`)
    expect(base).toContain(`--ill-sw: 1.75`)
    expect(base).toContain(`width: 200px`)
    expect(base).toContain(`height: 130px`)
    expect(base).toContain(`display: block`)
    expect(base).toContain(`color: var(--mobi-text)`)
    const compact = rule(style, `.mobi-illustration--compact`)
    expect(compact).toContain(`--ill-sw: 2.9`)
    expect(compact).toContain(`width: 120px`)
    expect(compact).toContain(`height: 78px`)
  })

  it(`描边规则：线、稿纸、稿纸文字线、墨点、印章、印章笔画`, () => {
    expect(rule(style, `.mi-ln`)).toContain(`stroke: currentColor`)
    expect(rule(style, `.mi-ln`)).toContain(`stroke-width: var(--ill-sw)`)
    expect(rule(style, `.mi-ln`)).toContain(`fill: none`)
    expect(rule(style, `.mi-pp`)).toContain(`fill: var(--mobi-surface)`)
    expect(rule(style, `.mi-pp`)).toContain(`stroke-width: var(--ill-sw)`)
    expect(rule(style, `.mi-tx`)).toContain(`opacity: 0.42`)
    expect(rule(style, `.mi-tx`)).toContain(`stroke-width: var(--ill-sw)`)
    expect(rule(style, `.mi-ink`)).toContain(`fill: currentColor`)
    expect(rule(style, `.mi-seal`)).toContain(`fill: var(--mobi-primary)`)
    expect(rule(style, `.mi-mark`)).toContain(`fill: var(--mobi-text-on-primary)`)
  })

  it(`放大镜手柄比其他线粗一倍（CSS 规则，不是 SVG 属性）`, () => {
    expect(rule(style, `.mi-ln--thick`)).toContain(`stroke-width: calc(var(--ill-sw) * 2)`)
    expect(template).toContain(`mi-ln mi-ln--thick`)
    expect(template).not.toMatch(/stroke-width="calc/u)
  })

  it(`色块用 tint 令牌：paper 沙、images 靛、search 黄、error 粉`, () => {
    const part = (name: string) => {
      const start = template.search(new RegExp(`name === (?:\`|')${name}(?:\`|')`, `u`))
      expect(start, name).toBeGreaterThanOrEqual(0)
      return template.slice(start, template.indexOf(`</svg>`, start))
    }
    expect(part(`paper`)).toContain(`var(--mobi-tint-sand)`)
    expect(part(`images`)).toContain(`var(--mobi-tint-peri)`)
    expect(part(`search`)).toContain(`var(--mobi-tint-butter)`)
    expect(part(`error`)).toContain(`var(--mobi-tint-blush)`)
  })
})

describe(`稿子页空状态的插画映射`, () => {
  const empty = read(`${SRC}/components/drafts/DraftsEmpty.vue`)

  it(`引入 EmptyIllustration，不再留空的 art 容器`, () => {
    expect(empty).toContain(`EmptyIllustration`)
    expect(empty).not.toContain(`<slot name="illustration"`)
  })

  it(`all / favorite / trash 用 paper，search 用 search，都是完整版`, () => {
    expect(empty).toMatch(/kind === `search` \? `search` : `paper`/u)
    const tag = empty.match(/<EmptyIllustration[^>]*>/u)?.[0] ?? ``
    expect(tag).toContain(`:name="art"`)
    expect(tag).not.toContain(`compact`)
  })

  it(`文案和按钮没变`, () => {
    for (const text of [`还没有稿子`, `还没有收藏`, `没有删掉的稿子`, `换个关键词，或者清空搜索，看全部稿子。`, `新建稿子`, `导入 Markdown`, `清空搜索`])
      expect(empty, text).toContain(text)
  })
})

describe(`我的图片的空状态与搜索无结果`, () => {
  const library = read(`${SRC}/components/assets/ImageSpaceLibrary.vue`)
  const grid = read(`${SRC}/components/assets/AssetGrid.vue`)

  it(`图片空状态：images 完整版`, () => {
    expect(library).toMatch(/<EmptyIllustration name="images" class="my-images__art"/u)
    expect(library).not.toContain(`7c 会在这里放空状态插画`)
  })

  it(`搜索无结果：search 完整版 + 宋体标题「没找到「xx」」+ 一句话，没有新按钮`, () => {
    expect(grid).toContain(`EmptyIllustration`)
    expect(grid).toMatch(/<EmptyIllustration name="search"/u)
    expect(grid).toContain(`没找到「`)
    expect(grid).toContain(`换个关键词，或者清空搜索，看全部图片。`)
    expect(grid).toContain(`font-serif-cn`)
    const block = grid.slice(grid.indexOf(`asset-tiles__none`), grid.indexOf(`asset-tiles__more`))
    expect(block).not.toContain(`<Button`)
    expect(grid).not.toMatch(/\.asset-tiles__none-title\s*\{[^}]*font-size:\s*\d/u)
  })
})

describe(`6 个文件的大号图标换成紧凑插画`, () => {
  const cases: Array<{ file: string, removed: string[], name: string }> = [
    { file: `components/editor/ImageQuickInsertDialog.vue`, removed: [`UploadCloud`], name: `images` },
    { file: `components/editor/FolderSourcePanel.vue`, removed: [`FolderClosed`, `FolderOpen`], name: `paper` },
    { file: `components/editor/InsertMpCardDialog.vue`, removed: [], name: `paper` },
    { file: `components/editor/TemplateDialog.vue`, removed: [], name: `paper` },
    { file: `components/editor/ImportMarkdownDialog.vue`, removed: [`FileText`], name: `paper` },
    { file: `components/editor/post-slider/index.vue`, removed: [], name: `paper` },
  ]

  for (const { file, removed, name } of cases) {
    it(`${file}：改用 <EmptyIllustration name="${name}" compact />，旧图标的 lucide 导入已删`, () => {
      const source = read(`${SRC}/${file}`)
      expect(source).toContain(`import { EmptyIllustration } from '@/components/ui/illustration'`)
      expect(source).toMatch(new RegExp(`<EmptyIllustration[^>]*name="${name}"[^>]*\\bcompact\\b|<EmptyIllustration[^>]*\\bcompact\\b[^>]*name="${name}"`, `u`))
      const lucide = source.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-vue-next['"]/u)?.[1] ?? ``
      for (const icon of removed)
        expect(lucide, icon).not.toMatch(new RegExp(`\\b${icon}\\b`, `u`))
    })
  }

  it(`没有留下直接写在模板里的 lucide 大图标标签`, () => {
    const names = [`UploadCloud`, `FolderClosed`, `FolderOpen`, `Rss`, `Package`]
    for (const { file } of cases) {
      const source = read(`${SRC}/${file}`)
      const tpl = source.match(/<template[\s\S]*<\/template>/u)?.[0] ?? ``
      for (const name of names)
        expect(tpl, `${file} <${name}>`).not.toMatch(new RegExp(`<${name}\\b`, `u`))
    }
    const post = read(`${SRC}/components/editor/post-slider/index.vue`)
    const tplPost = post.match(/<template[\s\S]*<\/template>/u)?.[0] ?? ``
    expect(tplPost).not.toMatch(/<FileText\b/u)
    const imp = read(`${SRC}/components/editor/ImportMarkdownDialog.vue`)
    expect(imp.match(/<template[\s\S]*<\/template>/u)?.[0] ?? ``).not.toMatch(/<FileText\b/u)
  })
})

describe(`插画只进异步块：主入口里的文件不引用它`, () => {
  const mainEntry = [
    `${SRC}/views/lazy-pages.ts`,
    `${SRC}/views/lazy-dialogs.ts`,
    `${SRC}/components/library/BlockLibraryPage.vue`,
    `${SRC}/components/library/ThemeLibraryPage.vue`,
    `${SRC}/components/library/ImageLibraryPage.vue`,
  ]
  for (const path of mainEntry) {
    it(`${path} 不 import EmptyIllustration`, () => {
      expect(read(path)).not.toMatch(/EmptyIllustration|ui\/illustration/u)
    })
  }
})
