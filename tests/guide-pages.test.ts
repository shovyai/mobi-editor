import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { themeOptions } from '@mobi/shared/configs/theme'
import { describe, expect, it } from 'vitest'
import { buildGuide } from '../scripts/build-guide.mjs'

const sourceDir = resolve(`apps/web/content/guide`)
const slugs = readdirSync(sourceDir).filter(file => file.endsWith(`.md`)).map(file => file === `index.md` ? `` : file.slice(0, -3))
const keywordPages = [
  [`wechat-markdown-editor`, `公众号排版编辑器`],
  [`markdown-to-wechat`, `Markdown 转微信公众号`],
  [`wechat-code-highlight`, `代码块高亮`],
  [`xiumi-135-alternative`, `秀米 135 编辑器替代`],
  [`wechat-formatting-tutorial`, `微信公众号排版教程`],
  [`obsidian-to-wechat`, `Obsidian`],
  [`wechat-image-upload`, `Markdown 图片`],
]

function withBuild(check: (dir: string) => void, base = `/`, icp = ``, siteUrl = `https://example.com/`) {
  const dir = mkdtempSync(resolve(tmpdir(), `mobi-guide-`))
  try {
    writeFileSync(resolve(dir, `index.html`), `editor-sentinel`)
    buildGuide({ sourceDir, outDir: dir, base, icp, siteUrl })
    check(dir)
  }
  finally { rmSync(dir, { recursive: true, force: true }) }
}

function page(dir: string, slug: string) {
  return new DOMParser().parseFromString(readFileSync(resolve(dir, `guide`, slug, `index.html`), `utf8`), `text/html`)
}

describe(`静态教程构建`, () => {
  it.each(slugs)(`%s 有独立元信息、唯一 h1、站内 CTA，正文无需脚本`, (slug) => {
    withBuild((dir) => {
      const doc = page(dir, slug)
      const url = `https://example.com/guide/${slug ? `${slug}/` : ``}`
      expect(doc.title).toContain(`墨笔`)
      const description = doc.querySelector(`meta[name="description"]`)?.getAttribute(`content`) ?? ``
      expect([...description].length).toBeGreaterThanOrEqual(80)
      expect([...description].length).toBeLessThanOrEqual(120)
      expect(doc.querySelectorAll(`link[rel="canonical"]`)).toHaveLength(1)
      expect(doc.querySelector(`link[rel="canonical"]`)?.getAttribute(`href`)).toBe(url)
      expect(doc.querySelectorAll(`h1`)).toHaveLength(1)
      expect(doc.querySelector(`meta[property="og:url"]`)?.getAttribute(`content`)).toBe(url)
      expect(doc.querySelector(`meta[property="og:title"]`)?.getAttribute(`content`)).toBe(doc.title)
      expect(doc.querySelector(`meta[property="og:description"]`)?.getAttribute(`content`)).toBe(description)
      expect(doc.querySelector(`meta[property="og:image:width"]`)?.getAttribute(`content`)).toBe(`1200`)
      expect(doc.querySelector(`meta[property="og:image:height"]`)?.getAttribute(`content`)).toBe(`630`)
      for (const key of [`type`, `image`, `site_name`, `locale`])
        expect(doc.querySelector(`meta[property="og:${key}"]`)?.getAttribute(`content`)).toBeTruthy()
      expect(doc.querySelector(`meta[property="og:type"]`)?.getAttribute(`content`)).toBe(slug ? `article` : `website`)
      expect(doc.querySelector(`a[data-editor-cta]`)?.getAttribute(`href`)).toBe(`/`)
      const ldScripts = [...doc.querySelectorAll(`script[type="application/ld+json"]`)]
      expect(ldScripts).toHaveLength(1)
      expect(doc.querySelectorAll(`script:not([type="application/ld+json"]), link[rel="modulepreload"]`)).toHaveLength(0)
      const graph = JSON.parse(ldScripts[0].textContent ?? ``)
      expect(graph[`@context`]).toBe(`https://schema.org`)
      const types = new Map(graph[`@graph`].map((node: { '@type': string }) => [node[`@type`], node]))
      expect(types.has(`BreadcrumbList`)).toBe(true)
      if (slug) {
        expect(types.get(`Article`)).toMatchObject({ headline: expect.any(String), url, inLanguage: `zh-CN` })
        const hasFaqHeading = [...doc.querySelectorAll(`main h2`)].some(node => node.textContent?.trim() === `常见问题`)
        if (hasFaqHeading) {
          const faq = types.get(`FAQPage`) as { mainEntity?: Array<{ '@type': string, 'name': string, 'acceptedAnswer': { text: string } }> } | undefined
          expect(faq?.mainEntity?.length, slug).toBeGreaterThanOrEqual(1)
          for (const entity of faq!.mainEntity!) {
            expect(entity[`@type`]).toBe(`Question`)
            expect(entity.name.length).toBeGreaterThan(0)
            expect(entity.acceptedAnswer.text.length).toBeGreaterThan(0)
            expect(entity.acceptedAnswer.text).not.toMatch(/[[\]*`#]/)
          }
        }
        else {
          expect(types.has(`FAQPage`), slug).toBe(false)
        }
      }
      else {
        expect(types.get(`CollectionPage`)).toMatchObject({ url, inLanguage: `zh-CN` })
      }
      expect(doc.documentElement.outerHTML).not.toContain(`/mobi/`)
      expect(doc.querySelector(`main`)?.textContent?.length).toBeGreaterThan(180)
      if (slug) {
        expect(doc.querySelector(`pre code`)).not.toBeNull()
        for (const label of [`操作步骤`, `预期效果`, `已知限制`])
          expect(doc.querySelector(`main`)?.textContent).toContain(label)
      }
      expect(readFileSync(resolve(dir, `index.html`), `utf8`)).toBe(`editor-sentinel`)
    })
  })

  it(`title 和 description 每页不同，目录链接覆盖所有教程，主题数量取真实配置`, () => {
    withBuild((dir) => {
      const docs = [``, ...slugs.filter(Boolean)].map(slug => page(dir, slug))
      expect(new Set(docs.map(doc => doc.title)).size).toBe(slugs.length)
      expect(new Set(docs.map(doc => doc.querySelector(`meta[name="description"]`)?.getAttribute(`content`))).size).toBe(slugs.length)
      for (const slug of slugs.filter(Boolean))
        expect(docs[0].querySelector(`a[href="/guide/${slug}/"]`)).not.toBeNull()
      expect(page(dir, `themes`).body.textContent).toContain(`${themeOptions.length} 套主题`)
    })
  })

  it(`关键词页包含足量中文正文、操作与问答，并能从首页、目录及 sitemap 找到`, () => {
    withBuild((dir) => {
      const home = new DOMParser().parseFromString(readFileSync(resolve(`apps/web/index.html`), `utf8`), `text/html`)
      const sitemap = new DOMParser().parseFromString(readFileSync(resolve(dir, `sitemap.xml`), `utf8`), `application/xml`)
      const urls = [...sitemap.querySelectorAll(`loc`)].map(node => node.textContent)
      for (const [slug, keyword] of keywordPages) {
        const doc = page(dir, slug)
        const url = `https://example.com/guide/${slug}/`
        expect(doc.title, slug).toContain(keyword)
        expect(doc.querySelector(`h1`)?.textContent, slug).toContain(keyword)
        expect(doc.querySelector(`meta[name="description"]`)?.getAttribute(`content`), slug).toContain(keyword)
        const main = doc.querySelector(`article`)!.cloneNode(true) as HTMLElement
        main.querySelectorAll(`h1, pre`).forEach(node => node.remove())
        expect(main.textContent?.match(/\p{Script=Han}/gu)?.length ?? 0, slug).toBeGreaterThanOrEqual(800)
        for (const heading of [`操作步骤`, `示例 Markdown`, `常见问题`])
          expect(main.textContent, slug).toContain(heading)
        expect(doc.querySelectorAll(`main ol li`).length, slug).toBeGreaterThanOrEqual(4)
        const links = [...doc.querySelectorAll(`main a[href]`)].map(node => node.getAttribute(`href`)!)
        const guideLinks = links.filter(href => href.includes(`/guide/`))
        expect(guideLinks.length, slug).toBeGreaterThanOrEqual(2)
        for (const href of guideLinks) {
          expect(href, slug).toMatch(/^\/guide\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/)
          expect(slugs, `${slug} -> ${href}`).toContain(href.split(`/`)[2])
        }
        expect(home.querySelector(`#seo-crawl a[href="./guide/${slug}/"]`), slug).not.toBeNull()
        expect(page(dir, ``).querySelector(`a[href="/guide/${slug}/"]`), slug).not.toBeNull()
        expect(urls, slug).toContain(url)
      }
      expect(urls).toHaveLength(slugs.length + 1)
    })
  })

  it.each([`/`, `/mobi/`])(`base %s 下站内链接都是带 base 的绝对路径，不带结尾斜杠访问也不会解析错`, (base) => {
    withBuild((dir) => {
      expect(page(dir, `table`).querySelector(`a[data-guide-home]`)?.getAttribute(`href`)).toBe(`${base}guide/`)
      expect(page(dir, ``).querySelector(`a[href="${base}guide/table/"]`)).not.toBeNull()
      for (const slug of slugs) {
        const doc = page(dir, slug)
        const hrefs = [...doc.querySelectorAll(`a[href]`)].map(a => a.getAttribute(`href`)!)
        expect(hrefs.filter(href => !/^(?:https?:|#)/.test(href) && !href.startsWith(base)), slug).toEqual([])
        // 站内教程链接必须指向真实生成的页面
        for (const href of hrefs.filter(href => href.startsWith(`${base}guide/`))) {
          const target = href.slice(`${base}guide/`.length).replace(/\/$/, ``)
          expect(slugs, `${slug} -> ${href}`).toContain(target)
        }
      }
      // canonical 和 CTA 始终是生产绝对地址
      expect(page(dir, `table`).querySelector(`link[rel="canonical"]`)?.getAttribute(`href`)).toBe(`https://example.com/guide/table/`)
    }, base)
  })

  it(`静态包的教程链接可从任意部署子目录解析，并省略站点地址`, () => {
    withBuild((dir) => {
      const doc = page(dir, `table`)
      const here = `https://example.com/nested/mobi/guide/table/`
      const editor = doc.querySelector(`a[data-editor-cta]`)!.getAttribute(`href`)!
      const home = doc.querySelector(`a[data-guide-home]`)!.getAttribute(`href`)!
      expect(new URL(editor, here).pathname).toBe(`/nested/mobi/`)
      expect(new URL(home, here).pathname).toBe(`/nested/mobi/guide/`)
      expect(doc.querySelector(`link[rel="canonical"]`)).toBeNull()
      expect(doc.querySelector(`meta[property="og:image"]`)).toBeNull()
      expect(readFileSync(resolve(dir, `sitemap.xml`), `utf8`)).not.toContain(`<loc>`)
      expect(readFileSync(resolve(dir, `robots.txt`), `utf8`)).not.toContain(`Sitemap:`)
    }, `./`, ``, ``)
  })

  it(`给出备案号时每页页脚显示并链接到工信部备案系统，未给出时不显示`, () => {
    withBuild((dir) => {
      for (const slug of slugs) {
        const link = page(dir, slug).querySelector(`footer a[href="https://beian.miit.gov.cn/"]`)
        expect(link?.textContent, slug).toBe(`测试ICP备123456号`)
      }
    }, `/`, `测试ICP备123456号`)
    withBuild((dir) => {
      expect(page(dir, `table`).querySelector(`a[href="https://beian.miit.gov.cn/"]`)).toBeNull()
    })
  })

  it(`新增源文件自动生成页面与 sitemap，未提交文件的 lastmod 回退到 mtime`, () => {
    const source = mkdtempSync(resolve(tmpdir(), `mobi-guide-source-`))
    const out = mkdtempSync(resolve(tmpdir(), `mobi-guide-out-`))
    try {
      buildGuide({ sourceDir: source, outDir: out, siteUrl: `https://example.com/` })
      const before = new DOMParser().parseFromString(readFileSync(resolve(out, `sitemap.xml`), `utf8`), `application/xml`).querySelectorAll(`url`).length
      const file = resolve(source, `extra.md`)
      writeFileSync(file, `---\ntitle: 新教程\ndescription: 这是一篇用于检查新增教程自动进入网站地图的文章。\n---\n\n正文。`)
      utimesSync(file, new Date(`2025-01-02T12:00:00Z`), new Date(`2025-01-02T12:00:00Z`))
      buildGuide({ sourceDir: source, outDir: out, siteUrl: `https://example.com/` })
      const xml = new DOMParser().parseFromString(readFileSync(resolve(out, `sitemap.xml`), `utf8`), `application/xml`)
      const urls = [...xml.querySelectorAll(`url`)]
      expect(urls).toHaveLength(before + 1)
      expect(urls.map(node => node.querySelector(`loc`)?.textContent)).toEqual([`https://example.com/`, `https://example.com/guide/`, `https://example.com/guide/extra/`])
      expect(urls[2].querySelector(`lastmod`)?.textContent).toBe(statSync(file).mtime.toISOString().slice(0, 10))
      expect(page(out, `extra`).title).toContain(`新教程`)
      rmSync(file)
      buildGuide({ sourceDir: source, outDir: out, siteUrl: `https://example.com/` })
      expect(readFileSync(resolve(out, `sitemap.xml`), `utf8`)).not.toContain(`/extra/`)
    }
    finally {
      rmSync(source, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })

  it(`页脚教程入口独立于法律开关，并使用 Vite base`, () => {
    const footer = readFileSync(resolve(`apps/web/src/components/editor/LegalFooter.vue`), `utf8`)
    expect(footer).toContain(`\`\${import.meta.env.BASE_URL}guide/\``)
    expect(footer).toContain(`:href="guideUrl"`)
    expect(footer).not.toMatch(/<nav\s+v-if="legalEnabled"/)
    // 备案号按规定显示在页面底部，不随法律页开关隐藏
    expect(footer).toMatch(/<a v-if="legal\.icp" href="https:\/\/beian\.miit\.gov\.cn\/"/)
    expect(footer).not.toContain(`legalEnabled && legal.icp`)
    for (const base of [`/`, `/mobi/`])
      expect(new URL(`${base}guide/`, `https://example.com`).pathname).toBe(`${base}guide/`)
  })

  it(`构建流程在 Vite 后生成教程`, () => {
    const pkg = JSON.parse(readFileSync(resolve(`apps/web/package.json`), `utf8`))
    expect(pkg.scripts[`build:only`]).toContain(`vite build && node ../../scripts/build-guide.mjs`)
  })

  it(`教程正文不出现读者看不懂的内部用语`, () => {
    for (const slug of slugs.map(item => item || `index`)) {
      const text = readFileSync(resolve(sourceDir, `${slug}.md`), `utf8`)
      expect(text, slug).not.toMatch(/仓库|回归|任务卡|夹具|README/)
    }
  })

  it(`每页标题含公众号相关词，长度适合搜索结果展示`, () => {
    withBuild((dir) => {
      for (const slug of slugs) {
        const title = page(dir, slug).title
        expect(/公众号|微信公众号|Markdown 转微信/.test(title), slug).toBe(true)
        expect([...title].length, slug).toBeLessThanOrEqual(36)
      }
    })
  })

  it(`title 里品牌词不重复`, () => {
    withBuild((dir) => {
      for (const slug of slugs)
        expect(page(dir, slug).title.match(/墨笔/g)?.length, slug).toBe(1)
    })
  })
})
