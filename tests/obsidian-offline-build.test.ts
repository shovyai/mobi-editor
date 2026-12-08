import { describe, expect, it } from 'vitest'
import { isPrunable } from '../apps/obsidian/scripts/offline-prune.mjs'

describe(`离线包裁剪`, () => {
  it.each([`legacy`, `legacy/example-version/index.html`, `404.html`, `sitemap.xml`, `robots.txt`, `social-preview.png`, `_redirects`])(`剔除 %s`, (path) => {
    expect(isPrunable(path)).toBe(true)
  })

  it.each([`static/mathjax/a11y/explorer.js`, `static/mathjax/sre/speech-worker.js`, `static/mathjax/sre/mathmaps/ko.json`, `static/mathjax/sre/require.d.mts`])(`剔除用不到的 MathJax 朗读组件 %s`, (path) => {
    expect(isPrunable(path)).toBe(true)
  })

  it.each([`static/mathjax/tex-svg.js`, `static/mathjax/input/tex/extensions/ams.js`, `static/mathjax-newcm-font/svg.js`, `static/mathjax-newcm-font/svg/dynamic/greek.js`])(`保留公式渲染必需的 %s`, (path) => {
    expect(isPrunable(path)).toBe(false)
  })

  it.each([`index.html`, `static/js/index-abc.js`, `static/mathjax/tex-svg.js`, `static/woff2/mobi-title-serif-rest.woff2`, `logo.svg`, `favicon.ico`, `legacy-notes.txt`])(`保留 %s`, (path) => {
    expect(isPrunable(path)).toBe(false)
  })
})
