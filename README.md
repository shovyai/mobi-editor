# 墨笔 Mobi

墨笔是一款本地优先的微信公众号 Markdown 排版编辑器，支持边写边预览，排好后直接复制到公众号后台。

[![AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-3568a8)](LICENSE)
[![Release v5.0.0](https://img.shields.io/badge/Release-v5.0.0-b23c28)](https://github.com/shovyai/mobi-editor/releases)
[![Node >= 22.16](https://img.shields.io/badge/Node-%3E%3D%2022.16-438653)](DEVELOPMENT.md)
[![Docker Ready](https://img.shields.io/badge/Docker-Ready-2478c7)](infra/api/SELF_HOSTING.md)

![墨笔主界面](docs/images/editor-overview.png)

## 核心特点

- **稿件留在手边。** 浏览器里的稿件默认保存在当前浏览器，Obsidian 插件可以从库中打开笔记并按需写回。Docker 的服务端数据保存在 `./data`。日常写作无需注册云账号，也没有强制云同步。
- **写完就能贴到公众号。** 用主题统一全文样式，用文章模板和图文板块处理常见版式。支持代码高亮、数学公式和 Mermaid 图表，复制链路针对微信粘贴规则做过专项适配。
- **常用工具随手可点。** 默认界面保留写作、排版和发布的高频入口。需要 AI 改写、多格式导出等进阶工具时，到「设置 → 功能开关」打开，合计 10 项。
- **三种运行方式。** 用 Docker 自托管完整服务，下载纯静态版在浏览器写作，或在 Obsidian 桌面端使用独立离线插件。

## 界面一览

![墨笔主题库和样式面板](docs/images/theme-and-blocks.png)

在「排版」页试用主题、查看成稿，并调整主色、字号、行距和小标题样式。

![墨笔功能开关弹窗](docs/images/feature-settings.png)

静态版首次打开「功能开关」时，10 项里仅「自定义图床」默认开启。

![墨笔深色写作界面](docs/images/dark-mode.png)

深色模式下，Markdown 编辑区和实时预览并排显示。

## 快速开始

| 使用方式 | 适合谁 | 是否需要后端 | 内置能力 | 数据存放位置 |
| --- | --- | --- | --- | --- |
| Docker 单容器自托管 | 需要图片空间、公众号草稿直推，或在局域网使用 | Compose 自动启动 API | 编辑与排版、本地图片空间、图片压缩、公众号图床代理、草稿推送 | 稿件和界面偏好在浏览器；服务端数据在宿主机 `./data` |
| 纯静态前端 | 想在浏览器写作与排版，或使用静态站点托管 | 无需 API | 编辑、主题、预览、复制到公众号，默认开放自定义图床配置 | 当前浏览器，按站点来源分别保存 |
| Obsidian 离线插件 | 已经在 Obsidian 写稿，希望从笔记直接进入排版 | 无需外部后端，插件启动本机离线编辑器 | 从 Markdown 笔记导入，离线编辑、排版和复制，可选双向同步 | 笔记在库内；编辑器副本和偏好在本地浏览器存储 |

### 方式一 · Docker 单容器自托管（推荐）

准备 Git、Docker 和 Docker Compose，然后运行：

```sh
git clone https://github.com/shovyai/mobi-editor.git
cd mobi-editor
docker compose up -d --build
```

打开 <http://localhost:8080>。Compose 将宿主机的 `./data` 挂载到容器的 `/data`。服务内置 PGlite 和 Sharp，分别负责数据库与图片压缩、缩略图，无需另装数据库。需要备份时，先停止服务再备份 `./data`。

同一局域网可通过宿主机 IP 和端口 `8080` 访问。完整的剪贴板和文件 API 依赖浏览器的安全上下文，跨设备使用时可以配置反向代理 HTTPS，让页面、API 和图片共用同一个 HTTPS 源。若服务运行环境使用 Fake-IP DNS，把 `ALLOW_FAKE_IP_DNS=true` 加到 Compose 的 `mobi.environment`。 [自托管指南](infra/api/SELF_HOSTING.md)

### 方式二 · 纯静态本地前端版

1. 从 [Releases](https://github.com/shovyai/mobi-editor/releases) 下载 `mobi-web-static-v*.zip`，或在源码仓库安装依赖后运行 `pnpm package:static`。
2. 解压后进入 `dist/`，启动只在本机监听的静态服务器。

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

3. 打开 <http://localhost:8000>。自定义图床入口默认开启，可在「设置 → 图床配置」填写自己的服务信息。

也可以将 `dist/` 内的文件部署到 GitHub Pages、Cloudflare Pages 或其他静态托管。浏览器按来源保存稿件，变更域名或端口前可以先导出 Markdown 备份。

### 方式三 · 独立离线 Obsidian 插件

在 Obsidian 桌面端打开「设置 → 第三方插件 → 浏览」，搜索 **Mobi Editor**，安装并启用。首次打开墨笔时，插件会下载并校验当前版本的离线包。插件由 [shovyai/obsidian-mobi](https://github.com/shovyai/obsidian-mobi) 分发。

如果需要在无网络的设备上完成首次安装，可以使用离线 ZIP。

1. 从 [Releases](https://github.com/shovyai/mobi-editor/releases) 下载 `mobi-obsidian-plugin-v*.zip`，或在源码仓库安装依赖后运行 `pnpm package:obsidian`。
2. 将 ZIP 解压到 `<Vault>/.obsidian/plugins/`，确认 `main.js`、`manifest.json`、`styles.css` 和 `mobi-offline.bin` 都直接位于 `<Vault>/.obsidian/plugins/mobi/`。
3. 在 Obsidian 桌面端的「设置 → 第三方插件」开启第三方插件并启用 **Mobi Editor**。
4. 打开一篇 Markdown 笔记，运行「用墨笔打开当前笔记」或点击左侧笔形图标。

安装包内置完整编辑器，首次打开、编辑、排版和复制均可离线完成。插件默认单向导入当前笔记，可在插件设置中开启双向同步。 [Obsidian 插件说明](apps/obsidian/README.md)

## 日常使用

### 写作、排版与复制到公众号

1. 在「写」里输入 Markdown，或导入现有稿件。用「插入 → 模板」新建一篇带样式的稿子。
2. 在「排版」页选主题、调样式，也可以插入标题、引用、分隔线等板块。用手机预览检查标题换行和图片比例。
3. 到「发布」点「复制到公众号」，再粘贴到公众号后台。发布前在后台确认图片、外链和段落间距。 [微信粘贴回归样稿](docs/wechat-paste-regression/README.md)

### 功能开关

在「设置 → 功能开关」调整。偏好保存在当前浏览器或离线编辑器的本地存储中。表中的默认值以新安装、内置配置为准。

| 功能 | 开启后可以做什么 | Docker | 静态 / 离线 Obsidian |
| --- | --- | --- | --- |
| AI 改写 | 使用写作区的 AI 工具与配置入口 | 关 | 关 |
| 本地文件夹 | 打开本地目录并在侧栏浏览；需要支持目录访问的浏览器环境 | 关 | 关 |
| 自定义图床 | 打开自定义图床配置 | 关 | 开 |
| 图文排版 | 在图片上使用「换排版」和图排版库 | 关 | 关 |
| 库内搜索 | 在主题库、板块库和图排版库里搜索 | 关 | 关 |
| 多格式导出 | 额外导出 HTML、无样式 HTML、PDF 和 PNG 长图 | 关 | 关 |
| 其他复制格式 | 额外复制 HTML 源码、纯 HTML、带样式 HTML 和 Markdown 源码 | 关 | 关 |
| 主题悬停试穿 | 悬停或聚焦主题卡片时临时预览 | 关 | 关 |
| 更多主题与板块 | 在选择器中显示更多主题和板块预设 | 关 | 关 |
| 旧稿子侧栏 | 恢复旧版稿件列表侧栏入口 | 关 | 关 |

Markdown 导出、复制到公众号、点击主题卡片换主题，以及单个 Markdown 文件导入在默认界面均可使用。运行配置关闭内置图片空间时，「自定义图床」会默认开启。已使用的主题和板块会继续渲染。

### 图片与图床

- 编辑区支持从剪贴板粘贴和拖入本地图片。复制前可在「发布」查看图片检查结果。
- Docker 版内置本地图片空间、Sharp 压缩与公众号图床代理。在桌面端可从「素材 → 我的图片」管理图片。需要第三方图床时，打开「自定义图床」开关后从设置的「高级」入口配置。
- 静态版与独立离线插件可通过「设置 → 图床配置」连接自定义图床。外链和本机图片粘贴到公众号后的表现取决于微信是否能转存，发布前应在后台确认。

### 推送到公众号草稿箱

Docker 或配置了公众号草稿能力的自托管 API 可以直推草稿箱。在「设置 → 公众号推送账号」填写自己的已认证公众号或测试公众号的 AppID 和 AppSecret，并在微信公众平台将服务端的公网出口 IP 加入白名单。随后在「发布」选择账号推送，进公众号后台检查草稿。

### AI 改写

AI 改写默认关闭。到「设置 → 功能开关」打开后，在 AI 设置中选择服务，填入 OpenAI 兼容接口地址和模型，也可以连接提供兼容接口的本机模型服务。编辑器会直接请求你配置的端点，发起前会确认接收正文的域名。浏览器需要能访问该地址，接口也需允许编辑器来源发起请求。

## 本地开发

需要 Node.js **22.16.0** 或以上、**pnpm 10**。在仓库根目录运行：

```sh
pnpm install
pnpm start
```

开发编辑器位于 <http://localhost:5173/mobi/>，API 和公众号图床代理默认监听 `127.0.0.1:8787`。开发 API 的本地数据保存在 `apps/api/.data/`。

| 命令 | 用途 |
| --- | --- |
| `pnpm test` | 运行工作区和 API 测试 |
| `pnpm lint` | 运行代码检查 |
| `pnpm type-check` | 运行类型检查 |
| `pnpm package:static` | 打包静态前端 ZIP |
| `pnpm package:obsidian` | 打包独立离线 Obsidian 插件 ZIP |

| 目录 | 内容 |
| --- | --- |
| `apps/web/` | Web 编辑器、发布流程和使用教程 |
| `apps/api/` | 图片空间、公众号草稿、图床代理和静态站点服务 |
| `apps/obsidian/` | Obsidian 插件和离线包构建 |
| `packages/core/` | Markdown 渲染、主题与板块 |
| `packages/shared/`、`packages/config/` | 共用逻辑、类型和 TypeScript 配置 |
| `infra/api/` | 自托管说明 |
| `scripts/`、`tests/`、`docs/` | 构建打包脚本、测试和技术文档 |

[开发指南](DEVELOPMENT.md) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md)

## 开源协议与致谢

墨笔以 AGPL-3.0-or-later 协议发布。 [LICENSE](LICENSE)

感谢开源组件和字体的维护者。各组件的授权与署名见 [第三方组件声明](THIRD_PARTY_NOTICES.md)。
