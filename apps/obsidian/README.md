# 墨笔 Mobi Editor · Obsidian 插件

在 Obsidian 桌面端离线排版 Markdown 笔记，再复制到微信公众号。

## 从社区插件安装

在 Obsidian 桌面端打开「设置 → 第三方插件 → 浏览」，搜索 **Mobi Editor**，点击安装并启用。社区插件由 [shovyai/obsidian-mobi](https://github.com/shovyai/obsidian-mobi) 分发。

## 手动离线安装

1. 从 [墨笔 GitHub Releases](https://github.com/shovyai/mobi-editor/releases) 下载 `mobi-obsidian-plugin-v<版本>.zip`。
2. 将 ZIP 解压到库的 `.obsidian/plugins/`。解压后，`main.js`、`manifest.json`、`styles.css` 和 `mobi-offline.bin` 都直接放在 `.obsidian/plugins/mobi/` 下。
3. 在 Obsidian 桌面端打开「设置 → 第三方插件」，启用 **Mobi Editor**。如果列表还没刷新，重新打开 Obsidian。
4. 在 Markdown 笔记中运行「用墨笔打开当前笔记」，或点击左侧的笔形图标。

插件校验本地离线包的大小和 SHA-256 后，通过本机 `127.0.0.1` 打开编辑器。ZIP 里的离线包校验通过后，首次打开也无需联网。从社区插件安装后，首次打开墨笔时，插件会从 [shovyai/obsidian-mobi Releases](https://github.com/shovyai/obsidian-mobi/releases) 的同名版本（如 `0.2.0`）下载并校验离线包。

插件首次启动时保存本机端口。编辑器的浏览器存储按来源隔离，切换端口或自托管地址后，原先的本地稿件与设置仍可从原地址访问。默认单向导入笔记，可在插件设置中启用双向同步。主动使用 AI、图床或远程图片时，请求由所选服务处理。独立 ZIP 构建不配置遥测端点。

## 可选自托管

在插件设置的「自托管墨笔地址」填写本机运行的墨笔地址，例如 Docker 实例 `http://127.0.0.1:8080` 或开发服务 `http://localhost:5173/mobi/`，然后重新打开墨笔标签页。地址支持 `localhost`、`127.0.0.1` 和 `[::1]` 的 HTTP(S) URL。留空使用内置离线编辑器。

## Installation

In Obsidian Desktop, open **Settings → Community plugins → Browse**, search for **Mobi Editor**, then install and enable it. The first launch downloads and verifies the offline bundle from the matching [plugin release](https://github.com/shovyai/obsidian-mobi/releases). To install and launch without an internet connection, use the ZIP below.

Download `mobi-obsidian-plugin-v<version>.zip` from [Mobi Releases](https://github.com/shovyai/mobi-editor/releases). Extract it into your vault’s `.obsidian/plugins/` so that `main.js` and `mobi-offline.bin` sit together in `.obsidian/plugins/mobi/`. Enable **Mobi Editor** under **Settings → Community plugins** in Obsidian Desktop, then open a Markdown note with the ribbon button. The bundled editor starts locally without an internet connection. To use a locally self-hosted instance, enter its loopback URL in the plugin settings and reopen the Mobi tab.

## 从源码构建 / Build from source

在墨笔仓库根目录安装项目依赖后运行。打包机需要 `zip` 和 `unzip`。

```bash
pnpm --filter @mobi/obsidian package:standalone
```

脚本重新构建离线网页与插件，校验解包后的 SHA-256 和大小，并输出 `dist-releases/mobi-obsidian-plugin-v<版本>.zip`。

## 许可证 / License

GNU Affero General Public License v3.0 or later. See [LICENSE](./LICENSE). The offline bundle contains its third-party notices and license files.
