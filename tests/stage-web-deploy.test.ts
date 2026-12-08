import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stageWebDeploy } from '../scripts/stage-web-deploy.mjs'

describe(`部署临时资源目录`, () => {
  it.each([1, 2])(`v%s 分离 static、guide 和入口，v1 日期归一只影响副本`, (version) => {
    const root = mkdtempSync(resolve(tmpdir(), `mobi-stage-`))
    const source = resolve(root, `dist`)
    const stage = resolve(root, `stage`)
    try {
      const files = [`index.html`, `guide/table/index.html`, `sitemap.xml`, `static/js/index-abcd.js`, `static/mathjax/loader.js`, `legacy/example-version/index.html`, `legacy/example-version/assets/old.js`]
      for (const file of files) {
        mkdirSync(resolve(source, file, `..`), { recursive: true })
        writeFileSync(resolve(source, file), file)
      }
      const originalDate = statSync(resolve(source, `static/js/index-abcd.js`)).mtimeMs
      stageWebDeploy(source, stage, version)
      const resourceFiles = statSync(resolve(stage, `resources`))
      expect(resourceFiles.isDirectory()).toBe(true)
      for (const file of [`index.html`, `guide`, `static`, `legacy/example-version/index.html`])
        expect(() => statSync(resolve(stage, `resources`, file))).toThrow()
      for (const file of [`sitemap.xml`, `legacy/example-version/assets/old.js`])
        expect(readFileSync(resolve(stage, `resources`, file), `utf8`)).toBe(file)
      expect(statSync(resolve(source, `static/js/index-abcd.js`)).mtimeMs).toBe(originalDate)
      if (version === 1)
        expect(statSync(resolve(stage, `static/js/index-abcd.js`)).mtimeMs).toBe(0)
      expect(readFileSync(resolve(stage, `static/mathjax/loader.js`), `utf8`)).toBe(`static/mathjax/loader.js`)
    }
    finally { rmSync(root, { recursive: true, force: true }) }
  })
})
