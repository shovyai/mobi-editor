import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadStylePresets,
  removeSavedItem,
  restoreSavedItem,
  toPlainSnapshot,
} from '../apps/web/src/utils/style-panel'

describe(`全局样式面板交互`, () => {
  it(`嵌套响应式对象也能拍出可克隆的纯快照`, () => {
    // Vue 的响应式对象读嵌套属性会再套一层 Proxy，
    // 而 structuredClone 克隆不了 Proxy，toRaw 又只解顶层
    const wrap = <T extends object>(target: T): T => new Proxy(target, {
      get(object, key, receiver) {
        const value = Reflect.get(object, key, receiver)
        return value && typeof value === `object` ? wrap(value as object) : value
      },
    })

    const raw = {
      activeValue: `preset-a`,
      snapshot: {
        preset: { label: `内置 · 观点专栏`, headingStyles: { h2: `underline` } },
        visualDraft: { tokens: { paragraph: { fontSize: `16px` } } },
      },
    }
    const reactiveLike = wrap(raw)

    expect(() => structuredClone(reactiveLike)).toThrow()

    const plain = toPlainSnapshot(reactiveLike)
    expect(() => structuredClone(plain)).not.toThrow()
    expect(plain).toEqual(raw)
  })

  it(`旧方案存储里是坏数据时安全回落成空列表`, () => {
    const brokenStorage = { getItem: () => `{broken` }

    expect(loadStylePresets(brokenStorage, `presets`)).toEqual([])
    expect(loadStylePresets({ getItem: () => `{"not":"an array"}` }, `presets`)).toEqual([])
    expect(loadStylePresets({ getItem: () => null }, `presets`)).toEqual([])
  })

  it(`删除保存项后可按原位置恢复`, () => {
    const first = { value: `first`, label: `第一项` }
    const second = { value: `second`, label: `第二项` }
    const third = { value: `third`, label: `第三项` }

    const removed = removeSavedItem([first, second, third], item => item.value === `second`)

    expect(removed).toEqual({
      items: [first, third],
      removal: { item: second, index: 1 },
    })
    expect(restoreSavedItem(removed!.items, removed!.removal)).toEqual([first, second, third])
  })

  it(`样式栏只有一页全局样式加当前组件，没有页签、二级页和逐元素精细调节`, () => {
    const panel = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/LayoutStylePanel.vue`), `utf8`)

    expect(panel).toContain(`全局样式`)
    expect(panel).toContain(`当前组件`)
    for (const removed of [`<Tabs`, `RightSlider`, `ThemeDraftControls`, `ThemeDesignerGroupCard`, `全部样式`, `精细调节`, `版式微调`, `保存方案`]) {
      expect(panel, removed).not.toContain(removed)
    }
    for (const kept of [`更多样式`, `代码块`, `公众号`, `存为我的主题`, `恢复主题默认`, `首行缩进两字`, `微信外链转底部引用`, `字数与阅读时间`]) {
      expect(panel, kept).toContain(kept)
    }
  })

  it(`开关用 reka-ui 的 model-value / update:model-value，写成 checked 会点了没反应`, () => {
    const panel = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/LayoutStylePanel.vue`), `utf8`)

    const switches = panel.match(/<Switch\b[^>]*>/g) ?? []
    expect(switches).toHaveLength(6)
    for (const tag of switches) {
      expect(tag).toContain(`:model-value="`)
      expect(tag).toContain(`@update:model-value="`)
      expect(tag).not.toMatch(/checked/)
    }
  })

  it(`旧的全局样式面板和设计器卡片已经删除`, () => {
    for (const gone of [
      `apps/web/src/components/editor/RightSlider.vue`,
      `apps/web/src/components/editor/StyleQuickControls.vue`,
      `apps/web/src/components/editor/theme-designer/ThemeDraftControls.vue`,
      `apps/web/src/components/editor/theme-designer/ThemeDesignerGroupCard.vue`,
    ]) {
      expect(existsSync(resolve(process.cwd(), gone)), gone).toBe(false)
    }
  })

  it(`存为我的主题保存整套快照，不再要求先在设计器里调过`, () => {
    const composable = readFileSync(resolve(process.cwd(), `apps/web/src/composables/useMyTheme.ts`), `utf8`)
    const designer = readFileSync(resolve(process.cwd(), `apps/web/src/stores/themeDesigner.ts`), `utf8`)
    const panel = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/LayoutStylePanel.vue`), `utf8`)

    expect(composable).toContain(`designerStore.saveDraftAsNew(name, captureStyle())`)
    expect(composable).not.toContain(`hasOverrides`)
    expect(composable).not.toContain(`还没有任何调整`)
    expect(designer).toContain(`function saveDraftAsNew(name: string, style?: CustomThemeStyle)`)
    expect(panel).toContain(`myTheme.saveCurrent(saveAsName.value)`)
  })

  it(`我的主题可套用、重命名、删除，套用和删除都能撤销，旧方案只迁一次`, () => {
    const composable = readFileSync(resolve(process.cwd(), `apps/web/src/composables/useMyTheme.ts`), `utf8`)
    const panel = readFileSync(resolve(process.cwd(), `apps/web/src/components/layout/LayoutStylePanel.vue`), `utf8`)

    expect(panel).toContain(`myTheme.apply(item.id)`)
    expect(panel).toContain(`myTheme.rename(item)`)
    expect(panel).toContain(`myTheme.remove(item)`)
    expect(composable).toContain(`action: { label: \`撤销\``)
    expect(composable).toContain(`undoRemove`)
    expect(composable).toContain(`LEGACY_PRESET_MIGRATED_KEY`)
    expect(composable).not.toContain(`removeItem(LEGACY_PRESET_STORAGE_KEY`)
  })

  it(`第一层五套映射现有主题且 24 套与别名仍在`, () => {
    const theme = readFileSync(resolve(process.cwd(), `packages/shared/src/configs/theme.ts`), `utf8`)
    const themeCss = readFileSync(resolve(process.cwd(), `packages/shared/src/configs/theme-css/index.ts`), `utf8`)
    const themeMapKeys = [...themeCss.matchAll(/^\s+'([a-z]+)'\s*:/gm)].map(match => match[1])

    expect(theme).toContain(`featuredThemeOptions`)
    expect(theme).toContain(`label: \`专栏\`, value: \`default\``)
    expect(theme).toContain(`label: \`科技\`, value: \`blueprint\``)
    expect(theme).toContain(`label: \`教程\`, value: \`sequence\``)
    expect(theme).toContain(`label: \`克制\`, value: \`minimalist\``)
    expect(theme).toContain(`label: \`中式\`, value: \`ink\``)
    expect(theme).toContain(`export const legacyThemeAliasMap`)
    expect(themeMapKeys).toHaveLength(24)
    expect(themeMapKeys).toEqual(expect.arrayContaining([`default`, `insight`, `cyber`, `vermilion`]))
  })
})
