import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

// 真实的 ui store 依赖自动导入（vitest 里没有），这里换成一个只有 isMobile / step 的替身
const hoisted = vi.hoisted(() => ({ ui: { isMobile: false, step: `drafts` } as { isMobile: boolean, step: string } }))
vi.mock(`@/stores/ui`, () => ({ useUIStore: () => hoisted.ui }))

const { useLibraryPageMode } = await import(`@/composables/useLibraryPageMode`)
const { LIBRARY_PAGE_GRID, libraryGridCardWidth } = await import(`@/utils/library-grid`)
const { themeCardGrid, THEME_PAGE_GRID } = await import(`@/utils/theme-card`)

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

const column = read(`apps/web/src/components/library/LibraryColumn.vue`)
const themePage = read(`apps/web/src/components/library/ThemeLibraryPage.vue`)
const blockPage = read(`apps/web/src/components/library/BlockLibraryPage.vue`)
const imagePage = read(`apps/web/src/components/library/ImageLibraryPage.vue`)
const blockCards = read(`apps/web/src/components/library/BlockPresetCardList.vue`)
const imageCards = read(`apps/web/src/components/library/ImageLayoutCardList.vue`)
const kindSwitch = read(`apps/web/src/components/library/ComponentKindSwitch.vue`)

/** 取出所有选择器含 needle 的规则声明块；一条都找不到就让用例失败 */
function rulesMatching(source: string, needle: RegExp): Array<{ selector: string, body: string }> {
  const styleStart = source.indexOf(`<style`)
  const css = source.slice(source.indexOf(`>`, styleStart) + 1)
  const found: Array<{ selector: string, body: string }> = []
  for (const match of css.matchAll(/(?:^|\n)[ \t]*([^{}@/\s][^{}]*)\{([^{}]*)\}/gu)) {
    const selector = match[1].trim()
    if (needle.test(selector))
      found.push({ selector, body: match[2] })
  }
  expect(found.length, String(needle)).toBeGreaterThan(0)
  return found
}

function bodyOf(source: string, selector: string) {
  const hit = rulesMatching(source, /./u).find(item => item.selector === selector)
  expect(hit, selector).toBeDefined()
  return hit!.body
}

describe(`useLibraryPageMode`, () => {
  beforeEach(() => {
    hoisted.ui = reactive({ isMobile: false, step: `drafts` })
  })

  it(`桌面 + 稿子页：页面模式`, () => {
    const { pageMode } = useLibraryPageMode()
    expect(pageMode.value).toBe(true)
  })

  it(`排版页、写作页、发布页都不是页面模式`, () => {
    const { pageMode } = useLibraryPageMode()
    for (const step of [`layout`, `write`, `publish`]) {
      hoisted.ui.step = step
      expect(pageMode.value, step).toBe(false)
    }
  })

  it(`手机的稿子页不是页面模式`, () => {
    const { pageMode } = useLibraryPageMode()
    hoisted.ui.isMobile = true
    expect(pageMode.value).toBe(false)
  })

  it(`随 store 变化：从稿子页切到排版页再切回来`, () => {
    const { pageMode } = useLibraryPageMode()
    expect(pageMode.value).toBe(true)
    hoisted.ui.step = `layout`
    expect(pageMode.value).toBe(false)
    hoisted.ui.step = `drafts`
    expect(pageMode.value).toBe(true)
  })

  it(`六个库组件都用同一个判定，不各写一份`, () => {
    for (const source of [column, blockPage, imagePage, themePage, blockCards, imageCards])
      expect(source).toContain(`useLibraryPageMode`)
    // 手机 / 排版页的判定保持原样
    expect(blockPage).toContain(`:flat-tabs="step === 'layout'"`)
    expect(imagePage).toContain(`:flat-tabs="step === 'layout'"`)
    expect(themePage).toContain(`:flat-tabs="step === 'layout'"`)
  })
})

describe(`网格宽度的纯函数`, () => {
  it(`libraryGridCardWidth：按 auto-fill 的规则算出单卡宽度`, () => {
    // 1100 宽、最小 300、间距 16：3 列，每列 (1100 - 32) / 3
    expect(libraryGridCardWidth(1100, 300, 16)).toBeCloseTo((1100 - 32) / 3, 5)
    // 恰好放得下 2 列：2 * 300 + 16
    expect(libraryGridCardWidth(616, 300, 16)).toBeCloseTo(300, 5)
    // 差 1px 放不下 2 列：退回 1 列，占满
    expect(libraryGridCardWidth(615, 300, 16)).toBeCloseTo(615, 5)
  })

  it(`libraryGridCardWidth：量不到宽度时退回最小列宽，不返回 NaN / 负数`, () => {
    for (const width of [0, -10, Number.NaN, Number.POSITIVE_INFINITY])
      expect(libraryGridCardWidth(width, 300, 16)).toBe(300)
  })

  it(`主题页的页面模式：min 260 / gap 16，列数随内宽增加，单卡不小于 260`, () => {
    const spec = THEME_PAGE_GRID
    expect(spec).toMatchObject({ min: 260, gap: 16 })
    // 面板外宽约 1100、两侧内边距 36 → 内宽约 1028：3 列
    expect(themeCardGrid(1028, `main`, spec).columns).toBe(3)
    expect(themeCardGrid(1388, `wide`, spec).columns).toBe(5)
    expect(themeCardGrid(600, `main`, spec).columns).toBe(2)
    for (const width of [300, 600, 1028, 1388, 2000])
      expect(themeCardGrid(width, `main`, spec).cardWidth).toBeGreaterThanOrEqual(260)
  })

  it(`主题页的页面模式：卡片越宽缩略图越大，并且不再夹在 0.8（排版页的上限仍是 0.8）`, () => {
    const small = themeCardGrid(580, `main`, THEME_PAGE_GRID)
    const big = themeCardGrid(1028, `main`, THEME_PAGE_GRID)
    expect(big.scale).toBeGreaterThan(small.scale)
    expect(big.scale).toBeGreaterThan(0.8)
    expect(big.scale).toBeLessThanOrEqual(THEME_PAGE_GRID.maxScale)
    expect(themeCardGrid(1028, `main`).scale).toBeLessThanOrEqual(0.8)
  })
})

describe(`库列 LibraryColumn：页面模式`, () => {
  it(`根上有 library-column--page，只在非平铺的页面模式出现`, () => {
    expect(column).toContain(`library-column--page`)
    expect(column).toMatch(/const isPage = computed\(\(\) => pageMode\.value && !props\.flatTabs\)/)
    expect(column).toMatch(/'library-column--page': isPage/)
  })

  it(`props / emits / v-model 不变`, () => {
    for (const name of [`title`, `meta`, `searchPlaceholder`, `categories`, `subFilters`, `flatTabs`])
      expect(column).toMatch(new RegExp(`\\b${name}\\??:`, `u`))
    for (const model of [`search`, `category`, `sub`])
      expect(column).toContain(`defineModel<string>(\`${model}\``)
  })

  it(`标题用宋体 26px，后面跟 15px 的灰色数量；背景透明、不画右边线`, () => {
    const h2 = bodyOf(column, `.library-column--page .library-column__title-row h2`)
    expect(h2).toContain(`font-family: var(--mobi-font-title)`)
    expect(h2).toContain(`font-size: var(--mobi-fs-2xl)`)
    expect(bodyOf(column, `.library-column--page .library-column__meta`)).toMatch(/font-size: var\(--mobi-fs-md\);[\s\S]*color: var\(--mobi-text-tertiary\)/)

    const root = bodyOf(column, `.library-column--page`)
    expect(root).toContain(`background: transparent`)
    expect(root).not.toMatch(/border-right:\s*1px/u)
    // 页面模式下所有规则里都不再画 border-right 的线
    for (const item of rulesMatching(column, /library-column--page/u))
      expect(item.body, item.selector).not.toMatch(/border-right:\s*1px/u)
  })

  it(`头部和 body 在页面模式不再加左右内边距（内边距由外面板给）`, () => {
    expect(bodyOf(column, `.library-column--page .library-column__head`)).toMatch(/padding:\s*0;/)
    const body = bodyOf(column, `.library-column--page .library-column__body`)
    expect(body).toContain(`overflow: auto`)
    expect(body).not.toMatch(/padding:\s*4px 10px 12px/u)
  })

  it(`搜索框：36 高、--mobi-field 底、无边框、--mobi-radius-ctl、最大宽 360`, () => {
    const input = bodyOf(column, `.library-column--page .library-column__search input`)
    expect(input).toContain(`height: 36px`)
    expect(input).toContain(`background: var(--mobi-field)`)
    expect(input).toMatch(/border:\s*0/u)
    expect(input).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(input).toContain(`font-size: var(--mobi-fs-sm)`)
    expect(bodyOf(column, `.library-column--page .library-column__search`)).toContain(`max-width: 360px`)
    // 页面模式里搜索框带图标（工具行里的那一份）
    const tools = column.slice(column.indexOf(`<div v-if="isPage" class="library-column__tools">`))
    expect(tools.slice(0, tools.indexOf(`</label>`))).toContain(`library-column__search-icon`)
  })

  it(`搜索框和分类在同一行 flex，可换行，间距 12`, () => {
    const tools = bodyOf(column, `.library-column--page .library-column__tools`)
    expect(tools).toContain(`display: flex`)
    expect(tools).toContain(`flex-wrap: wrap`)
    expect(tools).toContain(`gap: 12px`)
  })

  it(`分类胶囊：30 高、--mobi-field 底；激活为 ink 底 + on-ink 字；数字等宽`, () => {
    const tab = bodyOf(column, `.library-column--page .library-column__tab`)
    expect(tab).toContain(`height: 30px`)
    expect(tab).toContain(`background: var(--mobi-field)`)
    expect(tab).toContain(`color: var(--mobi-text-secondary)`)
    expect(tab).toContain(`border-radius: var(--mobi-radius-full)`)
    const active = bodyOf(column, `.library-column--page .library-column__tab[data-active='true']`)
    expect(active).toContain(`background: var(--mobi-ink-solid)`)
    expect(active).toContain(`color: var(--mobi-text-on-ink)`)
    expect(column).toMatch(/\.library-column__count\s*\{[^}]*tabular-nums/)
  })

  it(`子筛选是文字标签：未选 tertiary，选中 text + 600；下划线用滑块指令，不自造动画`, () => {
    const sub = bodyOf(column, `.library-column--page .library-column__sub`)
    expect(sub).toContain(`font-size: var(--mobi-fs-sm)`)
    expect(sub).toContain(`color: var(--mobi-text-tertiary)`)
    const active = bodyOf(column, `.library-column--page .library-column__sub[data-active='true']`)
    expect(active).toContain(`color: var(--mobi-text)`)
    expect(active).toContain(`font-weight: 600`)
    // 页面模式的子筛选行挂着 underline 滑块
    expect(column).toMatch(/v-if="isPage && props\.subFilters\.length"[\s\S]{0,200}v-sliding-thumb="'underline'"|v-sliding-thumb="'underline'"[\s\S]{0,200}library-column__subs/)
    const styleOnly = column.slice(column.indexOf(`<style`))
    expect(styleOnly).not.toMatch(/@keyframes/u)
  })

  it(`键盘焦点环保持可见`, () => {
    const focus = rulesMatching(column, /library-column--page.*:focus-visible/u)
    expect(focus.some(item => /outline:\s*2px solid var\(--mobi-primary\)/u.test(item.body))).toBe(true)
  })

  it(`「板块 / 图排版」切换通过 actions 槽放进标题行右端，只在页面模式渲染`, () => {
    expect(column).toMatch(/v-if="isPage && \$slots\.actions"/)
    expect(column).toContain(`<slot name="actions" />`)
    expect(bodyOf(column, `.library-column__actions`)).toContain(`margin-left: auto`)
  })

  it(`时长和曲线只用令牌，页面模式的规则里没有写死的毫秒或 ease`, () => {
    for (const item of rulesMatching(column, /library-column--page/u)) {
      const literal = item.body.replace(/var\([^)]*\)/gu, ``)
      expect(literal, item.selector).not.toMatch(/\b\d+(\.\d+)?m?s\b/u)
      expect(literal, item.selector).not.toMatch(/\bease(-in|-out|-in-out)?\b/u)
    }
  })

  it(`平铺模式（排版页）和默认（手机 / 抽屉）的规则原样还在`, () => {
    expect(bodyOf(column, `.library-column--flat`)).toMatch(/border-right:\s*1px solid var\(--mobi-line\)/)
    expect(bodyOf(column, `.library-column--flat`)).toContain(`background: var(--mobi-bg)`)
    expect(bodyOf(column, `.library-column--flat .library-column__head`)).toContain(`padding: 20px 16px 12px`)
    expect(bodyOf(column, `.library-column--flat .library-column__search input`)).toContain(`height: 40px`)
    expect(bodyOf(column, `.library-column--flat .library-column__tabs`)).toContain(`overflow-x: auto`)
    expect(column).toMatch(/\.library-column--flat \.library-column__tab \{\s*padding: 8px 10px;\s*border-radius: 0;/)
    const base = bodyOf(column, `.library-column`)
    expect(base).toContain(`background: hsl(var(--background))`)
    expect(base).toMatch(/border-right:\s*1px solid hsl\(var\(--border\) \/ 0\.8\)/)
    expect(bodyOf(column, `.library-column__head`)).toContain(`padding: 12px 12px 8px`)
    expect(bodyOf(column, `.library-column__body`)).toContain(`padding: 4px 10px 12px`)
    expect(bodyOf(column, `.library-column__title-row h2`)).toContain(`font-size: var(--mobi-fs-md)`)
    expect(column).toContain(`library-column--flat`)
  })

  it(`页面模式的规则全部挂在 .library-column--page 下，没有给全局样式加东西`, () => {
    const style = column.slice(column.indexOf(`<style`))
    expect(style).toContain(`scoped`)
    expect(style).not.toMatch(/:global\(/u)
  })
})

describe(`主题页：页面模式`, () => {
  it(`260px 网格只出现在 .library-column--page 的选择器下`, () => {
    const hits = rulesMatching(themePage, /./u).filter(item => item.body.includes(`minmax(260px, 1fr)`))
    expect(hits.length).toBe(1)
    expect(hits[0].selector).toMatch(/^\.library-column--page /)
    expect(hits[0].body).toContain(`repeat(auto-fill, minmax(260px, 1fr))`)
    expect(hits[0].body).toContain(`gap: 16px`)
  })

  it(`排版页的网格规则原样：minmax(var(--theme-card-min), 1fr)`, () => {
    expect(themePage).toMatch(/grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(var\(--theme-card-min\),\s*1fr\)\)/)
  })

  it(`页面模式沿用「色块托缩略图」的卡片：tiles 在页面模式也成立，不重写卡片`, () => {
    expect(themePage).toMatch(/const tiles = computed\(\(\) => \(step\.value === `layout` \|\| pageMode\.value\) && !isMobile\.value\)/)
    expect(themePage).toContain(`theme-library--tiles`)
  })

  it(`页面模式把缩略图缩放量到同一套 CSS 变量里，并让缩略图用上它`, () => {
    expect(themePage).toContain(`THEME_PAGE_GRID`)
    expect(themePage).toMatch(/--theme-card-scale/)
    const frame = rulesMatching(themePage, /^\.library-column--page .*theme-sample-frame/u)
    expect(frame.some(item => item.body.includes(`--theme-sample-scale: var(--theme-card-scale)`))).toBe(true)
  })

  it(`卡片入场仍只用 LibraryColumn 里的 playListEnter，主题页不再另加`, () => {
    expect(themePage).not.toContain(`playListEnter`)
  })

  it(`点卡片的行为不变：commitLibraryTheme；悬停预览改走 startHoverTrial（排版步骤不试穿，入口退场后也不试穿）`, () => {
    expect(themePage).toContain(`@click="commitLibraryTheme(item.id)"`)
    expect(themePage).toContain(`@pointerenter="startHoverTrial(item.id)"`)
    expect(themePage).toMatch(/function startHoverTrial\(id: ThemeName\) \{\s*if \(step\.value === `layout` \|\| !shouldStartThemeTrial\(\)\)\s*return\s*void previewTheme\(id, libraryCardThemeSource\(sub\.value\)\)/u)
  })
})

describe(`组件库 / 图排版：页面模式`, () => {
  it(`板块网格 minmax(300px, 1fr) 只出现在页面模式的选择器下`, () => {
    const hits = rulesMatching(blockCards, /./u).filter(item => item.body.includes(`minmax(300px, 1fr)`))
    expect(hits.length).toBe(1)
    expect(hits[0].selector).toMatch(/--page/)
    expect(hits[0].body).toContain(`repeat(auto-fill, minmax(300px, 1fr))`)
    expect(hits[0].body).toContain(`gap: 16px`)
  })

  it(`图排版网格 minmax(300px, 1fr) 只出现在页面模式的选择器下`, () => {
    const hits = rulesMatching(imageCards, /./u).filter(item => item.body.includes(`minmax(300px, 1fr)`))
    expect(hits.length).toBe(1)
    expect(hits[0].selector).toMatch(/--page/)
    expect(hits[0].body).toContain(`gap: 16px`)
  })

  it(`图排版：页面模式一律用 grid，stack 只给窄栏`, () => {
    expect(imageCards).toMatch(/layout\?: `grid` \| `stack`/)
    expect(imageCards).toMatch(/const layoutMode = computed\(\(\) => pageMode\.value \? `grid` : props\.layout\)/)
    expect(imageCards).toContain(`:data-layout="layoutMode"`)
    // 窄栏的 stack 规则原样
    expect(imageCards).toMatch(/\.media-layout-preset-grid\[data-layout='stack'\]\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
    expect(imageCards).toMatch(/grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(6\.25rem,\s*1fr\)\)/)
  })

  it(`板块卡：页面模式的外框、圆角、预览区高 128、名字行`, () => {
    const card = bodyOf(blockCards, `.heading-block-preset-grid--page .heading-block-preset`)
    expect(card).toContain(`background: var(--mobi-surface-sunken)`)
    expect(card).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(card).toContain(`padding: 10px`)
    expect(card).toMatch(/border:\s*0/u)
    const thumb = bodyOf(blockCards, `.heading-block-preset-grid--page .heading-block-preset__thumb`)
    expect(thumb).toContain(`height: 128px`)
    expect(thumb).toContain(`border-radius: 12px`)
    expect(bodyOf(blockCards, `.heading-block-preset-grid--page .heading-block-preset__meta strong`)).toMatch(/font-size: var\(--mobi-fs-md\);[\s\S]*font-weight: 600/)
    expect(bodyOf(blockCards, `.heading-block-preset-grid--page .heading-block-preset__meta span`)).toContain(`font-size: var(--mobi-fs-xs)`)
  })

  it(`板块卡：预览底色按序号在五个 --mobi-tint-* 里轮流`, () => {
    expect(blockCards).toMatch(/const PAGE_TINTS = \[`sand`, `peri`, `butter`, `blush`, `mint`\] as const/)
    expect(blockCards).toMatch(/:data-tint="pageMode \? PAGE_TINTS\[index % PAGE_TINTS\.length\] : undefined"/)
    for (const tint of [`sand`, `peri`, `butter`, `blush`, `mint`]) {
      const rule = rulesMatching(blockCards, new RegExp(`data-tint='${tint}'`, `u`))
      expect(rule[0].body).toContain(`var(--mobi-tint-${tint})`)
    }
  })

  it(`板块卡：选中态是朱砂描边，不画边框`, () => {
    const active = rulesMatching(blockCards, /--page .*heading-block-preset--active/u)
    expect(active.some(item => item.body.includes(`box-shadow: 0 0 0 1.5px var(--mobi-primary)`))).toBe(true)
  })

  it(`「编辑内容」页面模式放在名字行右端，悬停或键盘焦点才显示，过渡用令牌`, () => {
    const edit = bodyOf(blockCards, `.heading-block-preset-grid--page .heading-block-preset__edit`)
    expect(edit).toContain(`opacity: 0`)
    expect(edit).toContain(`transition: opacity var(--mobi-dur-fast)`)
    const shown = rulesMatching(blockCards, /--page .*(?::hover|:focus-within).*heading-block-preset__edit/u)
    expect(shown.map(item => item.selector).join(`\n`)).toContain(`:focus-within`)
    expect(shown.map(item => item.selector).join(`\n`)).toContain(`:hover`)
    expect(shown.every(item => /opacity:\s*1/u.test(item.body))).toBe(true)
    // 显示条件仍是 showEditContent
    expect(blockCards).toContain(`v-if="props.showEditContent"`)
  })

  it(`板块卡：所有 emit 名和 props 保留`, () => {
    for (const name of [`select`, `favorite`, `edit`])
      expect(blockCards).toMatch(new RegExp(`${name}: \\[preset: BlockPreset\\]`, `u`))
    for (const call of ["emit(`select`, preset)", "emit(`favorite`, preset)", "emit(`edit`, preset)"])
      expect(blockCards).toContain(call)
    for (const prop of [`presets`, `selectedId`, `recentIds`, `favoriteIds`, `showFavorite`, `showEditContent`])
      expect(blockCards).toMatch(new RegExp(`\\b${prop}\\??:`, `u`))
    expect(blockCards).toContain(`data-library-block`)
  })

  it(`板块卡：预览缩放跟着单卡宽度走（页面模式），窄栏仍按整列宽度`, () => {
    expect(blockCards).toContain(`libraryGridCardWidth`)
    expect(blockCards).toMatch(/pageMode\.value[\s\S]{0,300}libraryGridCardWidth\(gridWidth\.value, LIBRARY_PAGE_GRID\.min, LIBRARY_PAGE_GRID\.gap\)/)
    expect(LIBRARY_PAGE_GRID).toEqual({ min: 300, gap: 16 })
    expect(blockCards).toContain(`gridWidth.value - 36`)
  })

  it(`图排版卡：emit 保留，页面模式换成同款外观`, () => {
    for (const call of ["emit(`select`, preset)", "emit(`favorite`, preset)"])
      expect(imageCards).toContain(call)
    expect(imageCards).toContain(`data-library-image`)
    const card = bodyOf(imageCards, `.media-layout-preset-grid--page .media-layout-preset`)
    expect(card).toContain(`background: var(--mobi-surface-sunken)`)
    expect(card).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(card).toContain(`padding: 10px`)
    const active = rulesMatching(imageCards, /--page .*media-layout-preset--active/u)
    expect(active.some(item => item.body.includes(`box-shadow: 0 0 0 1.5px var(--mobi-primary)`))).toBe(true)
  })

  it(`空结果仍是文字版：居中、--mobi-fs-md、secondary、上下 48`, () => {
    for (const [source, cls] of [[blockPage, `block-library__empty`], [imagePage, `image-library__empty`]] as const) {
      const body = bodyOf(source, `.library-column--page .${cls}`)
      expect(body).toContain(`margin: 48px 0`)
      expect(body).toContain(`font-size: var(--mobi-fs-md)`)
      expect(body).toContain(`color: var(--mobi-text-secondary)`)
      expect(body).toContain(`text-align: center`)
      // 原来的窄栏规则还在
      expect(bodyOf(source, `.${cls}`)).toContain(`margin: 24px 0`)
    }
  })

  it(`两个页面把切换放进 actions 槽（页面模式）和 head 槽（其余），不改 props`, () => {
    for (const source of [blockPage, imagePage]) {
      expect(source).toMatch(/<template v-if="!pageMode" #head>\s*<ComponentKindSwitch \/>/)
      expect(source).toMatch(/<template v-if="pageMode" #actions>\s*<ComponentKindSwitch \/>/)
    }
  })
})

describe(`组件库切换 ComponentKindSwitch：页面模式的分段控件`, () => {
  it(`用 useLibraryPageMode，根上加 kind-switch--page`, () => {
    expect(kindSwitch).toContain(`useLibraryPageMode`)
    expect(kindSwitch).toMatch(/'kind-switch--page': pageMode/)
  })

  it(`field 底、圆角 12、内边距 3；当前项 surface + elev-soft；未选 secondary；高 28`, () => {
    const seg = bodyOf(kindSwitch, `.kind-switch--page`)
    expect(seg).toContain(`background: var(--mobi-field)`)
    expect(seg).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(seg).toContain(`padding: 3px`)
    const item = bodyOf(kindSwitch, `.kind-switch--page button`)
    expect(item).toContain(`height: 28px`)
    expect(item).toContain(`font-size: var(--mobi-fs-sm)`)
    expect(item).toContain(`color: var(--mobi-text-secondary)`)
    const thumb = rulesMatching(kindSwitch, /--page .*sliding-thumb--segment/u)
    expect(thumb.some(rule => rule.body.includes(`background: var(--mobi-surface)`) && rule.body.includes(`box-shadow: var(--mobi-elev-soft)`))).toBe(true)
    const on = bodyOf(kindSwitch, `.kind-switch--page button.is-on`)
    expect(on).toContain(`color: var(--mobi-text)`)
  })

  it(`原来的窄栏规则原样`, () => {
    expect(bodyOf(kindSwitch, `.kind-switch`)).toContain(`background: var(--mobi-fill-selected)`)
    expect(bodyOf(kindSwitch, `.kind-switch button`)).toContain(`height: 28px`)
    expect(kindSwitch).toContain(`v-sliding-thumb:kind-switch`)
  })
})
