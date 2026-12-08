import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), `apps/web/src/assets/index.css`), `utf8`)

describe(`嵌入 Obsidian 时的全局样式`, () => {
  // 实测（2026-10-18 逐帧分析录屏）：半透明窗口下，墨笔页面里的 backdrop-filter 会让 Obsidian 左侧栏悬停底色残留、
  // 整窗闪烁；去掉它们后立刻恢复。.workspace-panel 的 blur(18px) 是主要来源，所以嵌入时整个应用都不用
  it(`嵌入时一律去掉 backdrop-filter`, () => {
    const rule = css.match(/html\.obsidian-embed\s+\*[^{]*\{([^}]*)\}/)
    expect(rule, `index.css 里要有 html.obsidian-embed * 的规则`).not.toBeNull()
    expect(rule![1]).toMatch(/backdrop-filter:\s*none\s*!important/)
    expect(rule![1]).toMatch(/-webkit-backdrop-filter:\s*none\s*!important/)
  })
})
