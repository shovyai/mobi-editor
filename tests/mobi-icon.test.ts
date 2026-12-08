import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApp, h } from 'vue'
import { MobiIcon } from '@/components/ui/icon'

const root = process.cwd()

/** 假图标：和 lucide 一样接收 size / strokeWidth，把它们写成 svg 属性 */
function FakeIcon(props: Record<string, unknown>, { attrs }: { attrs: Record<string, unknown> }) {
  return h(`svg`, { 'width': props.size, 'height': props.size, 'stroke-width': props.strokeWidth, ...attrs })
}
FakeIcon.props = [`size`, `strokeWidth`]

function render(props: Record<string, unknown>) {
  const el = document.createElement(`div`)
  createApp({ render: () => h(MobiIcon, { icon: FakeIcon, ...props }) }).mount(el)
  return el.firstElementChild as SVGElement
}

describe(`mobiIcon 组件`, () => {
  it(`默认 16px、线宽 1.75、对读屏隐藏、不被挤扁`, () => {
    const svg = render({})
    expect(svg.getAttribute(`width`)).toBe(`16`)
    expect(svg.getAttribute(`height`)).toBe(`16`)
    expect(svg.getAttribute(`stroke-width`)).toBe(`1.75`)
    expect(svg.getAttribute(`aria-hidden`)).toBe(`true`)
    expect(svg.getAttribute(`class`)).toContain(`shrink-0`)
  })

  it(`size 取 14 和 20，线宽不随尺寸变`, () => {
    for (const size of [14, 20]) {
      const svg = render({ size })
      expect(svg.getAttribute(`width`)).toBe(String(size))
      expect(svg.getAttribute(`stroke-width`)).toBe(`1.75`)
    }
  })

  it(`class 与其它属性（颜色、fill）照常透传`, () => {
    const svg = render({ class: `text-mobi-t3`, fill: `currentColor` })
    expect(svg.getAttribute(`class`)).toContain(`text-mobi-t3`)
    expect(svg.getAttribute(`class`)).toContain(`shrink-0`)
    expect(svg.getAttribute(`fill`)).toBe(`currentColor`)
  })
})

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const files = walk(resolve(root, `apps/web/src`))
  .filter(path => path.endsWith(`.vue`))
  .map((path) => {
    const source = readFileSync(path, `utf8`)
    const rel = relative(resolve(root, `apps/web/src`), path)
    const names = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-vue-next['"]/g)]
      .flatMap(m => m[1].split(`,`).map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+as\s+/).pop()!))
    const template = source.match(/<template[\s\S]*<\/template>/)?.[0] ?? ``
    return { rel, names, template }
  })

const TAG = (name: string) => new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, `g`)

describe(`图标只通过 MobiIcon 渲染`, () => {
  const withLucide = files.filter(f => f.names.length)

  it(`扫得到 lucide 的使用文件`, () => {
    expect(withLucide.length + files.filter(f => f.template.includes(`<MobiIcon`)).length).toBeGreaterThan(60)
  })

  it(`模板里不直接写 <LucideIcon>，没有例外（空状态用 EmptyIllustration）`, () => {
    const bad = withLucide.flatMap(f => f.names
      .flatMap(n => [...f.template.matchAll(TAG(n))].map(() => `${f.rel}: <${n}>`)))
    expect(bad).toEqual([])
  })

  it(`动态图标 <component :is> 也要换成 MobiIcon`, () => {
    const bad = withLucide.flatMap(f => [...f.template.matchAll(/<component\b(?:[^>"']|"[^"]*"|'[^']*')*>/g)]
      .map(m => m[0])
      .filter(tag => /:is="[^"]*"/.test(tag))
      .filter((tag) => {
        const expr = /:is="([^"]*)"/.exec(tag)![1]
        return /icon/i.test(expr) || f.names.some(n => new RegExp(`\\b${n}\\b`).test(expr))
      })
      .map(tag => `${f.rel}: ${tag.replace(/\s+/g, ` `).slice(0, 80)}`))
    expect(bad).toEqual([])
  })

  const icons = files.flatMap(f => [...f.template.matchAll(TAG(`MobiIcon`))].map(m => ({ rel: f.rel, tag: m[0] })))

  it(`模板里的 mobiIcon 用得很广`, () => {
    expect(icons.length).toBeGreaterThan(250)
  })

  it(`mobiIcon 上不写线宽，也不用 size-* / w-* / h-* 另定尺寸`, () => {
    const bad = icons
      .filter(i => /(?:^|\s):?stroke-width=|(?:^|\s):?strokeWidth=|(?<![\w-])(?:size|w|h)-(?:\d|\[)/.test(i.tag))
      .map(i => `${i.rel}: ${i.tag.replace(/\s+/g, ` `).slice(0, 100)}`)
    expect(bad).toEqual([])
  })

  it(`size 只取 14 / 16 / 20`, () => {
    const bad = icons
      .map(i => ({ ...i, size: /(?:^|\s):?size="([^"]+)"/.exec(i.tag)?.[1] }))
      .filter(i => i.size !== undefined && ![`14`, `16`, `20`].includes(i.size))
      .map(i => `${i.rel}: size="${i.size}"`)
    expect(bad).toEqual([])
  })
})
