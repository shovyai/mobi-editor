import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), `utf8`)
const view = read(`apps/web/src/views/DraftsView.vue`)

// 真机入口：手机顶栏「‹」→ 稿子抽屉 →「全部 N 篇 →」/「最近删除」才会把 step 切到 drafts，
// 进的就是这个页面。固定 w-60 的侧栏不收起时，375 宽的内容栏被挤成一列。
describe(`手机稿子 / 素材页：侧栏收起`, () => {
  it(`手机端不渲染固定宽度的侧栏，换成横向分类条；桌面端换成 DraftsNav 导航面板（v-else 分支）`, () => {
    expect(view).not.toMatch(/<aside/u)
    expect(view).toMatch(/<div v-if="isMobile"[^>]*>\s*<nav[^>]*class="mobile-drafts-nav[^"]*"[^>]*aria-label="稿子分类"/u)
    expect(view).toMatch(/<div v-else class="drafts-desk"[^>]*>[\s\S]*<DraftsNav/u)
  })

  it(`外层容器手机端竖排（分类条在上，内容在下），桌面端才左右分栏`, () => {
    expect(view).toMatch(/class="flex min-h-0 flex-1 flex-col bg-mobi-bg md:flex-row"/u)
  })

  it(`横向分类条覆盖全部稿子、收藏、文件夹、素材三项、最近删除`, () => {
    expect(view).toContain(`mobileSections`)
    expect(view).toMatch(/全部稿子 \$\{mine\.value\.length\}/u)
    expect(view).toMatch(/收藏 \$\{favorites\.value\.length\}/u)
    expect(view).toContain(`pickFolder(folder.id)`)
    expect(view).toContain(`我的图片`)
    expect(view).toContain(`组件库`)
    expect(view).toMatch(/最近删除 \$\{trashed\.value\.length\}/u)
  })

  it(`isMobile 从 UI store 取`, () => {
    expect(view).toMatch(/const \{ draftsQuery: query, draftsSection: section, libraryPage, isMobile \} = storeToRefs\(uiStore\)/u)
  })
})

// 标题行「稿子」挤在一行导入/打开文件夹/排序提示，按钮文字折行；
// 分类条胶囊 h-11（44px），超过控件三档（32/40/48）；内容区 px-8（32px）两侧，手机可用宽度偏小。
describe(`手机稿子页：标题行、提示条、分类条、内容边距`, () => {
  it(`标题行手机端竖排（大标题单独一行），桌面端才和操作同行`, () => {
    expect(view).toMatch(/class="mb-6 flex flex-col gap-3 md:flex-row md:items-baseline md:justify-between"/u)
  })

  it(`导入 Markdown / 打开文件夹按钮的文字手机端隐藏，只留图标，且有 aria-label 兜底`, () => {
    expect(view).toMatch(/aria-label="导入 Markdown"[\s\S]{0,260}导入 Markdown/u)
    expect(view).toMatch(/aria-label="打开文件夹"[\s\S]{0,260}打开文件夹/u)
    expect(view).toMatch(/<MobiIcon :icon="Upload"[^/]*\/>\s*<span class="hidden md:inline">导入 Markdown<\/span>/u)
    expect(view).toMatch(/<MobiIcon :icon="FolderOpen"[^/]*\/>\s*<span class="hidden md:inline">打开文件夹<\/span>/u)
  })

  it(`提示条手机端竖排（文字占满一行，按钮在下一行），桌面端才左右分布`, () => {
    expect(view).toMatch(/flex flex-col gap-3 rounded-xl bg-mobi-caution-soft px-4 py-3 text-base text-mobi-caution md:flex-row md:items-center md:justify-between/u)
  })

  it(`分类条胶囊高度收到 40（三档控件之一），不再是 44`, () => {
    expect(view).not.toMatch(/mobile-drafts-nav[\s\S]*?h-11/u)
    expect(view).toMatch(/inline-flex h-10 shrink-0 items-center/u)
  })

  it(`稿子列表和素材分区的内容区左右边距手机端收到 16（px-4），桌面端维持 32（px-8）不变`, () => {
    expect(view).toMatch(/class="min-w-0 flex-1 overflow-y-auto px-4 pb-16 pt-10 md:px-8"/u)
    expect(view).toMatch(/class="mx-auto h-full max-w-\[880px\] px-4 pt-8 md:px-8"/u)
  })
})
