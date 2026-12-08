import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { buildGuide } from '../scripts/build-guide.mjs'

function fixture(check: (root: string, build: (gitCommand?: string) => Document) => void) {
  const root = mkdtempSync(resolve(tmpdir(), `mobi-lastmod-`))
  const sourceDir = resolve(root, `apps/web/content/guide`)
  const outDir = resolve(root, `dist`)
  const log = vi.spyOn(console, `warn`).mockImplementation(() => {})
  try {
    mkdirSync(sourceDir, { recursive: true })
    mkdirSync(resolve(root, `apps/web/src`))
    writeFileSync(resolve(root, `apps/web/index.html`), `editor`)
    writeFileSync(resolve(root, `apps/web/src/main.ts`), `editor`)
    writeFileSync(resolve(sourceDir, `article.md`), `---\ntitle: 教程\ndescription: 检查教程日期来自提交记录。\n---\n正文`)
    const build = (gitCommand = `git`) => {
      buildGuide({ sourceDir, outDir, repoRoot: root, gitCommand, siteUrl: `https://example.com/` })
      return new DOMParser().parseFromString(readFileSync(resolve(outDir, `sitemap.xml`), `utf8`), `application/xml`)
    }
    check(root, build)
  }
  finally {
    log.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
}

function dates(doc: Document) {
  return [...doc.querySelectorAll(`url`)].map(node => node.querySelector(`lastmod`)?.textContent)
}

function commit(root: string, date: string) {
  execFileSync(`git`, [`add`, `apps`], { cwd: root })
  execFileSync(`git`, [`-c`, `user.name=Fixture`, `-c`, `user.email=fixture@example.com`, `commit`, `-m`, `fixture`], {
    cwd: root,
    env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` },
    stdio: `pipe`,
  })
}

describe(`sitemap 提交日期`, () => {
  it(`已提交教程使用提交日期，首页取 HTML 与 src 的较新日期`, () => fixture((root, build) => {
    execFileSync(`git`, [`init`, `--quiet`], { cwd: root })
    commit(root, `2022-01-02`)
    writeFileSync(resolve(root, `apps/web/src/main.ts`), `updated`)
    commit(root, `2023-02-03`)
    expect(dates(build())).toEqual([`2023-02-03`, `2022-01-02`, `2022-01-02`])
    writeFileSync(resolve(root, `apps/web/index.html`), `updated`)
    commit(root, `2024-03-04`)
    expect(dates(build())[0]).toBe(`2024-03-04`)
  }))

  it.each([`git`, `mobi-git-executable-does-not-exist`])(`%s 环境下未提交文件回退 mtime，构建成功且汇总提示`, gitCommand => fixture((root, build) => {
    if (gitCommand === `git`)
      execFileSync(`git`, [`init`, `--quiet`], { cwd: root })
    const file = resolve(root, `apps/web/content/guide/article.md`)
    utimesSync(file, new Date(`2020-05-06T12:00:00Z`), new Date(`2020-05-06T12:00:00Z`))
    expect(dates(build(gitCommand)).slice(1)).toEqual([`2020-05-06`, `2020-05-06`])
    expect(console.warn).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`apps/web/content/guide/article.md`))
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`mtime`))
  }))

  it(`非 Git 仓库仍可构建`, () => fixture((_root, build) => {
    expect(dates(build())).toHaveLength(3)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`mtime`))
  }))
})
