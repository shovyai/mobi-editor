import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL(`../`, import.meta.url))
const { version } = JSON.parse(readFileSync(resolve(root, `package.json`), `utf8`))

execFileSync(`pnpm`, [`--filter`, `@mobi/web`, `build`], {
  cwd: root,
  stdio: `inherit`,
  env: {
    ...process.env,
    VITE_APP_BASE_PATH: `./`,
    VITE_ASSET_LIBRARY_ENABLED: `false`,
    VITE_WECHAT_DRAFT_ENABLED: `false`,
    VITE_LEGAL_ENABLED: `false`,
    VITE_TELEMETRY_ENDPOINT: ``,
    VITE_ICP_NUMBER: ``,
    VITE_SITE_URL: ``,
    VITE_MP_PROXY_ORIGIN: ``,
  },
})

const releases = resolve(root, `dist-releases`)
mkdirSync(releases, { recursive: true })
const ignore = resolve(releases, `.gitignore`)
if (!existsSync(ignore))
  writeFileSync(ignore, `*\n`, { flag: `wx` })

const staging = mkdtempSync(resolve(releases, `.static-`))
const archive = `mobi-web-static-v${version}.zip`
try {
  const source = resolve(root, `apps/web/dist`)
  const dist = resolve(staging, `dist`)
  const excluded = new Set([`legacy`, `licenses`, `_redirects`])
  cpSync(source, dist, {
    recursive: true,
    filter: path => !excluded.has(relative(source, path)),
  })
  for (const file of [`LICENSE`, `THIRD_PARTY_NOTICES.md`, `third_party/licenses`])
    cpSync(resolve(root, file), resolve(dist, file), { recursive: true })
  writeFileSync(resolve(staging, `README.txt`), `墨笔 ${version} · 纯静态版

将 dist/ 内的文件部署到静态网站，或在 dist/ 目录运行：
  python3 -m http.server 8000 --bind 127.0.0.1
然后打开 http://127.0.0.1:8000/ 。

稿件保存在当前浏览器中。可在「设置 → 功能开关」调整功能。
源码（AGPL-3.0-or-later）：https://github.com/shovyai/mobi-editor
`)
  execFileSync(`zip`, [`-q`, `-r`, archive, `dist`, `README.txt`], { cwd: staging, stdio: `inherit` })
  const target = resolve(releases, archive)
  renameSync(resolve(staging, archive), target)
  console.log(`dist-releases/${archive} (${statSync(target).size} bytes)`)
}
finally {
  rmSync(staging, { recursive: true, force: true })
}
