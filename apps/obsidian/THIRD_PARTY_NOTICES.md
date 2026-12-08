# Third-party notices / 第三方说明

墨笔 Obsidian 插件以 GNU AGPL-3.0-or-later 授权。独立安装包内的 `mobi-offline.bin` 包含下列第三方成分。

This plugin is licensed under GNU AGPL-3.0-or-later. The bundled offline web app in `mobi-offline.bin` includes the following third-party components.

## doocs/md

- Upstream: <https://github.com/doocs/md>
- License: WTFPL Version 2（见 `third_party/licenses/doocs-md-WTFPL.txt`）
- Note: Parts of the bundled web editor descend from doocs/md.

## Turndown

- Upstream: <https://github.com/mixmark-io/turndown>, <https://github.com/mixmark-io/turndown-plugin-gfm>
- License: MIT
- Used by the bundled web app to convert pasted rich text to Markdown.

## Source Han Serif (思源宋体)

- Upstream: <https://github.com/adobe-fonts/source-han-serif>
- License: SIL Open Font License 1.1（见 `third_party/licenses/SourceHanSerif-OFL.txt`）
- Used as a self-hosted subset for UI titles in the bundled web app (family name `Mobi Title Serif`).

## shadcn-vue

- Upstream: <https://github.com/unovue/shadcn-vue>
- License: MIT, Copyright © 2023 unovue (see `third_party/licenses/shadcn-vue-MIT.txt`).
- Used for UI components in the bundled web app.

## npm dependencies

Runtime and build dependencies are listed in `package.json` / `pnpm-lock.yaml` (or `package-lock.json` in the public plugin repo). Each dependency remains under its own license. The Obsidian API typings (`obsidian`) are used only at build time.
