/**
 * 组装可独立构建的公开插件仓库目录（含锁文件和发布工作流）。
 * 不含密钥、内部文档，也不含网页源码：离线包 assets/mobi-offline.bin 是预先构建好的二进制，
 * 发布时作为单独的 Release 文件上传，main.js 里只记录它的 SHA-256。
 * 默认沿用现有的 assets/mobi-offline.bin；设 MOBI_REBUILD_OFFLINE=1 才会重新构建网页并重打离线包。
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL(`./`, import.meta.url))
const pluginRoot = join(here, `..`)
const repoRoot = join(pluginRoot, `../..`)
const outRoot = join(pluginRoot, `export/obsidian-mobi`)

process.stdout.write(`1/3 构建发布版插件…\n`)
if (process.env.MOBI_REBUILD_OFFLINE === `1`)
  execFileSync(`pnpm`, [`run`, `build:offline`], { cwd: pluginRoot, stdio: `inherit`, env: process.env })
execFileSync(`pnpm`, [`run`, `build`], {
  cwd: pluginRoot,
  stdio: `inherit`,
  env: { ...process.env, MOBI_OBSIDIAN_RELEASE: `1` },
})

const archivePath = join(pluginRoot, `assets/mobi-offline.bin`)
if (!existsSync(archivePath) || (await stat(archivePath)).size === 0)
  throw new Error(`缺少 assets/mobi-offline.bin，无法导出`)

process.stdout.write(`2/3 组装公开仓库目录 ${outRoot}…\n`)
await rm(outRoot, { recursive: true, force: true })
await mkdir(outRoot, { recursive: true })

const srcFiles = [
  `bridge.ts`, `convert.ts`, `main.ts`, `note-io.ts`, `offline-archive.ts`, `offline-pack-info.ts`,
  `offline-pack.ts`, `offline.ts`, `ribbon.ts`, `settings-tab.ts`, `settings.ts`, `source.ts`,
  `static-server.ts`, `sync-convert.ts`, `sync.ts`, `view.ts`,
]
await mkdir(join(outRoot, `src`), { recursive: true })
for (const name of srcFiles)
  await cp(join(pluginRoot, `src`, name), join(outRoot, `src`, name))

await mkdir(join(outRoot, `src/vendor`), { recursive: true })
await cp(
  join(repoRoot, `packages/shared/src/utils/obsidian-protocol.ts`),
  join(outRoot, `src/vendor/obsidian-protocol.ts`),
)

for (const name of await readdir(join(outRoot, `src`))) {
  if (!name.endsWith(`.ts`))
    continue
  const path = join(outRoot, `src`, name)
  const text = await readFile(path, `utf8`)
  const next = text.replaceAll(`@mobi/shared/utils/obsidian-protocol`, `./vendor/obsidian-protocol`)
  if (next !== text)
    await writeFile(path, next)
}

await mkdir(join(outRoot, `scripts`), { recursive: true })
await cp(join(pluginRoot, `scripts/build.mjs`), join(outRoot, `scripts/build.mjs`))
await mkdir(join(outRoot, `assets`), { recursive: true })
await cp(archivePath, join(outRoot, `assets/mobi-offline.bin`))

for (const name of [
  `manifest.json`, `versions.json`, `styles.css`, `LICENSE`, `README.md`,
  `THIRD_PARTY_NOTICES.md`, `eslint.config.mjs`,
]) {
  await cp(join(pluginRoot, name), join(outRoot, name))
}

await mkdir(join(outRoot, `third_party/licenses`), { recursive: true })
for (const name of await readdir(join(pluginRoot, `third_party/licenses`)))
  await cp(join(pluginRoot, `third_party/licenses`, name), join(outRoot, `third_party/licenses`, name))

// 公开仓自己的 package.json / 锁文件 / tsconfig / 工作流是静态文件，在 apps/obsidian/public/ 里维护
await cp(join(pluginRoot, `public/package.json`), join(outRoot, `package.json`))
await cp(join(pluginRoot, `public/package-lock.json`), join(outRoot, `package-lock.json`))
await cp(join(pluginRoot, `public/tsconfig.json`), join(outRoot, `tsconfig.json`))
await cp(join(pluginRoot, `public/gitignore`), join(outRoot, `.gitignore`))
await mkdir(join(outRoot, `.github/workflows`), { recursive: true })
await cp(join(pluginRoot, `public/release.yml`), join(outRoot, `.github/workflows/release.yml`))

// 公开仓 README 去掉 monorepo 专属说明里对私有仓路径的依赖，保留构建命令
const readme = await readFile(join(outRoot, `README.md`), `utf8`)
await writeFile(join(outRoot, `README.md`), `${readme.trim()}\n\n## Public repository\n\n[shovyai/obsidian-mobi](https://github.com/shovyai/obsidian-mobi) distributes Mobi Editor for Obsidian. Its bundled editor is the fully offline Mobi v5.0.0, built from the open-source [shovyai/mobi-editor](https://github.com/shovyai/mobi-editor) repository. Each plugin release carries the editor in a separate \`mobi-offline.bin\` asset. The plugin verifies the archive against the SHA-256 recorded in \`main.js\` before starting the editor locally.\n`)

process.stdout.write(`3/3 完成\n`)
process.stdout.write(`公开目录：${outRoot}\n`)
process.stdout.write(`正式发布文件只由公开仓库的 release.yml 在 CI 里从源码构建并认证，这里不产出。\n`)
