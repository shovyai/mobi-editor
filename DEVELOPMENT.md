# 墨笔开发指南

准备 Git、Node.js 22.16.0 或以上、pnpm 10。在仓库根目录运行：

```sh
pnpm install
pnpm start
```

`pnpm start` 同时启动 Vite 和 API。编辑器位于 <http://localhost:5173/mobi/>，API 及公众号图床代理默认监听 `127.0.0.1:8787`。API 默认用本地存储和 PGlite，开发数据保存在 `apps/api/.data/`。仅调试前端可运行 `pnpm start:web`，仅启动 API 可运行 `pnpm proxy`。分开启动时，可用 `VITE_MP_PROXY_ORIGIN=http://127.0.0.1:8787 pnpm start:web` 连接代理。

## 验证与构建

```sh
pnpm test
pnpm type-check
pnpm lint
pnpm build:web
pnpm package:static
pnpm package:obsidian
```

`pnpm test` 运行工作区测试和 API 测试。Pull Request 会运行 CI，lint 须通过且无 error。版本号变更时同步更新 [CHANGELOG.md](CHANGELOG.md)，网页更新提示会读取相同版本的条目。

在根目录运行 `docker compose up -d --build` 可重新构建并启动自托管版。Docker、PostgreSQL 和反向代理的配置见 [自托管指南](infra/api/SELF_HOSTING.md)。构建纯静态版或离线插件时不需要公众号凭据。

## AI 改写

AI 改写使用用户配置的 OpenAI 兼容接口。浏览器直接向用户选择的服务商请求，发起前确认接收正文的域名。配置保存在当前浏览器。修改发送逻辑时，验证请求范围、域名授权、取消与切稿行为；运行 `pnpm exec vitest run tests/ai-privacy-guard.test.ts` 检查隐私约束。测试和示例统一使用虚构稿件及占位凭据。

## 内置模板与粘贴

模板入口位于「写 → 插入 → 模板」。模板定义在 `apps/web/src/utils/templates/`，按行业和节日分组。新增模板后，在该目录的 `index.ts` 注册，并运行 `pnpm exec vitest run tests/builtin-templates.test.ts` 验证主题、板块、字段和正文。

改动复制链路时，用 [粘贴回归样稿](docs/wechat-paste-regression/README.md) 对照浏览器预览和微信实贴。行高校验可用 `node scripts/check-wechat-line-height.mjs --html <剪贴板HTML>`。可用 `CHROME_PATH` 指定 Chrome 或 Chromium 可执行文件，`MOBI_QA_DIR` 指定报告目录，`MOBI_LH_CALIBRATION_REF` 指定包含校准样本的 Git 引用。

## 导出公开快照

使用 `node scripts/export-public-repo.mjs --out <仓库外目录>` 导出工作区中已跟踪的文件。使用 `--dry-run` 可先检查，`--force` 可替换已有快照。用 `--blocklist-file <path>` 或将 `MOBI_EXPORT_BLOCKLIST` 设为本地拦截词文件路径，可追加逐行匹配的私有标识。拦截词文件应保存在源码树外。

公开仓库和发行包统一从 [mobi-editor](https://github.com/shovyai/mobi-editor) 获取。
