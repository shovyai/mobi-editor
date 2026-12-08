import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { provideFlatMenu, useFlatMenu } from '@/components/ui/menubar/flat-menu'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const { createApp, defineComponent, h } = requireFromWeb(`vue`) as typeof import('vue')

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const header = read(`apps/web/src/components/shell/AppHeader.vue`)
const moreMenu = read(`apps/web/src/components/shell/MoreMenu.vue`)
const sheet = read(`apps/web/src/components/drawers/BottomSheet.vue`)
const flatCss = read(`apps/web/src/components/ui/menubar/flat-menu.css`)

function rule(source: string, selector: string) {
  const start = source.indexOf(`${selector} {`)
  expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf(`}`, start))
}

describe(`平铺菜单上下文`, () => {
  function mountChild(provider: boolean) {
    let seen: ReturnType<typeof useFlatMenu> | undefined
    const Child = defineComponent({ setup() { seen = useFlatMenu(); return () => h(`div`) } })
    const close = vi.fn()
    const Root = defineComponent({ setup() {
      if (provider)
        provideFlatMenu({ close }); return () => h(Child)
    } })
    const el = document.createElement(`div`)
    createApp(Root).mount(el)
    return { seen: () => seen, close }
  }

  it(`在底部面板里（有人 provide）：子孙拿得到上下文，close 是面板的关闭函数`, () => {
    const { seen, close } = mountChild(true)
    expect(seen()).toBeTruthy()
    seen()!.close()
    expect(close).toHaveBeenCalledTimes(1)
  })

  it(`不在面板里（桌面的菜单栏）：拿到 null，菜单照旧用 reka 的组件`, () => {
    expect(mountChild(false).seen()).toBeNull()
  })
})

describe(`menubar 包装组件会按上下文切换成平铺行`, () => {
  const files = [`MenubarItem`, `MenubarSub`, `MenubarSubTrigger`, `MenubarSubContent`, `MenubarSeparator`, `MenubarShortcut`]
  for (const name of files) {
    it(`${name} 在平铺菜单里不再渲染 reka 的菜单部件`, () => {
      const source = read(`apps/web/src/components/ui/menubar/${name}.vue`)
      expect(source).toContain(`useFlatMenu()`)
      expect(source).toMatch(/v-if="!?flat"/u)
    })
  }

  it(`平铺的菜单项是 button，点完关闭面板，禁用和提示照传`, () => {
    const item = read(`apps/web/src/components/ui/menubar/MenubarItem.vue`)
    expect(item).toMatch(/<button[^>]*class="flat-menu__item"/u)
    expect(item).toContain(`flat.close()`)
    expect(item).toContain(`:disabled="props.disabled"`)
  })

  it(`行高不小于 48（触屏点按目标），分组小标题用次级色`, () => {
    expect(rule(flatCss, `.flat-menu__item`)).toMatch(/min-height: 48px/u)
    expect(rule(flatCss, `.flat-menu__label`)).toContain(`color: var(--mobi-text-tertiary)`)
    // 小标题里带图标（复制为…、导出）：图标和文字同一行，不折成两行
    expect(rule(flatCss, `.flat-menu__label`)).toContain(`display: flex`)
    expect(rule(flatCss, `.flat-menu__label`)).toContain(`align-items: center`)
  })
})

describe(`手机顶栏`, () => {
  it(`三步页签：写 / 排版 / 发布，发布页也有选中态`, () => {
    const start = header.indexOf(`<header class="mobile-header">`)
    const mobile = header.slice(start, header.indexOf(`</header>`, start))
    for (const label of [`写`, `排版`, `发布`])
      expect(mobile).toMatch(new RegExp(`>\\s*${label}\\s*<`, `u`))
    expect(mobile).toContain(`step = 'publish'`)
    expect(mobile).toContain(`:aria-selected="step === 'publish'"`)
  })

  it(`页签是胶囊分段：整体 full 圆角，选中项是墨色胶囊，触屏高度不小于 36`, () => {
    expect(rule(header, `.mobile-header__steps`)).toContain(`border-radius: var(--mobi-radius-full)`)
    const current = rule(header, `.mobile-header__steps button.is-current`)
    expect(current).toContain(`background: var(--mobi-ink-solid)`)
    expect(current).toContain(`color: var(--mobi-text-on-ink)`)
    expect(rule(header, `.mobile-header__steps button`)).toMatch(/height: (3[6-9]|4\d)px/u)
  })
})

describe(`「⋯」是底部面板`, () => {
  it(`不再用 Menubar 的级联：按钮 + 底部面板，面板里平铺文件 / 编辑 / 设置 / 帮助`, () => {
    expect(moreMenu).not.toContain(`<Menubar`)
    expect(moreMenu).toContain(`<BottomSheet`)
    expect(moreMenu).toContain(`provideFlatMenu(`)
    for (const section of [`FileDropdown`, `EditDropdown`, `SettingsDropdown`, `HelpDropdown`])
      expect(moreMenu).toContain(`<${section}`)
    expect(moreMenu).toContain(`aria-label="更多"`)
    expect(moreMenu).toContain(`feedback-entry__dot`)
  })

  it(`面板高度随内容（auto），最高 80dvh，不是写死的 70dvh`, () => {
    expect(sheet).toMatch(/size\?: [`']tall[`'] \| [`']auto[`']/u)
    expect(sheet).toContain(`max-h-[80dvh]`)
    expect(moreMenu).toContain(`size="auto"`)
  })
})
