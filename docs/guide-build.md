# Guide 构建与内容维护

内容在 `apps/web/content/guide/*.md`，模板与内联样式在 `scripts/templates/guide.*`，构建脚本为 `scripts/build-guide.mjs`。沿用仓库已有 `marked` 与 TypeScript，无新增依赖。`pnpm build:web` 在 Vite 完成后生成教程，输出目录限于 `dist/guide/`，并更新 `dist/sitemap.xml`。

## 方案评估

当前仓库为 Vue 3.5.31 / Vite 8.0.3。核对 [vite-ssg 的 peerDependencies](https://github.com/antfu-collective/vite-ssg/blob/main/package.json)，28.3.0 声明支持 Vue ^3.2.10、Vite ^8.0.0-0。[常规用法](https://github.com/antfu-collective/vite-ssg)需导入根 App 并生成客户端代码。现有 `src/main.ts` 执行存储迁移、组件注册和编辑器样式加载，`App.vue` 直接导入编辑器且使用 window。直接替换入口会带入编辑器依赖并需要 SSR 改造。这次选用独立 Markdown 静态渲染，教程 HTML 中没有 script、客户端 hydration 或编辑器资源，原编辑器构建保持现有流程。

## 新增教程

1. 阅读当前源码、界面文案与对应回归材料，核对功能、入口和限制。
2. 新增 `apps/web/content/guide/<slug>.md`；slug 用小写英文和连字符。固定元信息格式：

```markdown
---
title: 教程标题
description: 一句独立描述，最多 80 字。
---

简短说明。

## 操作步骤

1. 写具体操作。

## 示例 Markdown

提供可复制的代码示例。

## 预期效果

描述能核实的效果。

## 已知限制

说明实际限制和未验证范围。
```

3. 正文避免一级标题，模板统一生成唯一 h1。禁止脚本、事件属性和旧 base 路径。仅维护仓库可信 Markdown；当前渲染器支持原始 HTML，不能直接用于不可信用户输入。
4. 按 Humanizer-zh 审校，保留技术术语、代码和功能限制。
5. 运行 `pnpm test`、`pnpm lint`、`pnpm type-check`、`pnpm build:web`；新增文章无需手改 sitemap 或自动目录。测试扫描所有 Markdown，并为关键词落地页检查关键词、去掉代码块后的中文正文不少于 800 字、问答、绝对互链及首页、目录、sitemap 入口。新增关键词页时同步维护测试中的关键词表、`index.md` 的推荐列表及首页 `#seo-crawl` 链接。
6. 用 `VITE_APP_BASE_PATH=/ pnpm build:web` 验证生产输出，再运行 `pnpm --filter @mobi/web exec vite preview --base / --host 127.0.0.1 --port 4173` 检查静态页面。该命令只服务现有产物，不触发部署。

教程源文件使用 `/guide/themes/` 这样的站内链接。构建时根据 `VITE_APP_BASE_PATH` 写成相对链接或带部署前缀的链接。配置 `VITE_SITE_URL` 时生成 canonical、og:url 和 sitemap；该值应包含部署路径，例如 `https://editor.example.com/editor/`。本地开发服务不生成教程，验收可使用构建后的 preview。

`apps/web/public/sitemap.xml` 提供空 sitemap，构建脚本会覆盖 `apps/web/dist/sitemap.xml`。静态托管应为教程目录提供 `index.html`，并将缺少尾斜杠的目录 URL 重定向到带斜杠的地址。

## 功能依据

| 内容 | 本次核对依据 |
| --- | --- |
| 导入与复制 | `editor-header/FileDropdown.vue`、`editor-header/index.vue`、回归包 README |
| 围栏代码与表格 | `MarkdownToolbar.vue`、`InsertFormDialog.vue`、`RightSlider.vue`、core renderer、`manuscripts/01-common-blocks.md` |
| 公式语法与引擎 | `packages/core/src/extensions/katex.ts`、`apps/web/src/utils/mathjax.ts`、`assets/example/markdown-guide.md` |
| 图片 title 与空图注 | `packages/core/src/utils/image-caption.ts`、`renderer/renderer-impl.ts` |
| 主题数量与第一层名称 | `packages/shared/src/configs/theme.ts`、`ThemeQuickBar.vue` |
| 粘贴差异 | `docs/wechat-paste-regression/README.md` 与 manuscripts 夹具；完整任务卡未在本次真机重跑 |

`scripts/lib/theme-count.mjs` 使用 TypeScript AST 读取 `themeCategoryOptions` 内所有 `themes` 数组的长度之和，首页 Vite 插件与教程构建共用这个函数。首页四处 `{{themeCount}}` 在开发和构建时替换；数量为 0 或最终 HTML 残留占位符会使构建失败。配置结构调整后，需同步更新读取逻辑。

`lastmod` 优先使用对应 Markdown 的最后一次 Git 提交日期（`git log -1 --format=%cs -- <file>`），目录页取所有教程的最大日期。首页取 `apps/web/index.html` 与 `apps/web/src` 最后提交日期中较新的一个。新文件没有提交记录、Git 不可用或当前目录没有 Git 仓库时，使用对应路径的 mtime（UTC 日期），构建日志会汇总列出这些路径。已跟踪文件的未提交修改沿用最后提交日期；CI 通过 `fetch-depth: 0` 保留完整历史。
