// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const script = 'scripts/export-public-repo.mjs'
const source = resolve(script)
let workspace: string
let repo: string
let out: string

function git(...args: string[]) {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' })
  expect(result.status, result.stderr).toBe(0)
}

function fixture(path: string, text: string) {
  const file = join(repo, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

function run(...args: string[]) {
  return spawnSync(process.execPath, [join(repo, script), '--out', out, ...args], {
    encoding: 'utf8',
    env: { ...process.env, MOBI_EXPORT_BLOCKLIST: '' },
  })
}

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'mobi-export-test-'))
  repo = join(workspace, 'source')
  out = join(workspace, 'public')
  mkdirSync(join(repo, 'scripts'), { recursive: true })
  copyFileSync(source, join(repo, script))
  git('init', '-q')
})

afterEach(() => rmSync(workspace, { recursive: true, force: true }))

describe('public snapshot export', () => {
  it('excludes tracked review materials and untracked local drafts', () => {
    const review = ['docs', 'block-library-new', 'preview.html'].join('/')
    const acceptance = 'docs/layout-acceptance-test.md'
    const legacy = 'apps/web/public/legacy/index.html'
    const draft = 'docs/miniprogram-design.md'
    for (const path of [review, acceptance, legacy, draft])
      fixture(path, 'excluded')
    fixture('docs/public.md', 'public')
    git('add', '--', script, review, acceptance, legacy)

    const result = run('--include-untracked')

    expect(result.status, result.stderr).toBe(0)
    expect(existsSync(join(out, script))).toBe(true)
    expect(existsSync(join(out, 'docs/public.md'))).toBe(true)
    for (const path of [review, acceptance, legacy, draft])
      expect(existsSync(join(out, path))).toBe(false)
  })

  it('rejects generic private patterns and optional local blocklist values', () => {
    const blocklist = join(workspace, 'blocklist.txt')
    writeFileSync(blocklist, 'test-private.example.com\n')
    fixture('custom.txt', 'https://TEST-PRIVATE.example.com')
    fixture('host.txt', ['https://fixture.worker', 's.dev'].join(''))
    git('add', '--', script, 'custom.txt', 'host.txt')

    const result = run('--blocklist-file', blocklist)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('custom.txt (private identifier)')
    expect(result.stderr).toContain('host.txt (Workers deployment)')
    expect(result.stderr).not.toContain('test-private.example.com')
    expect(existsSync(out)).toBe(false)
  })
})
