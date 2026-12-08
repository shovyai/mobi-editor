import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(path), `utf8`)

/** WCAG 2.x 相对亮度 */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 对比度 */
function contrast(foreground: string, background: string) {
  const [high, low] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
}

/** 取一条 CSS 规则的大括号内容，选择器按字面匹配 */
function rule(css: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, `\\$&`)
  const match = new RegExp(`(?:^|[}\\s,])${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  return match?.[1] ?? ``
}

const SONGTI = `Songti SC`

describe(`标志与图标`, () => {
  it(`logo.svg 用校准后的朱砂底和笔画色，形状不变`, () => {
    const svg = read(`apps/web/public/logo.svg`)
    expect(svg).toMatch(/<rect width="64" height="64" rx="15" fill="#BD3F28"/)
    expect(svg).toMatch(/<path d="M46 11C46 30\.5 37 44 17\.5 52\.5L13\.5 44\.5C28 37 34\.5 26\.5 34\.5 11Z" fill="#FAF8F5"/)
  })

  it(`除 legacy 外，仓库的界面与脚本里没有旧朱砂 #B93A26 和旧笔画色 #FBF7F0`, () => {
    // 范围：产品代码与静态页（apps、scripts）。docs 里的旧页面快照和 tests 里的用户配色样例不算
    const hits: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (![`node_modules`, `dist`, `legacy`].includes(entry.name))
            walk(path)
        }
        else if (/\.(?:html|svg|css|vue|ts|mjs|js|json|md)$/.test(entry.name) && /B93A26|FBF7F0/i.test(readFileSync(path, `utf8`))) {
          hits.push(path)
        }
      }
    }
    walk(resolve(`apps`))
    walk(resolve(`scripts`))
    const output = hits.join(`\n`)
    expect(output).toBe(``)
  })

  it(`favicon.ico 是合法的 ICO，含 16、32、48 三个尺寸`, () => {
    const ico = readFileSync(resolve(`apps/web/public/favicon.ico`))
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0])
    const count = ico.readUInt16LE(4)
    expect(count).toBe(3)
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b)
    expect(sizes).toEqual([16, 32, 48])
  })

  it(`apple-touch-icon.png 是 180×180 的 PNG`, () => {
    const png = readFileSync(resolve(`apps/web/public/apple-touch-icon.png`))
    expect(png.subarray(1, 4).toString()).toBe(`PNG`)
    expect(png.readUInt32BE(16)).toBe(180)
    expect(png.readUInt32BE(20)).toBe(180)
  })

  it(`首页和教程页都声明了 favicon 与 apple-touch-icon`, () => {
    const index = read(`apps/web/index.html`)
    expect(index).toMatch(/<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/)
    const guide = read(`scripts/templates/guide.html`)
    expect(guide).toMatch(/<link rel="icon" type="image\/x-icon" href="\{\{editor\}\}favicon\.ico"/)
    expect(guide).toMatch(/<link rel="icon" type="image\/svg\+xml" href="\{\{editor\}\}logo\.svg"/)
    expect(guide).toMatch(/<link rel="apple-touch-icon" href="\{\{editor\}\}apple-touch-icon\.png"/)
  })
})

describe(`启动画面`, () => {
  const html = read(`apps/web/index.html`)
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ``

  it(`标志不再隐藏，里面有内联 SVG 并对读屏隐藏`, () => {
    expect(rule(style, `.app-splash__mark`)).not.toMatch(/display:\s*none/)
    const mark = /<div class="app-splash__mark"[^>]*>([\s\S]*?)<\/div>/.exec(html)
    expect(mark).not.toBeNull()
    expect(mark![0]).toContain(`aria-hidden="true"`)
    expect(mark![1]).toContain(`<svg`)
    expect(mark![1]).toContain(`#BD3F28`)
    expect(style).toMatch(/--splash-mark-shadow:\s*0 6px 16px rgba\(189, 63, 40, 0?\.28\), 0 2px 4px rgba\(189, 63, 40, 0?\.2\)/)
    expect(style).toMatch(/--splash-mark-shadow:\s*0 6px 16px rgba\(0, 0, 0, 0?\.5\)/)
  })

  it(`底色是画布色，深色有独立一套，色值写字面值并注明对应令牌`, () => {
    expect(style).toMatch(/--mobi-desk/)
    expect(rule(style, `.app-splash`)).toMatch(/#F1ECE6/i)
    expect(rule(style, `.app-splash.dark`)).toMatch(/#121110/)
    expect(rule(style, `.app-splash`)).not.toMatch(/var\(--mobi-/)
  })

  it(`骨架是一张浮起的稿纸，名字用宋体栈`, () => {
    const skeleton = rule(style, `.app-splash__skeleton`)
    expect(skeleton).toMatch(/width:\s*min\(260px,\s*70vw\)/)
    expect(skeleton).toMatch(/border-radius:\s*24px/)
    expect(skeleton).toMatch(/background:\s*var\(--splash-card\)/)
    expect(rule(style, `.app-splash`)).toMatch(/--splash-card:\s*#FFFEFC/i)
    expect(rule(style, `.app-splash.dark`)).toMatch(/--splash-card:\s*#1E1C1A/i)
    expect(rule(style, `.app-splash__name`)).toContain(SONGTI)
  })

  it(`元素 id 与状态 class 都还在，切换脚本没动`, () => {
    for (const id of [`app-splash`, `app-splash-timeout`, `app-splash-reload`])
      expect(html).toContain(`id="${id}"`)
    expect(style).toMatch(/\.app-splash\.is-leaving\s*\{/)
    expect(style).toMatch(/\.app-splash\.is-failed\s+\.app-splash__status\s*\{/)
    expect(style).toMatch(/\.app-splash\.dark\s*\{/)
    expect(html).toContain(`document.getElementById('app-splash').classList.add('dark')`)
  })

  it(`失败态文字用校准后的朱砂（深色提亮），按钮是胶囊`, () => {
    expect(rule(style, `.app-splash__timeout`)).toMatch(/color:\s*#BD3F28/i)
    expect(style).toMatch(/\.app-splash\.dark\s+\.app-splash__timeout\s*\{[^}]*#E36D56/i)
    const buttons = rule(style, `.app-splash__timeout a`)
    expect(buttons).toMatch(/border-radius:\s*999px/)
  })

  it(`保留 prefers-reduced-motion 规则；位置和淡出不变`, () => {
    expect(style).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
    const splash = rule(style, `.app-splash`)
    expect(splash).toMatch(/position:\s*fixed/)
    expect(splash).toMatch(/inset:\s*0/)
    expect(splash).toMatch(/z-index:\s*99999/)
    expect(splash).toMatch(/transition:\s*opacity/)
  })
})

describe(`教程页`, () => {
  const css = read(`scripts/templates/guide.css`)
  const template = read(`scripts/templates/guide.html`)

  it(`有深色媒体查询，旧冷灰绿配色已清除`, () => {
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)/)
    expect(css).toMatch(/color-scheme:\s*light dark/)
    expect(css).not.toMatch(/#285b50/i)
    expect(css).not.toMatch(/#faf9f6/i)
  })

  it(`标题用宋体栈且不加载自托管字体`, () => {
    expect(css).toMatch(/--serif:\s*"Songti SC"/)
    expect(rule(css, `h1`)).toContain(`var(--serif)`)
    expect(rule(css, `h2`)).toContain(`var(--serif)`)
    expect(css).not.toMatch(/@font-face|@import|url\(/)
  })

  it(`主体是浮起的面板，按钮是胶囊`, () => {
    expect(rule(css, `main`)).toMatch(/border-radius:\s*24px/)
    expect(rule(css, `.cta a`)).toMatch(/border-radius:\s*999px/)
    expect(rule(css, `.cta a`)).toMatch(/height:\s*40px/)
    expect(rule(css, `header`)).not.toMatch(/border-bottom/)
  })

  it(`保留跳转链接，且键盘焦点可见`, () => {
    expect(css).toContain(`.skip-link:focus`)
    expect(rule(css, `a:focus-visible`)).toMatch(/outline:\s*2px solid/)
  })

  it(`页头品牌里有内联标志，原有钩子属性都在`, () => {
    const brand = /<a class="brand"[^>]*>([\s\S]*?)<\/a>/.exec(template)
    expect(brand).not.toBeNull()
    expect(brand![1]).toContain(`<svg`)
    expect(brand![1]).toContain(`aria-hidden="true"`)
    expect(brand![1]).toContain(`#BD3F28`)
    expect(brand![1]).toContain(`墨笔`)
    expect(template).toContain(`data-guide-home`)
    expect(template).toContain(`data-editor-cta`)
    expect(template).toContain(`<a class="skip-link" href="#content">`)
  })
})

describe(`404 页`, () => {
  const html = read(`apps/web/public/404.html`)

  it(`深色跟随系统，内联标志，旧配色已清除`, () => {
    expect(html).toMatch(/@media \(prefers-color-scheme: dark\)/)
    expect(html).toMatch(/<svg[\s\S]*?aria-hidden="true"[\s\S]*?<\/svg>/)
    expect(html).not.toMatch(/#285b50/i)
  })

  it(`noindex 与文案、导航链接不变`, () => {
    expect(html).toContain(`<meta name="robots" content="noindex, follow" />`)
    expect(html).toContain(`<title>页面不存在｜墨笔</title>`)
    expect(html).toContain(`回到墨笔首页`)
    expect(html).toContain(`Markdown 公众号排版教程`)
    expect(html).not.toContain(`beian.miit.gov.cn`)
  })

  it(`标题宋体，首页按钮是胶囊`, () => {
    expect(html).toMatch(/--serif:\s*'Songti SC'/)
    expect(rule(html, `h1`)).toContain(`var(--serif)`)
    expect(html).toMatch(/border-radius:\s*999px/)
  })
})

describe(`品牌面对比度`, () => {
  const light = { desk: `#F1ECE6`, card: `#FFFEFC`, field: `#F4F0EB`, text: `#24211E`, text2: `#5A534D`, text3: `#706861`, link: `#BD3F28`, fill: `#BD3F28`, on: `#FAF8F5`, sand: `#ECE3D6`, sandInk: `#5E5448` }
  const dark = { desk: `#121110`, card: `#1E1C1A`, field: `#2A2724`, text: `#ECE9E4`, text2: `#B4ACA0`, text3: `#988F85`, link: `#E36D56`, fill: `#B8462F`, on: `#FAF8F5`, sand: `#2E2923`, sandInk: `#CFC4B4` }

  it.each([[`浅色`, light], [`深色`, dark]])(`%s：正文、次要文字、链接、按钮都不低于 4.5:1`, (_name, t) => {
    const pairs: Array<[string, string, string]> = [
      [`正文/画布`, t.text, t.desk],
      [`正文/面板`, t.text, t.card],
      [`正文/代码底`, t.text, t.field],
      [`次要/面板`, t.text2, t.card],
      [`次要/画布`, t.text2, t.desk],
      [`次要/代码底`, t.text2, t.field],
      [`更淡/画布`, t.text3, t.desk],
      [`链接/面板`, t.link, t.card],
      [`链接/画布`, t.link, t.desk],
      [`链接/代码底`, t.link, t.field],
      [`按钮字/按钮底`, t.on, t.fill],
      [`色块字/色块`, t.sandInk, t.sand],
    ]
    for (const [label, fg, bg] of pairs)
      expect(contrast(fg, bg), `${label} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
  })

  it(`教程页和 404 页的色值与上面的令牌一致`, () => {
    const css = read(`scripts/templates/guide.css`)
    const notFound = read(`apps/web/public/404.html`)
    for (const value of [light.desk, light.card, light.field, light.text, light.link, light.sand, dark.desk, dark.card, dark.link, dark.fill, dark.sand])
      expect(css.toLowerCase()).toContain(value.toLowerCase())
    for (const value of [light.desk, light.card, light.link, dark.desk, dark.card, dark.link, dark.fill])
      expect(notFound.toLowerCase()).toContain(value.toLowerCase())
  })
})
