# 第三方来源与许可证说明

墨笔本体以 [GNU AGPL-3.0-or-later](./LICENSE) 对外开源。本文件记录第三方来源和授权边界。

## doocs/md

- 项目：<https://github.com/doocs/md>
- 核对提交：`a122fd74e99ec32fc1987e46739f33dbe88e0739`
- 上游版权声明：`Copyright (C) 2025 Doocs <admin@doocs.org>`
- 许可证：WTFPL Version 2
- 许可证副本：`third_party/licenses/doocs-md-WTFPL.txt`

WTFPL 允许复制、修改和再许可。从 `doocs/md` 演进而来的代码可以包含在 AGPL 项目中；墨笔自身新增代码与完整项目按 GNU AGPL-3.0-or-later 授权。

## Turndown

- 项目：<https://github.com/mixmark-io/turndown>、<https://github.com/mixmark-io/turndown-plugin-gfm>
- 许可证：MIT
- 用途：把粘贴的富文本 HTML 转成 Markdown（`apps/web/src/utils/paste-markdown.ts`）

## 思源宋体（Source Han Serif）

- 项目：<https://github.com/adobe-fonts/source-han-serif>（Adobe 与 Google 合作，Noto Serif CJK 是同一套字）
- 版权声明：`Copyright 2017-2022 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'`
- 许可证：SIL Open Font License 1.1，副本 `third_party/licenses/SourceHanSerif-OFL.txt`
- 用途：界面标题（20px 以上）的自托管子集，在 `apps/web/src/assets/fonts/`，字体族名 `Mobi Title Serif`
- 修改：取 `SourceHanSerifSC-Medium.otf`，按字符范围切成四片 woff2、去掉 hinting、改名。保留字体名是 "Source"，所以子集改了名，不再叫 Source Han Serif。生成方法和字符范围见 `scripts/build-title-font.py`，来源文件指纹记在 `mobi-title-serif.meta.json`。

## 界面组件与主要依赖

| 项目 | 许可证 | 用途 |
| --- | --- | --- |
| [shadcn-vue](https://github.com/unovue/shadcn-vue) | MIT | 界面组件 |
| [CodeMirror 6](https://github.com/codemirror/dev) | MIT | Markdown 编辑器 |
| [Reka UI](https://github.com/unovue/reka-ui) | MIT | 无障碍界面组件 |
| [Lucide](https://github.com/lucide-icons/lucide) | ISC，源自 Feather 的部分为 MIT | 图标 |
| [MathJax](https://github.com/mathjax/MathJax) | Apache-2.0 | 公式渲染 |
| [highlight.js](https://github.com/highlightjs/highlight.js) | BSD-3-Clause | 代码高亮 |
| [Mermaid](https://github.com/mermaid-js/mermaid) | MIT | 图表渲染 |
| [AntV Infographic](https://github.com/antvis/Infographic) | MIT | 信息图渲染 |
| [Sharp](https://github.com/lovell/sharp) | Apache-2.0 | 服务端图片处理 |
| [PGlite](https://github.com/electric-sql/pglite) | Apache-2.0；内含 PostgreSQL 许可证组件 | 内置数据库 |

直接和传递依赖的版本见各工作区的 `package.json` 和 `pnpm-lock.yaml`。每个依赖继续受其自身许可证约束，随发行包提供相应版权和许可证声明。
