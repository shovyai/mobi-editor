import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { paperChar, paperTint, trashUrgency } from '@/utils/draft-paper'

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

const header = read(`apps/web/src/components/shell/AppHeader.vue`)
const view = read(`apps/web/src/views/DraftsView.vue`)
const nav = read(`apps/web/src/components/drafts/DraftsNav.vue`)
const row = read(`apps/web/src/components/drafts/DraftRow.vue`)
const empty = read(`apps/web/src/components/drafts/DraftsEmpty.vue`)

/** 稿子页顶栏：从 v-if="step === 'drafts'" 到下一个 <header v-else */
const draftsHeader = header.slice(header.indexOf(`<header v-if="step === 'drafts'"`), header.indexOf(`<header v-else`))
/** DraftsView 的桌面分支：手机分支之后的 v-else 块 */
const desktopView = view.slice(view.indexOf(`<!-- desktop -->`), view.indexOf(`</template>\n\n<style`))
const mobileView = view.slice(view.indexOf(`<template>`), view.indexOf(`<div v-else class="drafts-desk"`))

/** 取出一条 CSS 规则的声明块；找不到就让用例失败 */
function rule(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, `\\$&`)
  const match = source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, `u`))
  expect(match, selector).not.toBeNull()
  return match![1]
}

describe(`稿子缩略块的纯函数`, () => {
  it(`paperTint：同一个 id 永远是同一种颜色，且只会是五色之一`, () => {
    const tints = new Set([`sand`, `peri`, `mint`, `butter`, `blush`])
    for (const id of [`a`, `post-1`, `0c5f6c8e-2b7f-4c1e-9d3a-aaaaaaaaaaaa`, ``]) {
      expect(paperTint(id)).toBe(paperTint(id))
      expect(tints.has(paperTint(id))).toBe(true)
    }
  })

  it(`paperTint：200 个伪随机 id 里每种颜色至少出现 20 次`, () => {
    const counts: Record<string, number> = { sand: 0, peri: 0, mint: 0, butter: 0, blush: 0 }
    // 固定种子的伪随机 id，结果可复现
    let seed = 20261016
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed.toString(36)
    }
    for (let i = 0; i < 200; i++)
      counts[paperTint(`${next()}-${i}-${next()}`)]++
    for (const [tint, count] of Object.entries(counts))
      expect(count, tint).toBeGreaterThanOrEqual(20)
  })

  it(`paperChar：取标题第一个非空白字符，不拆 emoji，空标题是「未」`, () => {
    expect(paperChar(`周报`)).toBe(`周`)
    expect(paperChar(`  \n\t 读书笔记`)).toBe(`读`)
    expect(paperChar(`📝 今日`)).toBe(`📝`)
    expect(paperChar(`Hello`)).toBe(`H`)
    expect(paperChar(``)).toBe(`未`)
    expect(paperChar(`   \n `)).toBe(`未`)
  })

  it(`trashUrgency：还剩 3 天及以内是 urgent`, () => {
    expect(trashUrgency(0)).toBe(`urgent`)
    expect(trashUrgency(3)).toBe(`urgent`)
    expect(trashUrgency(4)).toBe(`normal`)
    expect(trashUrgency(30)).toBe(`normal`)
  })
})

describe(`顶栏：稿子页的「稿子 / 素材」模式`, () => {
  it(`左侧是返回、logo 和「稿子」「素材」两张 lib-chip，不再有文字「墨 笔」`, () => {
    expect(draftsHeader).toContain(`class="drafts-back"`)
    expect(draftsHeader).toContain(`class="logo-mark"`)
    expect(draftsHeader.match(/class="lib-chip"/gu)?.length).toBe(2)
    expect(draftsHeader).not.toContain(`墨 笔`)
    expect(draftsHeader).not.toContain(`font-serif-cn`)
  })

  it(`三列网格，搜索框居中；高 64、左右内边距 20`, () => {
    expect(draftsHeader).toMatch(/<header v-if="step === 'drafts'" class="hidden h-16 grid-cols-\[minmax\(0,1fr\)_auto_minmax\(0,1fr\)\] items-center gap-3 bg-mobi-desk px-5 md:grid"/u)
  })

  it(`当前模式那张带 aria-current="page" 和朱砂描边类，稿子页里的「稿子」没有下拉箭头`, () => {
    expect(draftsHeader).toContain(`:aria-current="assetsPageOpen ? undefined : 'page'"`)
    expect(draftsHeader).toContain(`:aria-current="assetsPageOpen ? 'page' : undefined"`)
    expect(draftsHeader).toContain(`is-current`)
    expect(draftsHeader).not.toContain(`lib-chip__caret`)
    const body = rule(header, `.lib-chip.is-current`)
    expect(body).toContain(`var(--mobi-elev-soft)`)
    expect(body).toContain(`0 0 0 1.5px var(--mobi-primary)`)
  })

  it(`点「稿子」在素材模式下回到 all，点「素材」在稿子模式下打开素材页，点当前这张不做事`, () => {
    expect(header).toMatch(/function showDraftsMode\(\)\s*\{\s*if \(assetsPageOpen\.value\)\s*draftsSection\.value = `all`/u)
    expect(header).toMatch(/function showAssetsMode\(\)\s*\{\s*if \(!assetsPageOpen\.value\)\s*uiStore\.openAssetsPage\(\)/u)
    expect(draftsHeader).toContain(`@click="showDraftsMode"`)
    expect(draftsHeader).toContain(`@click="showAssetsMode"`)
  })

  it(`两张卡片窄桌面只留图标（文字 hidden xl:inline）`, () => {
    expect(draftsHeader).toContain(`<span class="hidden xl:inline">稿子</span>`)
    expect(draftsHeader).toContain(`<span class="hidden xl:inline">素材</span>`)
  })

  it(`搜索框只在稿子模式渲染；素材模式中间留空`, () => {
    expect(draftsHeader).toContain(`<label v-if="!assetsPageOpen" class="drafts-search">`)
    expect(draftsHeader).toContain(`v-model="draftsQuery"`)
    expect(draftsHeader).toContain(`placeholder="搜稿子的标题和正文"`)
    expect(draftsHeader).toContain(`<kbd>⌘K</kbd>`)
    expect(draftsHeader).toContain(`<span v-else />`)
  })

  it(`搜索框：面板底 + 柔和阴影 + ctl 圆角，高 36，宽 380，窄桌面 220`, () => {
    const body = rule(header, `.drafts-search`)
    expect(body).toContain(`height: 36px`)
    expect(body).toContain(`width: 380px`)
    expect(body).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(body).toContain(`background: var(--mobi-surface)`)
    expect(body).toContain(`box-shadow: var(--mobi-elev-soft)`)
    expect(header).toMatch(/@media \(width < 1280px\)\s*\{\s*\.drafts-search\s*\{\s*width: 220px/u)
  })

  it(`右侧是 HeaderUtilities 和唯一的朱砂主按钮「新建稿子」`, () => {
    expect(draftsHeader).toContain(`<HeaderUtilities v-if="!isMobile" />`)
    expect(draftsHeader).toContain(`<Button type="button" size="md" @click="createDraft">`)
  })

  it(`⌘K 只在稿子模式生效；素材模式不 preventDefault`, () => {
    expect(header).toMatch(/event\.key\.toLowerCase\(\) === `k` && step\.value === `drafts` && !assetsPageOpen\.value\) \{\s*event\.preventDefault\(\)/u)
  })

  it(`新建稿子的逻辑抽成 useCreateDraft，顶栏和空状态共用`, () => {
    expect(header).toContain(`useCreateDraft`)
    expect(header).not.toContain(`postStore.addPost(`)
    expect(view).toContain(`useCreateDraft`)
    expect(read(`apps/web/src/composables/useCreateDraft.ts`)).toMatch(/addPost\(`未命名`, null, profileStore\.currentProfileId\)\s*uiStore\.step = `write`/u)
  })
})

describe(`稿子页 DraftsView：桌面两块浮起的面板`, () => {
  it(`手机分支原样保留，桌面是 v-else`, () => {
    expect(mobileView).toContain(`<div v-if="isMobile" class="flex min-h-0 flex-1 flex-col bg-mobi-bg md:flex-row">`)
    expect(mobileView).toContain(`mobile-drafts-nav`)
    expect(view).toContain(`<div v-else class="drafts-desk"`)
    expect(view).toContain(`<!-- desktop -->`)
  })

  it(`桌面栅格 248px 1fr、间距 16、内边距 0 20 20；窄桌面 64px 1fr`, () => {
    const body = rule(view, `.drafts-desk`)
    // 左导航宽度由用户拖手柄调，默认 248
    expect(body).toContain(`grid-template-columns: var(--drafts-nav-w, 248px) 1fr`)
    expect(body).toContain(`gap: 16px`)
    expect(body).toContain(`padding: 0 20px 20px`)
    expect(view).toMatch(/@media \(width < 1280px\)\s*\{\s*\.drafts-desk\s*\{\s*grid-template-columns: 64px 1fr/u)
  })

  it(`内容面板：surface + radius-panel + ambient，内边距 28 36，纵向 flex 行距 18，面板内滚动`, () => {
    const panel = rule(view, `.drafts-panel`)
    for (const decl of [`background: var(--mobi-surface)`, `border-radius: var(--mobi-radius-panel)`, `box-shadow: var(--mobi-elev-ambient)`, `padding: 28px 36px`, `flex-direction: column`, `gap: 18px`, `overflow: hidden`])
      expect(panel).toContain(decl)
    expect(rule(view, `.drafts-scroll`)).toContain(`overflow-y: auto`)
  })

  it(`桌面分支不再有侧栏右边线、「深色 / 浅色」行、分隔线和 880 宽容器`, () => {
    expect(desktopView).not.toContain(`border-r`)
    expect(desktopView).not.toContain(`toggleDark`)
    expect(desktopView).not.toContain(`max-w-[880px]`)
    expect(desktopView).not.toContain(`border-b`)
    expect(desktopView).not.toContain(`Moon`)
    expect(view).not.toContain(`Moon`)
  })

  it(`素材模式仍渲染四个库页面，libraryPage 切换保持`, () => {
    expect(desktopView).toContain(`<MyImagesPage v-if="section === 'images'" />`)
    expect(desktopView).toContain(`<ImageLibraryPage v-if="libraryPage === 'image'" />`)
    expect(desktopView).toContain(`<BlockLibraryPage v-else />`)
    expect(desktopView).toContain(`<ThemeLibraryPage v-else />`)
    expect(view).toContain(`libraryPage.value = \`block\``)
  })

  it(`标题行：宋体 26px 的 heading + N 篇；导入 / 打开文件夹保留逻辑和 aria-label；静态「按最近修改」`, () => {
    expect(desktopView).toContain(`<h1 class="drafts-heading font-serif-cn text-mobi-page">`)
    expect(desktopView).toContain(`{{ headingCount }} 篇`)
    expect(desktopView).toContain(`aria-label="导入 Markdown"`)
    expect(desktopView).toContain(`uiStore.toggleShowImportMdDialog(true)`)
    expect(desktopView).toContain(`aria-label="打开文件夹"`)
    expect(desktopView).toContain(`:disabled="openFolderDisabled"`)
    expect(desktopView).toContain(`:title="folderBlocker || undefined"`)
    expect(desktopView).toContain(`按最近修改`)
    expect(desktopView).toContain(`postStore.emptyTrash()`)
    expect(desktopView).toContain(`<span class="hidden xl:inline">导入 Markdown</span>`)
    expect(desktopView).toContain(`<span class="hidden xl:inline">打开文件夹</span>`)
    expect(rule(view, `.drafts-heading`)).toContain(`font-size: var(--mobi-fs-2xl)`)
    const btn = rule(view, `.drafts-btn`)
    for (const decl of [`height: 32px`, `border-radius: var(--mobi-radius-ctl)`, `background: var(--mobi-field)`, `font-size: var(--mobi-fs-sm)`])
      expect(btn).toContain(decl)
  })

  it(`备份提醒用 butter 色块；最近删除顶部是 sand 提示条；分组标签带数量`, () => {
    const note = rule(view, `.drafts-note`)
    for (const decl of [`background: var(--mobi-tint-butter)`, `color: var(--mobi-tint-butter-ink)`, `border-radius: var(--mobi-radius-card)`, `padding: 10px 16px`])
      expect(note).toContain(decl)
    const sand = rule(view, `.drafts-note--sand`)
    expect(sand).toContain(`var(--mobi-tint-sand)`)
    expect(sand).toContain(`var(--mobi-tint-sand-ink)`)
    expect(desktopView).toContain(`showBanner && section === 'all'`)
    expect(desktopView).toContain(`{{ group.label }} · {{ group.items.length }}`)
    expect(desktopView).toContain(`删掉的稿子留 {{ TRASH_KEEP_DAYS }} 天，之后自动清掉。`)
    expect(rule(view, `.drafts-group`)).not.toMatch(/border/u)
  })

  it(`列表用 DraftRow，空状态用 DraftsEmpty，入场动效复用 v-list-enter 且不随搜索词重播`, () => {
    expect(desktopView).toContain(`<DraftRow`)
    expect(desktopView).toContain(`<DraftsEmpty`)
    expect(desktopView).toContain(`<DraftsNav`)
    expect(desktopView).toContain(`v-list-enter`)
    expect(view).toContain(`import { vListEnter } from '@/components/ai/list-enter'`)
    expect(desktopView).toMatch(/:key="listKey" v-list-enter/u)
    expect(view).toMatch(/const listKey = computed\(\(\) => `\$\{section\.value\}\|\$\{folderId\.value \?\? ``\}`\)/u)
  })

  it(`空状态的种类：最近删除为空 / 有搜索词无结果 / 收藏为空 / 一篇都没有`, () => {
    expect(view).toMatch(/const emptyKind = computed/u)
    expect(desktopView).toContain(`@create="createDraft"`)
    expect(desktopView).toContain("@clear-search=\"query = ``\"")
  })

  it(`离开页面清空搜索词；离开稿子分区时不留下旧的文件夹筛选`, () => {
    expect(view).toMatch(/onUnmounted\(\(\) => \{\s*query\.value = ``/u)
    expect(view).toMatch(/watch\(section, \(next\) => \{\s*if \(next !== `all`\)\s*folderId\.value = null/u)
  })
})

describe(`导航面板 DraftsNav`, () => {
  it(`面板底 + radius-panel + ambient，内边距 16 12，行距 2`, () => {
    const body = rule(nav, `.drafts-nav`)
    for (const decl of [`background: var(--mobi-surface)`, `border-radius: var(--mobi-radius-panel)`, `box-shadow: var(--mobi-elev-ambient)`, `padding: 16px 12px`, `gap: 2px`])
      expect(body).toContain(decl)
  })

  it(`稿子模式：全部稿子 / 收藏 / 文件夹 / 最近删除；素材模式：我的图片 / 组件库 / 主题；没有深浅色行`, () => {
    for (const text of [`全部稿子`, `收藏`, `文件夹`, `最近删除`, `我的图片`, `组件库`, `主题`])
      expect(nav).toContain(text)
    expect(nav).not.toContain(`深色`)
    expect(nav).not.toContain(`toggleDark`)
  })

  it(`素材模式底部的 sand 提示卡只在图片空间开启时出现，纯文字不带链接`, () => {
    expect(nav).toContain(`isAssetLibraryEnabled()`)
    expect(nav).toContain(`v-else-if="assetLibraryEnabled"`)
    expect(nav).toContain(`图片存在墨笔的图片空间。换电脑或清了缓存，用恢复码找回。`)
    const body = rule(nav, `.drafts-nav__hint`)
    for (const decl of [`var(--mobi-tint-sand)`, `var(--mobi-tint-sand-ink)`, `border-radius: var(--mobi-radius-card)`, `padding: 12px 14px`, `font-size: var(--mobi-fs-sm)`])
      expect(body).toContain(decl)
    expect(nav).not.toMatch(/<a[\s>]/u)
  })

  it(`行：高 40、radius-ctl、选中 fill-selected + 600、悬停 fill-press、焦点 2px 朱砂 outline、图标 20`, () => {
    const body = rule(nav, `.nav-row`)
    for (const decl of [`height: 40px`, `border-radius: var(--mobi-radius-ctl)`, `font-size: var(--mobi-fs-md)`, `padding: 0 12px`])
      expect(body).toContain(decl)
    expect(rule(nav, `.nav-row.is-on`)).toContain(`var(--mobi-fill-selected)`)
    expect(rule(nav, `.nav-row.is-on`)).toContain(`font-weight: 600`)
    expect(rule(nav, `.nav-row:hover`)).toContain(`var(--mobi-fill-press)`)
    expect(rule(nav, `.nav-row:focus-visible`)).toContain(`outline: 2px solid var(--mobi-primary)`)
    expect(rule(nav, `.nav-count`)).toContain(`color: var(--mobi-text-tertiary)`)
    expect(rule(nav, `.nav-label`)).toContain(`font-size: var(--mobi-fs-xs)`)
    expect(nav).toContain(`:size="20"`)
  })

  it(`窄桌面：整列收成图标栏，隐藏文字、计数、标签、提示卡；每行带 title 和 aria-label`, () => {
    expect(nav).toContain(`@media (width < 1280px)`)
    expect(nav).toContain(`:title="titleOf(item)"`)
    expect(nav).toContain(`:aria-label="item.label"`)
    expect(nav).toContain(`:title="titleOf(trashItem)"`)
    expect(nav).toContain(`:aria-label="trashItem.label"`)
    const narrow = nav.slice(nav.indexOf(`@media (width < 1280px)`))
    for (const hidden of [`.nav-row__text`, `.nav-count`, `.nav-label`, `.drafts-nav__hint`])
      expect(narrow).toContain(hidden)
    expect(narrow).toContain(`display: none`)
    expect(narrow).toContain(`justify-content: center`)
  })

  it(`当前项带 aria-current，最近删除推到最底部`, () => {
    expect(nav).toContain(`:aria-current="item.active ? 'page' : undefined"`)
    expect(rule(nav, `.drafts-nav__bottom`)).toContain(`margin-top: auto`)
  })
})

describe(`稿子行 DraftRow`, () => {
  it(`栅格 44px 1fr auto 76px，gap 16，内边距 12 16，radius-card，没有分隔线`, () => {
    const body = rule(row, `.d-row`)
    for (const decl of [`display: grid`, `grid-template-columns: 44px 1fr auto 76px`, `gap: 16px`, `padding: 12px 16px`, `border-radius: var(--mobi-radius-card)`])
      expect(body).toContain(decl)
    expect(row).not.toContain(`border-bottom`)
    expect(row).not.toContain(`border-b`)
  })

  it(`纸张缩略块 44×56、圆角 6，五色取自 tint 令牌，首字用宋体，底部两条横线`, () => {
    const body = rule(row, `.d-paper`)
    for (const decl of [`width: 44px`, `height: 56px`, `border-radius: 6px`, `font-family: var(--mobi-font-title)`])
      expect(body).toContain(decl)
    for (const tint of [`mint`, `butter`, `peri`, `blush`, `sand`]) {
      expect(rule(row, `.d-paper--${tint}`)).toContain(`background: var(--mobi-tint-${tint})`)
      expect(rule(row, `.d-paper--${tint}`)).toContain(`color: var(--mobi-tint-${tint}-ink)`)
    }
    expect(row).toContain(`paperTint(`)
    expect(row).toContain(`paperChar(`)
    expect(row).toContain(`.d-paper::after`)
  })

  it(`当前稿子用 1.5px 朱砂描边 + 「正在写」标签；悬停底 sunken；键盘焦点有 outline`, () => {
    expect(rule(row, `.d-row.is-current`)).toContain(`box-shadow: 0 0 0 1.5px var(--mobi-primary)`)
    expect(row).toContain(`正在写`)
    expect(rule(row, `.d-row:hover`)).toContain(`background: var(--mobi-surface-sunken)`)
    expect(rule(row, `.d-row__main:focus-visible::after`)).toContain(`outline: 2px solid var(--mobi-primary)`)
    expect(rule(row, `.d-row__icon:focus-visible`)).toContain(`outline: 2px solid var(--mobi-primary)`)
    const pill = rule(row, `.d-pill`)
    for (const decl of [`height: 20px`, `border-radius: var(--mobi-radius-full)`, `font-size: var(--mobi-fs-xs)`, `font-weight: 500`, `var(--mobi-tint-sand)`, `var(--mobi-tint-sand-ink)`])
      expect(pill).toContain(decl)
  })

  it(`标题区是 button，整行可点；收藏 / 删除的 aria-label 保持现有文案`, () => {
    expect(row).toContain(`<button type="button" class="d-row__main" @click="emit(\`open\`)">`)
    expect(row).toContain(`favorite ? '取消收藏' : '收藏'`)
    expect(row).toContain(`aria-label="删除，进最近删除"`)
    const after = rule(row, `.d-row__main::after`)
    expect(after).toContain(`position: absolute`)
    expect(after).toContain(`inset: 0`)
  })

  it(`操作区默认透明，悬停 / focus-within / 已收藏时显示，过渡走动效令牌，尊重减少动态效果`, () => {
    const body = rule(row, `.d-row__actions`)
    expect(body).toContain(`opacity: 0`)
    expect(body).toContain(`transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard)`)
    expect(row).toContain(`.d-row:hover .d-row__actions`)
    expect(row).toContain(`.d-row__actions:focus-within`)
    expect(rule(row, `.d-row__icon.is-on`)).toContain(`color: var(--mobi-tint-butter-ink)`)
    expect(rule(row, `.d-row__icon`)).toContain(`width: 36px`)
    expect(rule(row, `.d-row__icon`)).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(row).toContain(`prefers-reduced-motion: reduce`)
  })

  it(`最近删除变体：缩略块透明度 0.7，「还剩 N 天 · M 字」，≤3 天用 blush 小标签，恢复 / 彻底删除常显`, () => {
    expect(rule(row, `.is-trash .d-paper`)).toContain(`opacity: 0.7`)
    expect(row).toContain(`还剩 {{ daysLeft }} 天`)
    expect(row).toContain(`trashUrgency(`)
    expect(rule(row, `.d-pill--urgent`)).toContain(`background: var(--mobi-tint-blush)`)
    expect(rule(row, `.d-pill--urgent`)).toContain(`color: var(--mobi-tint-blush-ink)`)
    expect(row).toContain(`恢复`)
    expect(row).toContain(`彻底删除`)
    expect(row).toContain(`text-mobi-danger`)
    expect(row).toContain(`<span class="d-row__actions is-visible">`)
  })
})

describe(`空状态 DraftsEmpty`, () => {
  it(`四种文案`, () => {
    for (const text of [
      `还没有稿子`,
      `写下第一篇，或者导入已有的 Markdown。`,
      `还没有收藏`,
      `鼠标移到稿子上，点星标就会收藏。`,
      `没找到「`,
      `换个关键词，或者清空搜索，看全部稿子。`,
      `没有删掉的稿子`,
      `删掉的稿子会在这里留 ${'$'}{TRASH_KEEP_DAYS} 天。`,
    ]) {
      expect(empty).toContain(text)
    }
  })

  it(`按钮：新建稿子（outline sm）、导入 Markdown、清空搜索；插画位已接上 EmptyIllustration`, () => {
    expect(empty).toContain(`<Button type="button" variant="outline" size="sm" @click="emit(\`create\`)">`)
    expect(empty).toContain(`新建稿子`)
    expect(empty).toContain(`导入 Markdown`)
    expect(empty).toContain(`清空搜索`)
    expect(empty).toContain(`<EmptyIllustration :name="art" class="drafts-empty__art" />`)
  })

  it(`标题宋体 20px，说明 md 号、secondary、最宽 34ch`, () => {
    expect(empty).toContain(`font-serif-cn`)
    expect(rule(empty, `.drafts-empty__title`)).toContain(`font-size: var(--mobi-fs-xl)`)
    const text = rule(empty, `.drafts-empty__text`)
    expect(text).toContain(`max-width: 34ch`)
    expect(text).toContain(`font-size: var(--mobi-fs-md)`)
    expect(text).toContain(`color: var(--mobi-text-secondary)`)
  })
})

describe(`首屏不变大`, () => {
  it(`drafts 组件只被 DraftsView 引用，主入口一侧的文件不引用`, () => {
    for (const file of [`components/shell/AppHeader.vue`, `App.vue`, `main.ts`, `views/CodemirrorEditor.vue`]) {
      let source = ``
      try {
        source = read(`apps/web/src/${file}`)
      }
      catch {}
      expect(source, file).not.toMatch(/components\/drafts\//u)
    }
    expect(view).toContain(`import DraftRow from '@/components/drafts/DraftRow.vue'`)
    expect(view).toContain(`import DraftsEmpty from '@/components/drafts/DraftsEmpty.vue'`)
    expect(view).toContain(`import DraftsNav from '@/components/drafts/DraftsNav.vue'`)
  })
})

describe(`样式不串扰`, () => {
  // scoped 样式会作用到子组件的根元素：DraftsView 为手机分支保留的 .draft-row 等规则不能碰到新组件
  const viewStyle = view.slice(view.indexOf(`<style`))
  const classesOf = (source: string) => {
    const css = source.slice(source.indexOf(`<style`))
    return new Set([...css.matchAll(/\.([a-z][\w-]*)/gu)].map(match => match[1]))
  }

  it(`三个新组件的 class 都不出现在 DraftsView 的 <style> 里（状态类 is-* 除外）`, () => {
    for (const [name, source] of [[`DraftRow`, row], [`DraftsNav`, nav], [`DraftsEmpty`, empty]] as const) {
      const shared = [...classesOf(source)].filter(cls => !cls.startsWith(`is-`) && new RegExp(`\\.${cls}(?![\\w-])`, `u`).test(viewStyle))
      expect(shared, name).toEqual([])
    }
  })

  it(`三个新组件之间也没有同名 class`, () => {
    const sets = [classesOf(row), classesOf(nav), classesOf(empty)]
    const seen = new Set<string>()
    const dup: string[] = []
    for (const set of sets) {
      for (const cls of set) {
        if (!cls.startsWith(`is-`) && seen.has(cls))
          dup.push(cls)
      }
      for (const cls of set)
        seen.add(cls)
    }
    expect(dup).toEqual([])
  })
})
