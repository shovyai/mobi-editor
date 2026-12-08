// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, `../apps/obsidian`)
const read = (path: string) => readFileSync(join(root, path), `utf8`)
const json = (path: string) => JSON.parse(read(path)) as Record<string, any>

describe(`插件发布配置`, () => {
  const manifest = json(`manifest.json`)

  it(`版本号在 manifest、两份 package.json、锁文件、versions.json 里一致，标签不带 v`, () => {
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(json(`package.json`).version).toBe(manifest.version)
    expect(json(`public/package.json`).version).toBe(manifest.version)
    const lock = json(`public/package-lock.json`)
    expect(lock.version).toBe(manifest.version)
    expect(lock.packages[``].version).toBe(manifest.version)
    expect(json(`versions.json`)[manifest.version]).toBe(manifest.minAppVersion)
  })

  it(`minAppVersion 保持 1.7.2`, () => {
    expect(manifest.minAppVersion).toBe(`1.7.2`)
  })

  it(`公开仓锁文件覆盖 package.json 里的全部依赖`, () => {
    const lockRoot = json(`public/package-lock.json`).packages[``]
    expect(lockRoot.devDependencies).toEqual(json(`public/package.json`).devDependencies)
  })

  const workflow = read(`public/release.yml`)

  it(`工作流：只在不带 v 的版本标签上触发，npm ci，三个必需文件加离线包都做来源认证`, () => {
    expect(workflow).toContain(`'[0-9]+.[0-9]+.[0-9]+'`)
    expect(workflow).toContain(`npm ci`)
    expect(workflow).toContain(`actions/attest-build-provenance@`)
    for (const file of [`main.js`, `manifest.json`, `styles.css`, `mobi-offline.bin`])
      expect(workflow).toMatch(new RegExp(`subject-path: \\|[\\s\\S]*dist/mobi/${file.replace(`.`, `\\.`)}`))
    expect(workflow).toContain(`id-token: write`)
    expect(workflow).toContain(`attestations: write`)
    expect(workflow).toContain(`gh release upload`)
  })

  it(`工作流：第三方 action 都钉到提交 SHA`, () => {
    const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map(match => match[1])
    expect(uses.length).toBeGreaterThan(0)
    for (const ref of uses)
      expect(ref).toMatch(/@[0-9a-f]{40}$/)
  })

  it(`工作流：main.js 超过 5 MB 就失败`, () => {
    expect(workflow).toContain(`5242880`)
  })
})
