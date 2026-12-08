import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`第 2 批集成约束`, () => {
  it(`根测试脚本包含 API 测试`, () => {
    const scripts = JSON.parse(source(`package.json`)).scripts
    expect(scripts.test).toBe(`vitest run && pnpm --filter @mobi/api test`)
  })

  it(`grok 的 API 挂钩位于后台任务之前`, () => {
    const app = source(`apps/api/src/app.ts`)
    expect(app).toMatch(/\/\/ Grok: wechat-draft hook goes here\s+if \(deps\.startJobs\)/)
  })

  it(`迁移循环只使用临时内嵌数据库`, () => {
    const migrationTest = source(`apps/api/src/cli/migrate-test.ts`)
    expect(migrationTest).toContain(`new PGlite()`)
    expect(migrationTest).not.toContain(`MOBI_TEST_DATABASE_URL`)
    expect(migrationTest).not.toContain(`create database`)
  })
})
