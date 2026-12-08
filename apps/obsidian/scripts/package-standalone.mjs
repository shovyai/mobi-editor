import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pluginRoot = fileURLToPath(new URL(`../`, import.meta.url))
const releases = join(pluginRoot, `../../dist-releases`)
const { version } = JSON.parse(await readFile(join(pluginRoot, `manifest.json`), `utf8`))
const filename = `mobi-obsidian-plugin-v${version}.zip`
const pack = `mobi-offline.bin`
const builtFiles = [`main.js`, `manifest.json`, `styles.css`]
const entries = [...builtFiles, pack, `README.md`, `LICENSE`].map(name => `mobi/${name}`)

for (const script of [`build-offline.mjs`, `build.mjs`]) {
  execFileSync(process.execPath, [join(pluginRoot, `scripts`, script)], {
    cwd: pluginRoot,
    stdio: `inherit`,
    env: { ...process.env, MOBI_OBSIDIAN_RELEASE: `1`, MOBI_TELEMETRY_ENDPOINT: `` },
  })
}

await mkdir(releases, { recursive: true })
const staging = await mkdtemp(join(releases, `.obsidian-`))
try {
  await mkdir(join(staging, `mobi`))
  for (const name of builtFiles)
    await copyFile(join(pluginRoot, `dist/mobi`, name), join(staging, `mobi`, name))
  await copyFile(join(pluginRoot, `assets`, pack), join(staging, `mobi`, pack))
  for (const name of [`README.md`, `LICENSE`])
    await copyFile(join(pluginRoot, name), join(staging, `mobi`, name))

  const zipPath = join(staging, filename)
  execFileSync(`zip`, [`-q`, `-X`, zipPath, ...entries], { cwd: staging, stdio: `inherit` })
  const extracted = join(staging, `extracted`)
  execFileSync(`unzip`, [`-q`, zipPath, `-d`, extracted], { stdio: `inherit` })

  const bytes = await readFile(join(extracted, `mobi`, pack))
  const sha256 = createHash(`sha256`).update(bytes).digest(`hex`)
  const main = await readFile(join(extracted, `mobi/main.js`), `utf8`)
  // esbuild replaces the constants and may leave the folded typeof guards.
  const compiled = /var EXPECTED_OFFLINE_PACK = \{\s*sha256: (?:true \? )?"([a-f0-9]{64})"(?: : ``)?,\s*size: (?:true \? )?(\d+)(?: : 0)?\s*\}/.exec(main)
  if (!compiled || compiled[1] !== sha256 || Number(compiled[2]) !== bytes.length)
    throw new Error(`ZIP 内的离线包与 main.js 中的 SHA-256 或大小不一致`)

  for (const entry of entries)
    process.stdout.write(`${(await stat(join(extracted, entry))).size} bytes  ${entry}\n`)
  process.stdout.write(`SHA-256 ${sha256} (${bytes.length} bytes) matches main.js\n`)
  const target = join(releases, filename)
  await rename(zipPath, target)
  process.stdout.write(`${target} (${(await stat(target)).size} bytes)\n`)
}
finally {
  await rm(staging, { recursive: true, force: true })
}
