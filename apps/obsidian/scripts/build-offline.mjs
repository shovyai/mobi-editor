import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packOfflineDirectory } from './offline-archive.mjs'
import { isPrunable, pruneOfflineHtml } from './offline-prune.mjs'

const here = fileURLToPath(new URL(`./`, import.meta.url))
const repoRoot = join(here, `../../../`)
const webDir = join(repoRoot, `apps/web`)
const archiveOut = join(here, `../assets/mobi-offline.bin`)

const endpoint = (process.env.MOBI_TELEMETRY_ENDPOINT ?? ``).trim()
if (!endpoint)
  process.stdout.write(`警告：没有设置 MOBI_TELEMETRY_ENDPOINT，这个离线包不带匿名统计\n`)

const scratch = await mkdtemp(join(tmpdir(), `mobi-offline-`))
const webBuild = join(scratch, `apps/web`)
const work = join(scratch, `dist`)
try {
  // Vite and the web config both load environment files. Stage only build inputs,
  // keeping local config and generated Vue declarations out of the source tree.
  await mkdir(webBuild, { recursive: true })
  for (const name of [`package.json`, `CHANGELOG.md`])
    await cp(join(repoRoot, name), join(scratch, name))
  for (const name of [`packages`, `scripts`, `node_modules`])
    await symlink(join(repoRoot, name), join(scratch, name), `junction`)
  await symlink(join(webDir, `node_modules`), join(webBuild, `node_modules`), `junction`)
  for (const name of [`src`, `public`, `plugins`, `index.html`, `package.json`, `vite.config.ts`, `postcss.config.js`, `tailwind.config.cjs`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`]) {
    await cp(join(webDir, name), join(webBuild, name), {
      recursive: true,
      filter: path => !/^\.env(?:\.|$)/.test(basename(path)),
    })
  }
  // The Vue footer also links to the website guide, independently of index.html.
  await writeFile(join(webBuild, `src/components/editor/LegalFooter.vue`), `<template><slot /></template>\n`)
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith(`VITE_`)))
  execFileSync(process.execPath, [join(webDir, `node_modules/vite/bin/vite.js`), `build`, `--base`, `./`, `--outDir`, work, `--emptyOutDir`], {
    cwd: webBuild,
    stdio: `inherit`,
    env: { ...env, MOBI_OFFLINE_EMBED: `1`, VITE_TELEMETRY_ENDPOINT: endpoint },
  })

  for (const name of await readdir(work, { recursive: true })) {
    if (isPrunable(name.split(`\\`).join(`/`)))
      await rm(join(work, name), { recursive: true, force: true })
  }
  const index = join(work, `index.html`)
  await writeFile(index, pruneOfflineHtml(await readFile(index, `utf8`)))
  await writeFile(join(work, `config.js`), `window.__MOBI_CONFIG__ = {}\n`)
  await cp(join(here, `../THIRD_PARTY_NOTICES.md`), join(work, `THIRD_PARTY_NOTICES.md`))
  await cp(join(here, `../third_party`), join(work, `third_party`), { recursive: true })

  const rootPackage = JSON.parse(await readFile(join(repoRoot, `package.json`), `utf8`))
  const commit = execFileSync(`git`, [`rev-parse`, `--short`, `HEAD`], { cwd: repoRoot, encoding: `utf8` }).trim()
  const dirty = execFileSync(`git`, [`status`, `--porcelain`, `--untracked-files=no`], { cwd: repoRoot, encoding: `utf8` }).trim() !== ``
  await writeFile(join(work, `VERSION.json`), `${JSON.stringify({
    appVersion: rootPackage.version,
    builtAt: new Date().toISOString(),
    commit,
    dirty,
    telemetry: endpoint !== ``,
  }, null, 2)}\n`)

  const packed = await packOfflineDirectory(work, archiveOut)
  process.stdout.write(`离线归档已写入：${archiveOut}（${packed.fileCount} 个文件，${packed.bytes} 字节）\n`)
}
finally {
  await rm(scratch, { recursive: true, force: true })
}
