import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { themeOptions } from '@mobi/shared/configs/theme'
import { describe, expect, it } from 'vitest'
import { themeCount } from '../scripts/lib/theme-count.mjs'

function read(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

function parse(path: string) {
  return new DOMParser().parseFromString(read(path).replaceAll(`{{themeCount}}`, String(themeCount())), `text/html`)
}

function meta(doc: Document, selector: string) {
  return doc.head.querySelector(selector)?.getAttribute(`content`) ?? null
}

describe(`首页 SEO 元信息`, () => {
  const doc = parse(`apps/web/index.html`)

  it(`默认不发布站点地址，应用入口前加载本地配置`, () => {
    expect(meta(doc, `meta[property="og:image"]`)).toBeNull()
    expect(meta(doc, `meta[property="og:url"]`)).toBeNull()
    expect(meta(doc, `meta[name="twitter:image"]`)).toBeNull()
    expect(doc.querySelector(`script[src="/config.js"] + script[type="module"]`)).not.toBeNull()
  })

  it(`og:image 指向的文件真实存在于 public 根目录`, () => {
    expect(statSync(resolve(process.cwd(), `apps/web/public/social-preview.png`)).size).toBeGreaterThan(0)
  })

  it(`补齐 og 与 twitter 基础字段`, () => {
    expect(meta(doc, `meta[property="og:type"]`)).toBe(`website`)
    expect(meta(doc, `meta[property="og:site_name"]`)).toBe(`墨笔`)
    expect(meta(doc, `meta[property="og:locale"]`)).toBe(`zh_CN`)
    expect(meta(doc, `meta[property="og:image:width"]`)).toBe(`1200`)
    expect(meta(doc, `meta[property="og:image:height"]`)).toBe(`630`)
    expect(meta(doc, `meta[name="twitter:card"]`)).toBe(`summary_large_image`)
    expect(meta(doc, `meta[name="twitter:title"]`)).toBe(doc.title)
    expect(meta(doc, `meta[name="twitter:description"]`)).toBe(meta(doc, `meta[name="description"]`))
    expect(meta(doc, `meta[property="og:title"]`)).toBe(doc.title)
    expect(meta(doc, `meta[property="og:description"]`)).toBe(meta(doc, `meta[name="description"]`))
  })

  it(`未设置部署地址时省略 canonical`, () => {
    expect(doc.head.querySelector(`link[rel="canonical"]`)).toBeNull()
  })

  it(`title 与 description 覆盖目标搜索词并保留品牌词`, () => {
    expect(doc.title).toContain(`墨笔`)
    expect(doc.title.startsWith(`公众号排版`)).toBe(true)
    expect(doc.title).toContain(`Markdown`)
    expect(doc.title).toContain(`免费`)
    const description = meta(doc, `meta[name="description"]`) ?? ``
    for (const word of [`Markdown`, `公众号排版编辑器`, `免费`, `一键复制`, `微信公众号排版`, `转微信公众号`])
      expect(description).toContain(word)
    expect([...description].length).toBeGreaterThanOrEqual(80)
    expect([...description].length).toBeLessThanOrEqual(120)
  })

  it(`主题数使用占位符，源码不硬编码数量`, () => {
    const source = read(`apps/web/index.html`)
    expect(source).not.toMatch(/\d+\s*套主题/)
    expect(source.match(/\{\{themeCount\}\} 套主题/g)?.length).toBeGreaterThanOrEqual(4)
  })

  it(`description 里的主题数量与代码一致`, () => {
    const count = /(\d+) 套主题/.exec(meta(doc, `meta[name="description"]`) ?? ``)?.[1]
    expect(Number(count)).toBe(themeOptions.length)
  })

  it(`不再保留 keywords meta`, () => {
    expect(doc.head.querySelector(`meta[name="keywords"]`)).toBeNull()
  })

  it(`json-ld 可解析且只含可核实字段`, () => {
    const scripts = doc.head.querySelectorAll(`script[type="application/ld+json"]`)
    expect(scripts).toHaveLength(1)
    const data = JSON.parse(scripts[0].textContent ?? ``)
    expect(data[`@context`]).toBe(`https://schema.org`)
    const graph = data[`@graph`] as Array<Record<string, unknown>>
    expect(Array.isArray(graph)).toBe(true)
    const types = new Map(graph.map(node => [node[`@type`] as string, node]))
    const app = types.get(`WebApplication`) as Record<string, unknown>
    expect(app.name).toBe(`墨笔`)
    expect(app.alternateName).toEqual(expect.arrayContaining([`墨笔编辑器`, `公众号排版编辑器墨笔`]))
    expect(app.url).toBeUndefined()
    expect(app.operatingSystem).toBe(`Web`)
    expect(app.inLanguage).toBe(`zh-CN`)
    expect(app.applicationCategory).toBeTruthy()
    expect(app.featureList).toEqual(expect.arrayContaining([`公众号 Markdown 排版`, `一键复制到微信公众号后台`]))
    expect(app.offers).toMatchObject({ '@type': `Offer`, 'price': `0`, 'priceCurrency': `CNY` })
    expect(app.aggregateRating).toBeUndefined()
    expect(app.review).toBeUndefined()
    const faq = types.get(`FAQPage`) as { mainEntity: Array<{ name: string, acceptedAnswer: { text: string } }> }
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(2)
    const crawl = doc.getElementById(`seo-crawl`)!
    for (const entity of faq.mainEntity) {
      expect(crawl.textContent).toContain(entity.name)
      expect(crawl.textContent).toContain(entity.acceptedAnswer.text)
    }
  })

  it(`noscript 带 h1 和真实功能介绍`, () => {
    const noscript = doc.body.querySelector(`noscript`)
    expect(noscript).not.toBeNull()
    // DOMParser 不执行脚本，noscript 里的内容会被解析成真实节点
    const h1 = noscript!.querySelectorAll(`h1`)
    expect(h1).toHaveLength(1)
    expect(h1[0].textContent).toContain(`墨笔`)
    const text = noscript!.textContent ?? ``
    for (const word of [`Markdown`, `公众号`, `实时预览`, `复制`])
      expect(text).toContain(word)
    expect(text).toContain(`JavaScript`)
  })
})

describe(`首页静态 HTML 可发现教程入口`, () => {
  const doc = parse(`apps/web/index.html`)

  it(`不执行 JS 时，加载遮罩和 noscript 里都有指向 /guide/ 的普通链接`, () => {
    // 加载遮罩在 #app 外面，是普通 HTML；不跑 JS 的爬虫也能看到
    const splash = doc.getElementById(`app-splash`)
    expect(splash?.querySelector(`a[href="./guide/"]`)?.textContent).toContain(`教程`)
    expect(doc.body.querySelector(`noscript a[href="./guide/"]`)).not.toBeNull()
    expect(doc.getElementById(`app`)?.innerHTML).toBe(``)
  })

  it(`#seo-crawl 在 #app 外提供可索引正文、教程链接与 ICP，且编辑器挂载后会移除`, () => {
    const crawl = doc.getElementById(`seo-crawl`)
    expect(crawl).not.toBeNull()
    expect(doc.getElementById(`app`)?.contains(crawl)).toBe(false)
    expect(crawl!.querySelectorAll(`h1`)).toHaveLength(1)
    const text = crawl!.textContent ?? ``
    expect([...text].length).toBeGreaterThanOrEqual(300)
    for (const word of [`公众号 Markdown 排版`, `Markdown 转微信公众号`, `微信公众号排版`, `微信公众号编辑器`, `一键复制`, `代码高亮`, `数学公式`, `主题`, `常见问题`])
      expect(text).toContain(word)
    expect(crawl!.querySelectorAll(`h2`)).toHaveLength(1)
    expect(crawl!.querySelectorAll(`h3`).length).toBeGreaterThanOrEqual(2)
    const guideHrefs = [...crawl!.querySelectorAll(`a[href]`)].map(a => a.getAttribute(`href`))
    expect(guideHrefs).toEqual(expect.arrayContaining([
      `./guide/`,
      `./guide/code-block/`,
      `./guide/math-formula/`,
      `./guide/themes/`,
      `./guide/markdown-to-wechat/`,
      `./guide/wechat-formatting-tutorial/`,
      `./guide/wechat-markdown-editor/`,
    ]))
    expect(crawl!.querySelector(`a[href="./guide/markdown-to-wechat/"]`)?.textContent).toContain(`Markdown 转微信公众号`)
    expect(crawl!.querySelector(`a[href="./guide/wechat-formatting-tutorial/"]`)?.textContent).toContain(`微信公众号排版教程`)
    expect(crawl!.querySelector(`a[href="./guide/wechat-markdown-editor/"]`)?.textContent).toContain(`公众号排版编辑器用法`)
    expect(guideHrefs.filter(href => href?.includes(`./guide/`)).length).toBeGreaterThanOrEqual(3)
    expect(crawl!.querySelector(`footer a[href="https://beian.miit.gov.cn/"]`)).toBeNull()
    expect(read(`apps/web/src/main.ts`)).toMatch(/getElementById\(`seo-crawl`\)\?\.remove\(\)/)
  })
})

describe(`独立 404 页`, () => {
  it(`有 noindex、无 canonical，并链回首页与教程`, () => {
    const doc = parse(`apps/web/public/404.html`)
    expect(meta(doc, `meta[name="robots"]`)).toMatch(/noindex/)
    expect(doc.head.querySelector(`link[rel="canonical"]`)).toBeNull()
    expect(doc.querySelector(`a[href="./"]`)).not.toBeNull()
    expect(doc.querySelector(`a[href="./guide/"]`)).not.toBeNull()
    expect(doc.querySelector(`a[href="https://beian.miit.gov.cn/"]`)).toBeNull()
  })
})

describe(`旧版与停服页不被收录`, () => {
  it(`停服页带 noindex`, () => {
    expect(meta(parse(`apps/web/public/desktop.html`), `meta[name="robots"]`)).toMatch(/noindex/)
  })
})

describe(`sitemap 与 robots`, () => {
  it(`默认 sitemap 为空`, () => {
    const xml = new DOMParser().parseFromString(read(`apps/web/public/sitemap.xml`), `application/xml`)
    const locs = [...xml.querySelectorAll(`url > loc`)].map(node => node.textContent)
    expect(locs).toEqual([])
    expect(read(`apps/web/public/sitemap.xml`)).not.toContain(`app.editor.example.com`)
  })

  it(`robots 不 Disallow /legacy/，否则爬虫读不到页面里的 noindex`, () => {
    const robots = read(`apps/web/public/robots.txt`)
    expect(robots).not.toMatch(/Disallow:\s*\/legacy/)
    expect(robots).not.toContain(`Sitemap:`)
  })
})
