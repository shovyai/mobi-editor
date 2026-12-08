import { mkdir, writeFile } from 'node:fs/promises'

const vault = process.argv[2]
if (!vault) {
  process.stderr.write(`用法：node make-test-vault.mjs <测试库目录>\n`)
  process.exit(1)
}

// 1x1 的 PNG，用来验证库内图片的读取与内联
const PNG = `iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==`

const note = `---
title: 墨笔联调样例
tags: [测试]
---

## 样例

正文里有[[另一篇]]的链接、%%隐藏注释%%和一张图片：

![[assets/sample.png]]

> [!tip] 小提示
> 这是 callout 的正文。

\`\`\`js
const keep = '[[代码里的双链不处理]]'
\`\`\`
`

await mkdir(`${vault}/.obsidian/plugins/mobi`, { recursive: true })
await mkdir(`${vault}/assets`, { recursive: true })
await writeFile(`${vault}/.obsidian/community-plugins.json`, `["mobi"]\n`)
await writeFile(`${vault}/联调样例.md`, note)
await writeFile(`${vault}/另一篇.md`, `# 另一篇\n\n被链接的笔记。\n`)
await writeFile(`${vault}/assets/sample.png`, Buffer.from(PNG, `base64`))
process.stdout.write(`测试库已生成：${vault}\n`)
