import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import * as icons from '@/components/ui/icon'
import { MobiIcon } from '@/components/ui/icon'
import * as nodes from '@/components/ui/icon/custom/nodes'

const root = process.cwd()
const read = (rel: string) => readFileSync(resolve(root, rel), `utf8`)

const NAMES = [
  `DraftIcon`,
  `AssetsIcon`,
  `ThemeIcon`,
  `ComponentIcon`,
  `ImageLayoutIcon`,
  `RewriteIcon`,
  `WechatCopyIcon`,
  `SealIcon`,
] as const
type Name = typeof NAMES[number]

type Node = [string, Record<string, string | number>]
const nodeOf = (name: Name) => (nodes as unknown as Record<string, Node[]>)[name]

/** 每个图标至少 1 段用来在渲染结果里认的 d（取第一个 path） */
const firstD = (name: Name) => nodeOf(name).find(([tag]) => tag === `path`)![1].d as string

const ALLOWED_FILL = /^(?:currentColor|var\(--mobi-icon-(?:sand|peri|mint|butter|blush)\)|var\(--mobi-primary\))$/

describe(`自绘图标导出`, () => {
  it(`8 个组件都从 components/ui/icon 导出`, () => {
    for (const name of NAMES)
      expect((icons as Record<string, unknown>)[name], name).toBeTypeOf(`function`)
  })

  it(`cUSTOM_ICON_NAMES 有 8 个且名字唯一`, () => {
    expect(icons.CUSTOM_ICON_NAMES).toHaveLength(8)
    expect(new Set(icons.CUSTOM_ICON_NAMES).size).toBe(8)
    expect([...icons.CUSTOM_ICON_NAMES].sort()).toEqual([`mobi-assets`, `mobi-component`, `mobi-draft`, `mobi-image-layout`, `mobi-rewrite`, `mobi-seal`, `mobi-theme`, `mobi-wechat-copy`])
  })
})

/** 粗查 path 的 d：绝对坐标命令（大写）里的数值落在 [0, 24]；相对命令不查 */
function absoluteNumbers(d: string) {
  const out: number[] = []
  for (const [, cmd, args] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    if (cmd === cmd.toLowerCase() || cmd === `A`)
      continue
    out.push(...(args.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number))
  }
  return out
}

describe(`自绘图标的节点数据`, () => {
  for (const name of NAMES) {
    describe(name, () => {
      const list = nodeOf(name)

      it(`不写 stroke / stroke-width，fill 只用允许的值`, () => {
        for (const [, attrs] of list) {
          const keys = Object.keys(attrs)
          expect(keys).not.toContain(`stroke`)
          expect(keys).not.toContain(`stroke-width`)
          expect(keys).not.toContain(`strokeWidth`)
          expect(keys).not.toContain(`style`)
          if (attrs.fill !== undefined)
            expect(String(attrs.fill)).toMatch(ALLOWED_FILL)
          for (const value of Object.values(attrs))
            expect(String(value)).not.toMatch(/#[0-9a-f]{3,8}|rgb\(|hsl\(/i)
        }
      })

      it(`至少有一块色块（填色形状），印章之外的色块用 --mobi-icon-*`, () => {
        const fills = list.map(([, a]) => a.fill).filter(f => f && f !== `currentColor`).map(String)
        expect(fills.length).toBeGreaterThan(0)
        if (name === `SealIcon`)
          expect(fills.every(f => f === `var(--mobi-primary)`)).toBe(true)
        else
          expect(fills.every(f => f.startsWith(`var(--mobi-icon-`))).toBe(true)
      })

      it(`坐标都在 24 网格内`, () => {
        for (const [tag, attrs] of list) {
          if (tag === `path`) {
            for (const n of absoluteNumbers(String(attrs.d)))
              expect(n).toBeGreaterThanOrEqual(0)
            for (const n of absoluteNumbers(String(attrs.d)))
              expect(n).toBeLessThanOrEqual(24)
          }
          else if (tag === `rect`) {
            expect(Number(attrs.x)).toBeGreaterThanOrEqual(0)
            expect(Number(attrs.y)).toBeGreaterThanOrEqual(0)
            expect(Number(attrs.x) + Number(attrs.width)).toBeLessThanOrEqual(24)
            expect(Number(attrs.y) + Number(attrs.height)).toBeLessThanOrEqual(24)
          }
          else if (tag === `circle`) {
            const r = Number(attrs.r)
            expect(Number(attrs.cx) - r).toBeGreaterThanOrEqual(0)
            expect(Number(attrs.cy) - r).toBeGreaterThanOrEqual(0)
            expect(Number(attrs.cx) + r).toBeLessThanOrEqual(24)
            expect(Number(attrs.cy) + r).toBeLessThanOrEqual(24)
          }
          else {
            throw new Error(`${name}: 意外的标签 ${tag}`)
          }
        }
      })
    })
  }
})

describe(`通过 MobiIcon 渲染`, () => {
  for (const name of NAMES) {
    it(`${name}：svg、尺寸、线宽 1.75、对读屏隐藏、viewBox、d 与色块`, async () => {
      const icon = (icons as unknown as Record<string, never>)[name]
      const html = await renderToString(createSSRApp({ render: () => h(MobiIcon, { icon, size: 16 }) }))
      expect(html).toContain(`<svg`)
      expect(html).toContain(`width="16"`)
      expect(html).toContain(`height="16"`)
      expect(html).toContain(`stroke-width="1.75"`)
      expect(html).toContain(`aria-hidden="true"`)
      expect(html).toContain(`viewBox="0 0 24 24"`)
      expect(html).toContain(`stroke="currentColor"`)
      expect(html).toContain(`d="${firstD(name)}"`)
      const fill = nodeOf(name).map(([, a]) => a.fill).find(f => f && f !== `currentColor`)
      expect(html).toContain(`fill="${fill}"`)
    })
  }
})

describe(`令牌`, () => {
  const css = read(`apps/web/src/assets/tokens.css`)
  const light = css.slice(css.indexOf(`:root {`), css.indexOf(`.dark {`))
  const dark = css.slice(css.indexOf(`.dark {`))
  const names = [...css.matchAll(/--mobi-icon-[a-z]+(?=:)/g)].map(m => m[0])

  it(`5 个色块令牌在 :root 和 .dark 里各定义一次`, () => {
    const uniq = [...new Set(names)]
    expect(uniq.sort()).toEqual([`--mobi-icon-blush`, `--mobi-icon-butter`, `--mobi-icon-mint`, `--mobi-icon-peri`, `--mobi-icon-sand`])
    for (const name of uniq) {
      expect(light.match(new RegExp(`${name}:`, `g`)), `${name} :root`).toHaveLength(1)
      expect(dark.match(new RegExp(`${name}:`, `g`)), `${name} .dark`).toHaveLength(1)
    }
  })

  it(`深色用对应 ink 色按 38% 混透明`, () => {
    for (const hue of [`sand`, `peri`, `mint`, `butter`, `blush`])
      expect(dark).toContain(`--mobi-icon-${hue}: color-mix(in srgb, var(--mobi-tint-${hue}-ink) 38%, transparent);`)
  })
})

/** 取 <script> 里 lucide 的具名导入 */
function lucideNames(source: string) {
  return [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-vue-next['"]/g)]
    .flatMap(m => m[1].split(`,`).map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+as\s+/).pop()!))
}

/** dataDriven：图标是数据里的组件引用（NavItem / rows），模板里是 `<MobiIcon :icon="item.icon">`，另有专门断言 */
const WIRED: Array<{ file: string, uses: Name[], dropped: string[], dataDriven?: true }> = [
  { file: `components/shell/AppHeader.vue`, uses: [`DraftIcon`, `AssetsIcon`], dropped: [`Files`, `Images`] },
  { file: `components/drafts/DraftsNav.vue`, uses: [`DraftIcon`, `AssetsIcon`, `ThemeIcon`, `ComponentIcon`], dropped: [`FileText`, `Image`, `ImageIcon`, `Palette`, `LayoutTemplate`], dataDriven: true },
  { file: `components/layout/LayoutNarrow.vue`, uses: [`ThemeIcon`, `ComponentIcon`], dropped: [`Palette`, `LayoutGrid`] },
  { file: `components/drawers/AssetsDrawer.vue`, uses: [`AssetsIcon`, `ThemeIcon`, `ComponentIcon`], dropped: [`Image`, `ImageIcon`, `Palette`, `LayoutTemplate`], dataDriven: true },
  { file: `components/editor/MarkdownToolbar.vue`, uses: [`ComponentIcon`, `RewriteIcon`], dropped: [`Sparkles`] },
  { file: `components/shell/MobileDock.vue`, uses: [`RewriteIcon`], dropped: [`Sparkles`] },
  { file: `components/editor/EditorContextMenu.vue`, uses: [`RewriteIcon`], dropped: [`Sparkles`] },
  { file: `views/CodemirrorEditor.vue`, uses: [`RewriteIcon`], dropped: [`Sparkles`] },
  { file: `views/PublishView.vue`, uses: [`WechatCopyIcon`], dropped: [`Copy`] },
]

describe(`接线：换成自绘图标`, () => {
  for (const { file, uses, dropped, dataDriven } of WIRED) {
    it(file, () => {
      const source = read(`apps/web/src/${file}`)
      const names = lucideNames(source)
      for (const name of dropped)
        expect(names, `${name} 不该再从 lucide 导入`).not.toContain(name)
      for (const name of uses) {
        expect(source, `${name} 要从 ui/icon 导入`).toMatch(new RegExp(`import[^;]*\\b${name}\\b[^;]*from '@/components/ui/icon'`))
        if (!dataDriven)
          expect(source, `${name} 要通过 MobiIcon 使用`).toMatch(new RegExp(`<MobiIcon :icon="${name}"`))
      }
    })
  }

  it(`draftsNav 只换了图标，行的文字与顺序不变`, () => {
    const source = read(`apps/web/src/components/drafts/DraftsNav.vue`)
    expect(source).toContain(`sectionItem(\`images\`, \`我的图片\`, AssetsIcon)`)
    expect(source).toContain(`sectionItem(\`components\`, \`组件库\`, ComponentIcon)`)
    expect(source).toContain(`sectionItem(\`themes\`, \`主题\`, ThemeIcon)`)
    expect(source).toContain(`sectionItem(\`all\`, \`全部稿子\`, DraftIcon, props.counts.all)`)
  })

  it(`assetsDrawer 的三行各用对应图标`, () => {
    const source = read(`apps/web/src/components/drawers/AssetsDrawer.vue`)
    expect(source).toMatch(/id: `myimages`[^\n]*icon: AssetsIcon/)
    expect(source).toMatch(/id: `block`[^\n]*icon: ComponentIcon/)
    expect(source).toMatch(/id: `theme`[^\n]*icon: ThemeIcon/)
  })

  it(`markdownToolbar：组件库用 ComponentIcon，模板仍是 LayoutTemplate`, () => {
    const source = read(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    expect(source).toMatch(/<MobiIcon :icon="ComponentIcon"[^>]*\/> 组件库/)
    expect(source).toMatch(/<MobiIcon :icon="LayoutTemplate"[^>]*\/> 模板/)
  })

  it(`editorContextMenu：AI 子菜单换了，文本格式 / 格式化的 Wand2 和普通复制的 Copy 不变`, () => {
    const source = read(`apps/web/src/components/editor/EditorContextMenu.vue`)
    expect(source).toMatch(/<MobiIcon :icon="RewriteIcon"[^>]*\/>\s*AI\s*<\/ContextMenuSubTrigger>/)
    expect(source).toMatch(/<MobiIcon :icon="Wand2"[^>]*\/>\s*文本格式/)
    expect(source).toMatch(/<MobiIcon :icon="Wand2"[^>]*\/>\s*格式化/)
    expect(source).toMatch(/<MobiIcon :icon="Copy"[^>]*\/>\s*复制\s*<ContextMenuShortcut>/)
  })

  it(`codemirrorEditor：AI 排版按钮用 RewriteIcon`, () => {
    expect(read(`apps/web/src/views/CodemirrorEditor.vue`)).toMatch(/<MobiIcon :icon="RewriteIcon"[^>]*\/>\s*AI 排版/)
  })
})

describe(`接线：保持原图标`, () => {
  it(`themeLibraryPage 的「推荐」小星星仍是 Sparkles`, () => {
    const source = read(`apps/web/src/components/library/ThemeLibraryPage.vue`)
    expect(lucideNames(source)).toContain(`Sparkles`)
    expect(source).toContain(`<MobiIcon :icon="Sparkles"`)
  })

  it(`imageLayoutWorkspace 的「写入正文」不是 AI，仍是 Sparkles`, () => {
    expect(read(`apps/web/src/components/editor/ImageLayoutWorkspace.vue`)).toContain(`<MobiIcon :icon="Sparkles"`)
  })

  it(`assetGrid 复制图片地址、AccountDrawer 复制 IP 仍是 Copy`, () => {
    expect(read(`apps/web/src/components/assets/AssetGrid.vue`)).toContain(`<MobiIcon :icon="Copy"`)
    expect(read(`apps/web/src/components/publish/AccountDrawer.vue`)).toContain(`<MobiIcon :icon="Copy"`)
  })

  it(`文件类图标不动：FileDropdown 的 FileText / ClipboardCopy、TemplateDialog 的 FileText、文章列表的 FileText`, () => {
    const dropdown = read(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)
    expect(dropdown).toContain(`<MobiIcon :icon="ClipboardCopy"`)
    expect(dropdown).toContain(`<MobiIcon :icon="FileText"`)
    expect(read(`apps/web/src/components/editor/TemplateDialog.vue`)).toContain(`<MobiIcon :icon="FileText"`)
    expect(read(`apps/web/src/components/editor/post-slider/index.vue`)).toContain(`<MobiIcon :icon="FileText"`)
  })

  it(`editDropdown 的「换样子」打开块库，不是素材入口，仍是 Images`, () => {
    expect(read(`apps/web/src/components/editor/editor-header/EditDropdown.vue`)).toContain(`<MobiIcon :icon="Images"`)
  })
})

describe(`备用图标`, () => {
  it(`sealIcon 没有被任何 .vue 引用`, async () => {
    const { readdirSync, statSync } = await import(`node:fs`)
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
      const p = resolve(dir, n)
      return statSync(p).isDirectory() ? walk(p) : [p]
    })
    const users = walk(resolve(root, `apps/web/src`))
      .filter(p => p.endsWith(`.vue`) && /\bSealIcon\b/.test(readFileSync(p, `utf8`)))
    expect(users).toEqual([])
  })
})
