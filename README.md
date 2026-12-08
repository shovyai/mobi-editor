# 墨笔 Mobi

[![AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue.svg)](https://github.com/shovyai/mobi-editor)

墨笔是一款本地优先的 Markdown 排版编辑器。写稿、预览和排版都可以在本机完成，排好的图文可以复制到微信公众号编辑器。稿件默认保存在当前浏览器或 Obsidian 库中。

## 三种获取与部署方式

### Docker 自托管版（推荐）

内置本地图片空间、公众号草稿推送和公众号图床代理。在仓库根目录运行：

```sh
docker compose up -d
```

打开 <http://localhost:8080>。数据保存在 `./data`，默认使用内置 PGlite、流式写入本地磁盘和 Sharp 图片压缩，无需单独安装 PostgreSQL。支持局域网 HTTP 和反向代理 HTTPS。使用 Fake-IP 模式的本机代理时，可给容器设置 `ALLOW_FAKE_IP_DNS=true`。草稿推送需要自己的公众号 AppID、AppSecret，以及在微信平台登记服务端出口 IP。详见 [自托管指南](infra/api/SELF_HOSTING.md)。

### 纯静态本地前端版

从 [Releases](https://github.com/shovyai/mobi-editor/releases) 下载 `mobi-web-static-v*.zip`，也可以在源码仓库运行 `pnpm package:static`。解压后，在 `dist/` 内运行 `python3 -m http.server 8000 --bind 127.0.0.1`，打开 <http://localhost:8000>。也可将 `dist/` 内的文件托管到 GitHub Pages 等静态站点。静态版无需后端，默认开放自定义图床配置入口。许可证随包放在 `dist/LICENSE`、`dist/THIRD_PARTY_NOTICES.md` 和 `dist/third_party/licenses/`。

### 独立离线 Obsidian 插件

从 [Releases](https://github.com/shovyai/mobi-editor/releases) 下载 `mobi-obsidian-plugin-v*.zip`，也可以运行 `pnpm package:obsidian`。将插件文件解压到 `<Vault>/.obsidian/plugins/mobi/`，随后在 Obsidian 的第三方插件设置里启用墨笔。插件内置编辑器，写作、排版和复制可以完全离线完成，无需连接外部站点。

## 写作与排版

- Markdown 编辑、主题排版、预览和复制到公众号。
- 内置文章模板、图文板块与代码高亮。微信对粘贴样式及外链图片有自己的处理规则，可参阅 [粘贴回归样稿](docs/wechat-paste-regression/README.md)。
- 默认界面保留日常写作和发布入口。到「设置 → 功能开关」按需开启 AI 改写、本地文件夹、自定义图床、图文排版、多格式导出、更多主题与板块。可用功能随运行方式和浏览器能力变化。

## 本地开发

需要 Node.js 22.16.0 或以上及 pnpm 10。

```sh
pnpm install
pnpm start
```

打开 <http://localhost:5173/mobi/>。提交前运行 `pnpm test`、`pnpm lint` 和 `pnpm type-check`。其他命令见 [开发指南](DEVELOPMENT.md)。

| 目录 | 内容 |
| --- | --- |
| `apps/web` | Web 编辑器和教程 |
| `apps/api` | 图片空间、公众号草稿、图床代理和静态站点服务 |
| `apps/obsidian` | Obsidian 插件 |
| `packages/core` | Markdown 渲染与主题核心 |
| `packages/shared` | 共享配置、类型和工具 |
| `packages/config` | 共享 TypeScript 配置 |
| `scripts` | 构建、打包和诊断脚本 |
| `tests` | 工作区测试 |
| `docs` | 技术文档与粘贴回归样稿 |

源码按 [AGPL-3.0-or-later](LICENSE) 授权。第三方组件见 [许可证说明](THIRD_PARTY_NOTICES.md)，贡献方式见 [贡献指南](CONTRIBUTING.md)。
