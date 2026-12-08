// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = join(__dirname, `../apps/obsidian/src`)

describe(`插件源码不直接访问文件系统`, () => {
  for (const name of readdirSync(srcDir).filter(file => file.endsWith(`.ts`))) {
    it(`${name} 不引用 fs / FileSystemAdapter`, () => {
      const text = readFileSync(join(srcDir, name), `utf8`)
      expect(text).not.toMatch(/from ['`"](node:)?fs(\/promises)?['`"]/)
      expect(text).not.toMatch(/require\(['`"](node:)?fs/)
      expect(text).not.toContain(`FileSystemAdapter`)
      expect(text).not.toContain(`getBasePath`)
    })
  }
})
