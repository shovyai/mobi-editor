import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), 'utf8')
}

function walkSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory())
      return walkSourceFiles(full)
    return /\.(?:vue|ts|js)$/.test(name) ? [full] : []
  })
}

function asSubGuardWindow(src: string, label: string) {
  const index = src.indexOf(label)
  if (index < 0)
    return ``
  return src.slice(Math.max(0, index - 220), index)
}

const LEGACY_POSTS_LABEL = `内容` + `管理`

describe(`顶栏菜单收敛`, () => {
  it(`桌面与移动菜单都不再提供下载桌面版`, () => {
    const header = readSource(`apps/web/src/components/shell/AppHeader.vue`)
    const menu = readSource(`apps/web/src/components/shell/MoreMenu.vue`)
    expect(menu).not.toContain(`下载桌面版`)

    expect(header).not.toContain(`下载桌面版`)
    expect(header).not.toContain(`openDesktopDownload`)
    expect(header).not.toContain(`MonitorDown`)
    expect(header).not.toContain(`isDesktopRuntime`)
  })

  it(`文件菜单桌面不含文件夹操作与稿子旧称，asSub 含打开文件夹和稿子`, () => {
    const file = readSource(`apps/web/src/components/editor/editor-header/FileDropdown.vue`)

    expect(file).not.toContain(LEGACY_POSTS_LABEL)
    expect(file).not.toContain(`新建子文件夹`)
    expect(file).not.toContain(`归档这篇`)
    expect(file).not.toContain(`移动到…`)
    expect(file).not.toContain(`删除子文件夹`)
    expect(file).toContain(`导入 Markdown`)
    expect(file).toContain(`复制为…`)
    expect(file).toContain(`导出`)
    expect(file.split(`导入 Markdown`)).toHaveLength(2)

    expect(file).toContain(`打开文件夹`)
    expect(file).toContain(`稿子`)
    expect(asSubGuardWindow(file, `打开文件夹`)).toMatch(/asSub/)
    expect(asSubGuardWindow(file, `稿子`)).toMatch(/asSub/)
  })

  it(`编辑菜单桌面不含换样子，asSub 含换样子`, () => {
    const edit = readSource(`apps/web/src/components/editor/editor-header/EditDropdown.vue`)

    expect(edit).toContain(`换样子`)
    expect(edit.split(`换样子`)).toHaveLength(2)
    expect(asSubGuardWindow(edit, `换样子`)).toMatch(/asSub/)
  })

  it(`设置菜单桌面不含新建号和切号，asSub 含新建号不含切号`, () => {
    const settings = readSource(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)

    expect(settings).toContain(`图床配置`)
    expect(settings).not.toContain(`切号`)
    expect(settings).toContain(`新建号`)
    expect(asSubGuardWindow(settings, `新建号`)).toMatch(/asSub/)
  })

  it(`网页源码不再出现稿子旧称`, () => {
    const files = walkSourceFiles(resolve(process.cwd(), 'apps/web/src'))
    const hits = files.filter(path => readFileSync(path, 'utf8').includes(LEGACY_POSTS_LABEL))
    expect(hits).toEqual([])
  })
})
