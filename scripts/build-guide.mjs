import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import { themeCount } from './lib/theme-count.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), `..`)
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': `&amp;`, '<': `&lt;`, '>': `&gt;`, '"': `&quot;`, '\'': `&#39;` })[char])

function normalizeSiteUrl(value) {
  if (!value.trim())
    return ``
  const url = new URL(value)
  if (![`http:`, `https:`].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error(`VITE_SITE_URL 必须是 HTTP(S) 部署地址`)
  return `${url.href.replace(/\/+$/, ``)}/`
}

function siteMeta(url, image, twitter = false) {
  if (!url)
    return ``
  return [
    `<link rel="canonical" href="${escape(url)}">`,
    `<meta property="og:url" content="${escape(url)}">`,
    `<meta property="og:image" content="${escape(image)}">`,
    ...(twitter ? [`<meta name="twitter:image" content="${escape(image)}">`] : []),
  ].join(`\n    `)
}

/** 去掉 Markdown 标记，供 FAQPage Answer 使用纯文本。 */
export function stripMarkdownToText(value) {
  return String(value)
    .replace(/```[\s\S]*?```/g, ` `)
    .replace(/`([^`]+)`/g, `$1`)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ` `)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, `$1`)
    .replace(/^#{1,6}\s+/gm, ``)
    .replace(/^\s*[-*+]\s+/gm, ``)
    .replace(/^\s*\d+\.\s+/gm, ``)
    .replace(/[*_~]+/g, ``)
    .replace(/\s+/g, ` `)
    .trim()
}

/**
 * 从正文「## 常见问题」下的每个「### 问题」抽取 FAQPage。
 * 无该节或没有有效问答时返回 null，不报错。
 */
export function extractFaqPage(markdown) {
  const match = /(?:^|\n)##\s*常见问题\s*\n([\s\S]*?)(?=\n##\s|$)/.exec(markdown)
  if (!match)
    return null
  const section = match[1]
  const entities = []
  const headingRe = /(?:^|\n)###\s+([^\n]+)\n([\s\S]*?)(?=\n###\s|$)/g
  for (const item of section.matchAll(headingRe)) {
    const name = stripMarkdownToText(item[1])
    const text = stripMarkdownToText(item[2])
    if (name && text) {
      entities.push({
        '@type': `Question`,
        name,
        'acceptedAnswer': { '@type': `Answer`, text },
      })
    }
  }
  if (!entities.length)
    return null
  return { '@type': `FAQPage`, 'mainEntity': entities }
}

function readPage(sourceDir, filename, lastmod) {
  const path = resolve(sourceDir, filename)
  const source = readFileSync(path, `utf8`)
  const match = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/.exec(source)
  if (!match)
    throw new Error(`${filename} 缺少 title / description 元信息`)
  const fields = Object.fromEntries(match[1].split(/\r?\n/).map((line) => {
    const colon = line.indexOf(`:`)
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  }))
  if (!fields.title || !fields.description || [...fields.description].length > 120)
    throw new Error(`${filename} 标题或描述无效（description 最多 120 字）`)
  const slug = filename === `index.md` ? `` : filename.slice(0, -3)
  if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    throw new Error(`${filename} 必须使用小写英文 slug`)
  return { ...fields, slug, body: match[2], lastmod: lastmod(path) }
}

export function buildGuide({
  sourceDir = resolve(root, `apps/web/content/guide`),
  outDir = resolve(root, `apps/web/dist`),
  repoRoot = root,
  gitCommand = `git`,
  base = process.env.VITE_APP_BASE_PATH || `/`,
  icp = process.env.VITE_ICP_NUMBER || ``,
  siteUrl = process.env.VITE_SITE_URL || ``,
} = {}) {
  const site = normalizeSiteUrl(siteUrl)
  const relativeBase = [`.`, `./`].includes(base)
  const basePath = `/${base.replace(/^\/+|\/+$/g, ``)}/`.replace(/^\/\/$/, `/`)
  const icpLink = icp.trim() ? `<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">${escape(icp.trim())}</a>` : ``
  const image = site ? `${site}social-preview.png` : ``
  for (const file of [`index.html`, `404.html`]) {
    const path = resolve(outDir, file)
    if (!existsSync(path))
      continue
    const html = readFileSync(path, `utf8`)
      .replace(`<!-- site-meta -->`, siteMeta(site, image, true))
      .replace(`<!-- site-icp -->`, icpLink ? `<footer>${icpLink}</footer>` : ``)
    if (file === `404.html` && !relativeBase)
      writeFileSync(path, html.replaceAll(`href="./`, `href="${escape(basePath)}`))
    else
      writeFileSync(path, html)
  }
  const fallbacks = new Set()
  const lastmod = (file) => {
    const repoPath = relative(repoRoot, file)
    try {
      const date = execFileSync(gitCommand, [`log`, `-1`, `--format=%cs`, `--`, repoPath], { cwd: repoRoot, encoding: `utf8`, stdio: [`ignore`, `pipe`, `pipe`] }).trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(date))
        return date
    }
    catch { /* Git 不可用或当前目录没有提交记录时使用文件日期。 */ }
    fallbacks.add(repoPath)
    return statSync(file).mtime.toISOString().slice(0, 10)
  }
  const pages = readdirSync(sourceDir).filter(file => file.endsWith(`.md`)).sort().map(file => readPage(sourceDir, file, lastmod))
  const articles = pages.filter(page => page.slug)
  if (!pages.some(page => !page.slug)) {
    pages.unshift({ slug: ``, title: `公众号排版教程`, description: `墨笔的 Markdown 公众号排版教程，按需要选择代码、公式、图片与表格的操作说明。`, body: `{{guideList}}`, lastmod: articles.map(page => page.lastmod).sort().at(-1) ?? statSync(sourceDir).mtime.toISOString().slice(0, 10) })
  }
  const directory = pages.find(page => !page.slug)
  directory.lastmod = articles.length ? articles.map(page => page.lastmod).sort().at(-1) : directory.lastmod
  pages.sort((a, b) => a.slug.localeCompare(b.slug))
  const template = readFileSync(resolve(root, `scripts/templates/guide.html`), `utf8`)
  const css = readFileSync(resolve(root, `scripts/templates/guide.css`), `utf8`)
  const guideList = `<ul class="guide-list">${articles.map(page => `<li><a href="/guide/${page.slug}/">${escape(page.title)}</a><p>${escape(page.description)}</p></li>`).join(`\n`)}</ul>`
  const count = themeCount()
  // 仅清理此脚本管理的 guide 目录。
  rmSync(resolve(outDir, `guide`), { recursive: true, force: true })
  for (const page of pages) {
    const editor = relativeBase ? (page.slug ? `../../` : `../`) : basePath
    const url = site ? `${site}guide/${page.slug ? `${page.slug}/` : ``}` : undefined
    const markdown = page.body.replaceAll(`{{themeCount}}`, String(count)).replaceAll(`{{guideList}}`, guideList)
    const body = marked.parse(markdown, { async: false })
    if (/<h1\b|<script\b|\son\w+=|\/mobi\/|javascript:/i.test(body))
      throw new Error(`${page.slug || `index`} 正文含额外 h1、脚本或无效路径`)
    if (/href="\.{1,2}\//.test(body))
      throw new Error(`${page.slug || `index`} 正文含相对链接，请写成 /guide/<slug>/`)
    const linkedBody = body.replace(/href="\/(?!\/)/g, `href="${escape(editor)}`)
    const displayTitle = page.title.includes(`墨笔`) ? page.title : `${page.title}｜墨笔`
    const breadcrumb = {
      '@type': `BreadcrumbList`,
      'itemListElement': [
        { '@type': `ListItem`, 'position': 1, 'name': `墨笔`, 'item': site },
        { '@type': `ListItem`, 'position': 2, 'name': `排版教程`, 'item': `${site}guide/` },
        ...(page.slug
          ? [{ '@type': `ListItem`, 'position': 3, 'name': page.title, 'item': url }]
          : []),
      ],
    }
    const primary = page.slug
      ? {
          '@type': `Article`,
          'headline': page.title,
          'description': page.description,
          'url': url,
          'inLanguage': `zh-CN`,
          'dateModified': page.lastmod,
          'isPartOf': { '@type': `WebSite`, 'name': `墨笔`, 'url': site || undefined },
          'image': image || undefined,
        }
      : {
          '@type': `CollectionPage`,
          'name': page.title,
          'description': page.description,
          'url': url,
          'inLanguage': `zh-CN`,
          'isPartOf': { '@type': `WebSite`, 'name': `墨笔`, 'url': site || undefined },
        }
    // 模板只有一个 script 槽位：用 @graph 放正文类型、面包屑，以及可选的 FAQPage
    const graph = site ? [primary, breadcrumb] : [primary]
    const faq = extractFaqPage(markdown)
    if (faq)
      graph.push(faq)
    const jsonLd = JSON.stringify({ '@context': `https://schema.org`, '@graph': graph }).replace(/</g, `\\u003c`)
    const values = {
      title: escape(displayTitle),
      description: escape(page.description),
      heading: escape(page.title),
      siteMeta: siteMeta(url, image),
      editor: escape(editor),
      home: relativeBase ? (page.slug ? `../` : `./`) : `${escape(basePath)}guide/`,
      body: linkedBody,
      css,
      ogType: page.slug ? `article` : `website`,
      jsonLd,
      icp: icpLink,
    }
    const html = template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      if (!(key in values))
        throw new Error(`未知模板变量 ${key}`)
      return values[key]
    })
    const target = resolve(outDir, `guide`, page.slug, `index.html`)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, html)
  }
  const homeDate = [lastmod(resolve(repoRoot, `apps/web/index.html`)), lastmod(resolve(repoRoot, `apps/web/src`))].sort().at(-1)
  if (fallbacks.size)
    console.warn(`Guide lastmod：以下文件无可用 Git 提交日期，回退 mtime（UTC）：${[...fallbacks].join(`、`)}`)
  const entries = site ? [{ url: site, lastmod: homeDate }, ...pages.map(page => ({ url: `${site}guide/${page.slug ? `${page.slug}/` : ``}`, lastmod: page.lastmod }))] : []
  writeFileSync(resolve(outDir, `sitemap.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.map(entry => `  <url><loc>${escape(entry.url)}</loc><lastmod>${entry.lastmod}</lastmod></url>`).join(`\n`)}\n</urlset>\n`)
  const robotsPath = resolve(outDir, `robots.txt`)
  const robots = readFileSync(resolve(root, `apps/web/public/robots.txt`), `utf8`)
  writeFileSync(robotsPath, site ? `${robots}\nSitemap: ${site}sitemap.xml\n` : robots)
  return pages.length
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repository = process.env.GITHUB_REPOSITORY?.split(`/`)[1] || `mobi`
  const base = process.env.VITE_APP_BASE_PATH || `/${repository}/`
  console.log(`Guide: ${buildGuide({ base })} 个静态页面，已生成 sitemap.xml`)
}
