# 墨笔仓库协作指南

从 `main` 开短期主题分支。保留工作区中的已有改动。提交、推送、打标签或发布须获得当次明确授权。

- `pnpm start` 启动 Web 和 API。开发环境、打包入口和自托管配置见 [开发指南](DEVELOPMENT.md)。
- 运行 `pnpm test`、`pnpm type-check`、`pnpm lint`。涉及构建时再运行对应的 `pnpm build:web`、`pnpm package:static` 或 `pnpm package:obsidian`。
- 扩展已有组件和共享逻辑。界面使用项目组件，文件选择框可使用原生控件。界面文字只保留完成操作所需的名称、状态和数据。
- 影响主题、板块、图片或复制链路时，使用 [微信粘贴回归样稿](docs/wechat-paste-regression/README.md) 校验。
- 示例使用虚构稿件、占位凭据和保留的示例域名。发布快照前运行 `node scripts/export-public-repo.mjs --out <目录>` 并检查结果。
