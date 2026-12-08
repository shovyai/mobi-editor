import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { compileFunction } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'

const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const requireFromPlugin = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))
const Vue = requireFromPlugin(`vue`) as typeof import('vue')
const { compile } = requireFromPlugin(`@vue/compiler-dom`) as typeof import('@vue/compiler-dom')

function libraryTemplate() {
  const source = readFileSync(resolve(process.cwd(), `apps/web/src/components/library/ThemeLibraryPage.vue`), `utf8`)
  const template = source.match(/<template>([\s\S]*)<\/template>/u)?.[1]
  if (!template)
    throw new Error(`ThemeLibraryPage 缺少 template`)
  return template
}

function mountThemeLibrary() {
  const compiled = compile(libraryTemplate(), { mode: `function` })
  if (!compiled.code)
    throw new Error(`ThemeLibraryPage template 没有编译出 render`)
  const render = compileFunction(compiled.code, [`Vue`])(Vue) as import('vue').ComponentOptions['render']
  const calls = {
    commits: [] as string[],
    favorites: [] as string[],
    previews: [] as Array<[string, string]>,
    restores: 0,
  }
  const state = Vue.reactive({
    themeRecommendationEnabled: false,
    trialEnabled: true,
    aiLayoutEnabled: false,
    recommendation: { phase: `idle`, statusText: ``, diagnostic: `` },
    THEME_RECOMMEND_CONFIRM_TEXT: `说明`,
    visibleSamples: [
      {
        id: `default`,
        scopeId: `sample-default`,
        markup: `<p>样</p>`,
        label: `编辑黑白`,
        explanation: ``,
        desc: `专栏`,
        badges: [] as string[],
      },
      {
        id: `ink`,
        scopeId: `sample-ink`,
        markup: `<p>样</p>`,
        label: `水墨`,
        explanation: `生活情感 · 口语 → 水墨`,
        desc: `中式`,
        badges: [`深色底`],
      },
    ],
    theme: `default`,
    step: `write`,
    themeUndo: null as { label: string } | null,
    sub: `all`,
    allCount: 23,
    searchQuery: ``,
    category: `all`,
    categories: [] as Array<{ id: string, label: string }>,
    subFilters: [] as Array<{ id: string, label: string }>,
    listRef: null as HTMLElement | null,
  })

  const app = Vue.createApp({
    components: {
      LibraryColumn: {
        setup(_props: unknown, { slots }: { slots: { head?: () => unknown, default?: () => unknown } }) {
          return () => Vue.h(`div`, [slots.head?.(), slots.default?.()])
        },
      },
      ThemeSampleFrame: {
        setup() {
          return () => Vue.h(`div`, { class: `sample` })
        },
      },
      MobiIcon: {
        setup() {
          return () => Vue.h(`svg`)
        },
      },
    },
    setup() {
      return {
        ...Vue.toRefs(state),
        librarySearchPlaceholder: (text: string) => text,
        Star: {},
        Check: {},
        tiles: Vue.ref(false),
        gridStyle: Vue.ref(undefined),
        themeTint: () => `mint`,
        onRecommend() {},
        // 模板里 pointerenter / focus 调的是 startHoverTrial；这里按页面里的逻辑接 previewTheme，开关由 trialEnabled 控制
        startHoverTrial(id: string) {
          if (state.trialEnabled)
            calls.previews.push([id, `library`])
        },
        restoreThemeIfLeft() {
          calls.restores += 1
        },
        commitLibraryTheme(id: string) {
          calls.commits.push(id)
        },
        onFavorite(id: string) {
          calls.favorites.push(id)
        },
        libraryCardThemeSource(sub: string) {
          return sub === `recommended` ? `recommendation` : `library`
        },
        isFavorite() {
          return false
        },
        isRecent() {
          return false
        },
      }
    },
    render,
  })
  const container = document.createElement(`div`)
  document.body.appendChild(container)
  app.mount(container)
  return { app, container, calls, state }
}

function cardButtons(card: Element) {
  return [...card.children].filter((node): node is HTMLButtonElement => node instanceof HTMLButtonElement)
}

describe(`主题库卡片结构`, () => {
  let mounted: ReturnType<typeof mountThemeLibrary> | undefined

  afterEach(() => {
    mounted?.app.unmount()
    mounted?.container.remove()
    mounted = undefined
  })

  it(`主题主按钮和收藏按钮同级，键盘提交主题，收藏不提交`, () => {
    const warnings: string[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(` `))
    }
    try {
      mounted = mountThemeLibrary()
    }
    finally {
      console.warn = original
    }
    expect(warnings.join(`\n`)).not.toContain(`cannot be child of <button>`)

    const cards = [...mounted.container.querySelectorAll(`[data-library-theme]`)]
    expect(cards).toHaveLength(2)
    expect(cards[0]?.getAttribute(`data-active`)).toBe(`true`)
    expect(cards[1]?.getAttribute(`data-active`)).toBe(`false`)

    for (const card of cards) {
      expect(card.tagName).toBe(`DIV`)
      expect(card.querySelector(`button button`)).toBeNull()
      const buttons = cardButtons(card)
      expect(buttons).toHaveLength(2)
      expect(buttons[0]?.classList.contains(`theme-library__main`)).toBe(true)
      expect(buttons[1]?.classList.contains(`theme-library__star`)).toBe(true)
      expect(buttons[0]?.contains(buttons[1]!)).toBe(false)
      expect(buttons[1]?.contains(buttons[0]!)).toBe(false)
    }

    const card = cards[0]!
    const [main, star] = cardButtons(card)
    card.dispatchEvent(new PointerEvent(`pointerenter`, { bubbles: true }))
    expect(mounted.calls.previews).toEqual([[`default`, `library`]])
    main!.dispatchEvent(new FocusEvent(`focus`, { bubbles: true }))
    expect(mounted.calls.previews).toEqual([[`default`, `library`], [`default`, `library`]])
    main!.dispatchEvent(new FocusEvent(`blur`, { bubbles: true }))
    card.dispatchEvent(new PointerEvent(`pointerleave`, { bubbles: true }))
    expect(mounted.calls.restores).toBe(2)

    main!.dispatchEvent(new KeyboardEvent(`keydown`, { key: `Enter`, bubbles: true, cancelable: true }))
    main!.dispatchEvent(new KeyboardEvent(`keydown`, { key: ` `, bubbles: true, cancelable: true }))
    expect(mounted.calls.commits).toEqual([`default`, `default`])

    // 试穿入口退场：悬停 / 聚焦不再开始试穿，点卡片仍直接换主题
    mounted.state.trialEnabled = false
    card.dispatchEvent(new PointerEvent(`pointerenter`, { bubbles: true }))
    main!.dispatchEvent(new FocusEvent(`focus`, { bubbles: true }))
    expect(mounted.calls.previews).toHaveLength(2)
    main!.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    expect(mounted.calls.commits).toEqual([`default`, `default`, `default`])
    mounted.state.trialEnabled = true

    star!.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    star!.dispatchEvent(new KeyboardEvent(`keydown`, { key: `Enter`, bubbles: true, cancelable: true }))
    expect(mounted.calls.favorites).toEqual([`default`])
    expect(mounted.calls.commits).toEqual([`default`, `default`, `default`])
  })
})
