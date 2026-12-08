import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { rankPresetsByRecent } from '@/utils/account-profile'
import {
  canShowFloatingBar,
  collectSameKindTargets,
  cyclePresetId,
  floatBarLabel,
  FOLLOW_THEME_PRESET_NAME,
  inferSourceKind,
  nativeMarkdownToState,
  PASTE_CAVEAT_BADGE,
  planTrialCommit,
  planTrialWrite,
  sameKindActionLabel,
  shouldHandleFloatHotkey,
  sourceKindLabel,
  supportsSameKind,
  TRIAL_COUNT_STEPS,
  visiblePresetWindow,
} from '@/utils/blocks/floating-bar'
import { buildPresetThumbnailHtml } from '@/utils/blocks/preset-thumbnail'
import {
  blockCategories,
  buildBlockMarkup,
  getBlockPreset,
  parseBlockEntries,
} from '@/utils/blocks/registry'
import { mediaLayoutPresets } from '@/utils/image-layouts'
import { PREVIEW_BLOCK_PICK_HINT } from '@/utils/preview-text'
import { bucketCount } from '@/utils/telemetry'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

const headingCategory = blockCategories.find(item => item.id === `heading`)!
const quoteCategory = blockCategories.find(item => item.id === `quote`)!
const listCategory = blockCategories.find(item => item.id === `list`)!

describe(`浮层标签`, () => {
  it(`原生未换样式显示类别 · 跟随主题`, () => {
    expect(sourceKindLabel(`heading-2`, `heading`)).toBe(`二级标题`)
    expect(floatBarLabel({
      category: `heading`,
      sourceKind: `heading-2`,
    })).toBe(`二级标题 · ${FOLLOW_THEME_PRESET_NAME}`)
    expect(floatBarLabel({
      category: `quote`,
      sourceKind: `quote`,
    })).toBe(`引用 · ${FOLLOW_THEME_PRESET_NAME}`)
  })

  it(`已套预设显示类别 · 预设名`, () => {
    expect(floatBarLabel({
      category: `heading`,
      sourceKind: `heading-2`,
      presetId: `heading-signal-banner`,
      presetName: `信号通栏`,
    })).toBe(`二级标题 · 信号通栏`)
  })
})

describe(`◀ ▶ 循环`, () => {
  it(`序列与 rankPresetsByRecent 一致并循环，原生可回到跟随主题`, () => {
    const ranked = rankPresetsByRecent(
      headingCategory.presets,
      [`heading-ceremony-rules`, `heading-signal-banner`],
    ).map(item => item.id)

    expect(ranked[0]).toBe(`heading-ceremony-rules`)
    expect(ranked[1]).toBe(`heading-signal-banner`)

    expect(cyclePresetId(ranked, null, 1, true)).toBe(ranked[0])
    expect(cyclePresetId(ranked, ranked[0], -1, true)).toBeNull()
    expect(cyclePresetId(ranked, ranked[0], 1, true)).toBe(ranked[1])
    expect(cyclePresetId(ranked, ranked[ranked.length - 1], 1, true)).toBeNull()
    expect(cyclePresetId(ranked, ranked[ranked.length - 1], 1, false)).toBe(ranked[0])
    expect(cyclePresetId(ranked, ranked[0], -1, false)).toBe(ranked[ranked.length - 1])
  })
})

describe(`试穿写入计划`, () => {
  it(`试穿期间不带 toast 文案、合成历史、不记 block_apply`, () => {
    expect(planTrialWrite()).toEqual({
      message: undefined,
      composeHistory: true,
      trackApply: false,
    })
  })

  it(`结束且有变时记一条 block_apply，带 source 与 trials 分桶`, () => {
    const commit = planTrialCommit({
      startPresetId: null,
      currentPresetId: `heading-signal-banner`,
      switches: 5,
      source: `float`,
    })
    expect(commit.track).toBe(true)
    expect(commit.props).toEqual({
      source: `float`,
      trials: bucketCount(5, TRIAL_COUNT_STEPS),
    })
    expect(commit.props?.trials).toBe(`5-7`)
  })

  it(`无变不记`, () => {
    expect(planTrialCommit({
      startPresetId: null,
      currentPresetId: null,
      switches: 2,
      source: `float`,
    }).track).toBe(false)
    expect(planTrialCommit({
      startPresetId: `heading-signal-banner`,
      currentPresetId: `heading-signal-banner`,
      switches: 4,
      source: `library`,
    }).track).toBe(false)
  })

  it(`还原目标是起始 presetId`, () => {
    const startPresetId = null
    const afterStep = cyclePresetId(
      headingCategory.presets.map(item => item.id),
      startPresetId,
      1,
      true,
    )
    expect(afterStep).not.toBe(startPresetId)
    expect(startPresetId).toBeNull()
  })
})

describe(`同款`, () => {
  it(`标题、引用、列表可同款，分隔线不行`, () => {
    expect(supportsSameKind(`heading`, `heading-2`)).toBe(true)
    expect(supportsSameKind(`quote`, `quote`)).toBe(true)
    expect(supportsSameKind(`list`, `list-ul`)).toBe(true)
    expect(supportsSameKind(`divider`, `divider`)).toBe(false)
    expect(sameKindActionLabel(`heading-2`, `heading`)).toBe(`全篇二级标题都用这个`)
    expect(inferSourceKind({ category: `heading` })).toBe(`heading-2`)
  })

  it(`同款替换 N 处从后往前，原生与同类 md-block 一起收`, () => {
    const preset = getBlockPreset(`heading-signal-banner`)!
    const state = headingCategory.createDefaultState(preset)
    state.title = `已换成板块`
    state.subtitle = ``
    state.number = ``
    const block = buildBlockMarkup(preset, state)
    const content = [
      block,
      ``,
      `## 还是原生甲`,
      ``,
      `一段话`,
      ``,
      `## 还是原生乙`,
    ].join(`\n`)

    const targets = collectSameKindTargets(content, {
      category: `heading`,
      sourceKind: `heading-2`,
    })

    expect(targets.length).toBeGreaterThanOrEqual(3)
    expect(targets.map(item => item.from)).toEqual(
      [...targets].sort((left, right) => right.from - left.from).map(item => item.from),
    )
    expect(targets.some(item => item.type === `block`)).toBe(true)
    expect(targets.filter(item => item.type === `native`)).toHaveLength(2)
    expect(parseBlockEntries(content)).toHaveLength(1)
  })

  it(`原生 Markdown 能填回板块字段`, () => {
    const preset = quoteCategory.presets[0]
    const quoteState = nativeMarkdownToState(`quote`, `> 打开就要看见成品。`, preset)
    expect(quoteState.quote).toContain(`打开就要看见成品`)

    const headingState = nativeMarkdownToState(`heading`, `## 先看成稿，再动手改`, headingCategory.presets[0])
    expect(headingState.title).toBe(`先看成稿，再动手改`)

    const listState = nativeMarkdownToState(`list`, `- 甲\n- 乙`, listCategory.presets[0])
    expect(listState.item1).toBe(`甲`)
    expect(listState.item2).toBe(`乙`)
  })
})

describe(`贴完会变`, () => {
  it(`pasteCaveat 只有 scroll-window 有值，七类板块预设都没有`, () => {
    expect(PASTE_CAVEAT_BADGE).toBe(`贴完会变`)
    const scroll = mediaLayoutPresets.find(item => item.id === `scroll-window`)
    expect(scroll?.pasteCaveat).toBeTruthy()
    expect(mediaLayoutPresets.filter(item => item.pasteCaveat).map(item => item.id)).toEqual([`scroll-window`])
    expect(blockCategories.flatMap(item => item.presets).every(item => !item.pasteCaveat)).toBe(true)
  })
})

describe(`浮层出现条件与键盘`, () => {
  it(`手机端不出浮层`, () => {
    expect(canShowFloatingBar({ isMobile: true, hasBlockSelection: true, hasMediaTarget: false })).toBe(false)
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: true, hasMediaTarget: false })).toBe(true)
    // 图文排版入口退场（config/retired-features.ts）：只有图片被点中时不出浮条；恢复开关后回到 true
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: false, hasMediaTarget: true })).toBe(false)
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: false, hasMediaTarget: true }, false)).toBe(true)
    expect(canShowFloatingBar({ isMobile: false, hasBlockSelection: false, hasMediaTarget: false })).toBe(false)
  })

  it(`焦点在 CodeMirror 时方向键不被浮层拦`, () => {
    expect(shouldHandleFloatHotkey(`ArrowRight`, { floatHasFocus: false })).toBe(false)
    expect(shouldHandleFloatHotkey(`ArrowLeft`, { floatHasFocus: false })).toBe(false)
    expect(shouldHandleFloatHotkey(`Enter`, { floatHasFocus: false })).toBe(false)
    expect(shouldHandleFloatHotkey(`ArrowRight`, { floatHasFocus: true })).toBe(true)
    expect(shouldHandleFloatHotkey(`Escape`, { floatHasFocus: false })).toBe(true)
    expect(shouldHandleFloatHotkey(`Escape`, { floatHasFocus: true })).toBe(true)
  })
})

describe(`接线`, () => {
  it(`首次提示文案改成连着试`, () => {
    expect(PREVIEW_BLOCK_PICK_HINT).toBe(`点这里换样子，◀ ▶ 连着试`)
  })

  it(`浮层挂在预览容器内、#output 之外，手机端不渲染`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    const bar = readSource(`apps/web/src/components/editor/FloatingBlockBar.vue`)

    expect(editor).toContain(`<FloatingBlockBar`)
    expect(editor).toContain(`id="output"`)
    expect(editor.indexOf(`<FloatingBlockBar`)).toBeGreaterThan(editor.indexOf(`id="output"`))
    expect(editor).toContain(`v-if="!isMobile`)
    expect(bar).toContain(`floating-block-bar`)
    expect(bar).not.toContain(`id="output"`)
    expect(bar).toContain(`换排版`)
    expect(bar).toContain(`同款`)
    expect(bar).toContain(FOLLOW_THEME_PRESET_NAME)
    expect(bar).toContain(`只这一处`)
    expect(bar).toContain(`openLibraryPage`)
    expect(bar).not.toContain(`openBlockInspector`)
  })

  it(`试穿走 applyPreset trial，结束才记 block_apply`, () => {
    const workspace = readSource(`apps/web/src/components/editor/HeadingBlockWorkspace.vue`)
    const trial = readSource(`apps/web/src/stores/blockTrial.ts`)

    expect(workspace).toContain(`function applyPreset(`)
    expect(workspace).toContain(`function applyPresetToAllSameKind`)
    expect(workspace).toContain(`trial: true`)
    expect(workspace).toContain(`composeHistory: true`)
    expect(trial).toContain(`scope: \`all\``)
    expect(trial).toContain(`source:`)
    expect(trial).toContain(`trials`)
    expect(trial).toContain(`cancel`)
  })

  it(`方向键在 CodeMirror 焦点时不 preventDefault`, () => {
    const editor = readSource(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`shouldHandleFloatHotkey`)
    expect(editor).toContain(`floatHasFocus`)
    expect(editor).toContain(`.cm-editor`)
  })

  it(`收藏写 favoriteBlockPresets`, () => {
    const profile = readSource(`apps/web/src/utils/account-profile.ts`)
    const store = readSource(`apps/web/src/stores/accountProfile.ts`)
    expect(profile).toContain(`favoriteBlockPresets`)
    expect(profile).toContain(`toggleFavoriteBlockPreset`)
    expect(store).toContain(`toggleFavoriteBlockPreset`)
  })
})

describe(`visiblePresetWindow`, () => {
  const ids = [`a`, `b`, `c`, `d`, `e`, `f`, `g`]

  it(`中间：当前项尽量居中，最多 5 个`, () => {
    const window = visiblePresetWindow(ids, `d`, 5, false)
    expect(window).toEqual([`b`, `c`, `d`, `e`, `f`])
    expect(window).toHaveLength(5)
    expect(window[2]).toBe(`d`)
  })

  it(`开头：左侧不足时向右补齐`, () => {
    expect(visiblePresetWindow(ids, `a`, 5, false)).toEqual([`a`, `b`, `c`, `d`, `e`])
    expect(visiblePresetWindow(ids, `b`, 5, false)).toEqual([`a`, `b`, `c`, `d`, `e`])
  })

  it(`末尾：右侧不足时向左补齐`, () => {
    expect(visiblePresetWindow(ids, `g`, 5, false)).toEqual([`c`, `d`, `e`, `f`, `g`])
    expect(visiblePresetWindow(ids, `f`, 5, false)).toEqual([`c`, `d`, `e`, `f`, `g`])
  })

  it(`少于 5：原样返回全部槽位`, () => {
    expect(visiblePresetWindow([`a`, `b`, `c`], `b`, 5, false)).toEqual([`a`, `b`, `c`])
    expect(visiblePresetWindow([`a`], `a`, 5, false)).toEqual([`a`])
    expect(visiblePresetWindow([], null, 5, false)).toEqual([])
  })

  it(`含 native：null 槽表示跟随主题，当前 native 时在窗口内`, () => {
    const withNative = visiblePresetWindow([`a`, `b`, `c`, `d`, `e`, `f`], null, 5, true)
    expect(withNative).toEqual([null, `a`, `b`, `c`, `d`])
    expect(withNative).toContain(null)

    const currentC = visiblePresetWindow([`a`, `b`, `c`, `d`, `e`, `f`], `c`, 5, true)
    expect(currentC).toEqual([`a`, `b`, `c`, `d`, `e`])
    expect(currentC).toContain(`c`)

    const currentLast = visiblePresetWindow([`a`, `b`, `c`, `d`, `e`, `f`], `f`, 5, true)
    expect(currentLast).toEqual([`b`, `c`, `d`, `e`, `f`])
    expect(currentLast.at(-1)).toBe(`f`)
  })

  it(`未知 current：从序列开头取最多 5 个`, () => {
    expect(visiblePresetWindow(ids, `not-in-list`, 5, false)).toEqual([`a`, `b`, `c`, `d`, `e`])
    expect(visiblePresetWindow(ids, `not-in-list`, 5, true)).toEqual([null, `a`, `b`, `c`, `d`])
    expect(visiblePresetWindow(ids, null, 5, false)).toEqual([`a`, `b`, `c`, `d`, `e`])
  })

  it(`任意窗口长度不超过 size，已知 current 时包含它`, () => {
    const samples: Array<[string[], string | null, boolean]> = [
      [ids, `d`, false],
      [ids, `a`, false],
      [ids, `g`, false],
      [[`a`, `b`], `b`, true],
      [ids, `missing`, false],
    ]
    for (const [list, current, includeNative] of samples) {
      const window = visiblePresetWindow(list, current, 5, includeNative)
      expect(window.length).toBeLessThanOrEqual(5)
      const slots = includeNative ? [null, ...list] : [...list]
      if (slots.includes(current))
        expect(window).toContain(current)
    }
  })
})

describe(`缩略图工具与浮层缩略图带接线`, () => {
  it(`共享 thumbnail 工具用默认态预览稿并降级纹路`, () => {
    const preset = getBlockPreset(`heading-signal-banner`)!
    const html = buildPresetThumbnailHtml(preset)
    const source = readSource(`apps/web/src/utils/blocks/preset-thumbnail.ts`)

    expect(html).toContain(`md-block`)
    expect(html).toContain(`heading-signal-banner`)
    expect(source).toContain(`buildBlockMarkup(preset, state, true)`)
    expect(source).toContain(`applyWechatPreviewTextureDowngradeToHtml`)
  })

  it(`库列卡片与浮层缩略图带共用 preset-thumbnail，不再各写一份 markup`, () => {
    const cards = readSource(`apps/web/src/components/library/BlockPresetCardList.vue`)
    const strip = readSource(`apps/web/src/components/editor/BlockPresetStrip.vue`)

    expect(cards).toContain(`buildPresetThumbnailHtml`)
    expect(cards).toContain(`@/utils/blocks/preset-thumbnail`)
    expect(cards).not.toContain(`buildBlockMarkup`)
    expect(cards).not.toContain(`applyWechatPreviewTextureDowngradeToHtml`)

    expect(strip).toContain(`buildPresetThumbnailHtml`)
    expect(strip).toContain(`@/utils/blocks/preset-thumbnail`)
    expect(strip).not.toContain(`useBlockTrialStore`)
    expect(strip).not.toContain(`trackEvent`)
  })

  it(`blockPresetStrip 最多 5 槽、选中 data 属性、点击 emit，不复制 trial 状态`, () => {
    const strip = readSource(`apps/web/src/components/editor/BlockPresetStrip.vue`)

    expect(strip).toMatch(/slice\(\s*0\s*,\s*5\s*\)/)
    expect(strip).toContain(`data-selected`)
    expect(strip).toContain(`min-width: 56px`)
    expect(strip).toMatch(/overflow-x:\s*auto/)
    expect(strip).toContain(`emit(\`select\``)
    expect(strip).toContain(`emit(\`selectNative\``)
    expect(strip).toContain(`FOLLOW_THEME_PRESET_NAME`)
    expect(strip).not.toContain(`session`)
    expect(strip).not.toContain(`applyPreset`)
  })

  it(`floatingBlockBar 标签可展开缩略图带，Esc/Enter/方向键仍走试穿`, () => {
    const bar = readSource(`apps/web/src/components/editor/FloatingBlockBar.vue`)

    expect(bar).toContain(`aria-expanded`)
    expect(bar).toContain(`展开样式缩略图`)
    expect(bar).toContain(`BlockPresetStrip`)
    expect(bar).toContain(`visiblePresetWindow`)
    expect(bar).toContain(`currentRankedPresets`)
    expect(bar).toContain(`trialStore.step`)
    expect(bar).toContain(`trialStore.commit`)
    expect(bar).toContain(`trialStore.cancel`)
    expect(bar).toContain(`applyPreset(preset, { source: \`float\` })`)
    expect(bar).toContain(`selectNativeTrial`)
    expect(bar).toContain(`ArrowLeft`)
    expect(bar).toContain(`ArrowRight`)
    expect(bar).toContain(`Enter`)
    expect(bar).toContain(`Escape`)
    expect(bar).not.toContain(`trackEvent`)
    expect(bar).not.toContain(`recommend`)
    expect(bar).not.toContain(`typesafe`)
  })

  it(`公开 selectNativeTrial 后回到 native 仍可 cancel/commit，历史合成一条`, () => {
    const trial = readSource(`apps/web/src/stores/blockTrial.ts`)
    const nativeFn = trial.match(/function selectNativeTrial\([\s\S]*?\n {2}function /)?.[0] ?? ``

    expect(trial).toContain(`function selectNativeTrial`)
    expect(trial).toMatch(/selectNativeTrial,/)
    expect(nativeFn).toContain(`beginIfNeeded`)
    expect(nativeFn).toContain(`restoreNative`)
    expect(nativeFn).not.toContain(`commit(`)
    expect(nativeFn).not.toContain(`cancel(`)

    const restoreFn = trial.match(/function restoreNative\([\s\S]*?\n {2}function /)?.[0] ?? ``
    expect(restoreFn).toContain(`planTrialWrite`)
    expect(restoreFn).toContain(`composeHistory`)
    expect(trial).toContain(`function cancel`)
    expect(trial).toContain(`function commit`)
    expect(trial).not.toContain(`block_trial`)
    expect(trial).not.toContain(`strip_open`)
  })
})

const SYNTHETIC_PRESET_ID = `test-only-paste-caveat`
const SYNTHETIC_PASTE_CAVEAT = `测试贴完会变：固定高度会失效`

interface FloatBarHarness {
  preset: {
    id: string
    category: 'heading'
    name: string
    description: string
    cue: string
    fields: []
    palette: Record<string, string>
    thumbnail: Record<string, string>
    pasteCaveat: string
  }
  selection: {
    category: 'heading'
    from: number
    to: number
    state: { title: string }
    title: string
    presetId: string
    sourceKind: string
  }
  ranked: []
  calls: unknown[]
  profile?: { favoriteBlockPresets: string[] }
}

const floatBarHarness: FloatBarHarness = {
  preset: {
    id: SYNTHETIC_PRESET_ID,
    category: `heading`,
    name: `仅测试角标`,
    description: `只存在于测试`,
    cue: `只存在于测试`,
    fields: [],
    palette: {
      primary: `#111111`,
      secondary: `#222222`,
      ink: `#333333`,
      muted: `#444444`,
      surface: `#ffffff`,
      border: `#cccccc`,
    },
    thumbnail: {
      background: `#ffffff`,
      foreground: `#111111`,
      accent: `#0000ff`,
    },
    pasteCaveat: SYNTHETIC_PASTE_CAVEAT,
  },
  selection: {
    category: `heading`,
    from: 1,
    to: 20,
    state: { title: `测试标题` },
    title: `测试标题`,
    presetId: SYNTHETIC_PRESET_ID,
    sourceKind: `heading-2`,
  },
  ranked: [],
  calls: [],
}

function buttonByText(root: ParentNode, text: string) {
  return [...root.querySelectorAll(`button`)].find(button => button.textContent?.includes(text))
}

describe(`浮层运行时`, () => {
  const requireFromRoot = createRequire(resolve(process.cwd(), `package.json`))
  const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
  let server: { close: () => Promise<void> } | undefined
  let app: { unmount: () => void, use: (plugin: object) => void, mount: (el: Element) => unknown } | undefined
  let container: HTMLDivElement | undefined
  let nextTick: () => Promise<void> = async () => {}

  async function clickControl(element: Element | undefined) {
    if (!element)
      throw new Error(`找不到可点击的控件`)
    element.dispatchEvent(new MouseEvent(`click`, { bubbles: true }))
    await nextTick()
  }

  beforeAll(async () => {
    Object.assign(globalThis, { __MOBI_FLOAT_BAR_HARNESS__: floatBarHarness })
    const vite = await import(pathToFileURL(requireFromWeb.resolve(`vite`)).href) as typeof import('vite')
    const compiler = createRequire(requireFromWeb.resolve(`@vitejs/plugin-vue`))(`@vue/compiler-sfc`) as typeof import('@vue/compiler-sfc')
    const typescript = requireFromRoot(`typescript`) as typeof import('typescript')
    const webRoot = resolve(process.cwd(), `apps/web`)

    server = await vite.createServer({
      root: webRoot,
      configFile: false,
      logLevel: `error`,
      cacheDir: `/tmp/mobi-float-bar-vitest`,
      clearScreen: false,
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        preTransformRequests: false,
      },
      appType: `custom`,
      optimizeDeps: { noDiscovery: true, include: [] },
      define: {
        'process.env.NODE_ENV': JSON.stringify(`test`),
        '__VUE_OPTIONS_API__': `true`,
        '__VUE_PROD_DEVTOOLS__': `false`,
        '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__': `false`,
      },
      resolve: {
        alias: { '@': resolve(webRoot, `src`) },
        conditions: [`import`, `module`, `browser`, `default`],
      },
      ssr: {
        noExternal: true,
        resolve: {
          conditions: [`import`, `module`, `browser`, `default`],
          externalConditions: [`import`, `module`, `browser`, `default`],
        },
      },
      plugins: [
        {
          name: `mock-float-stores`,
          enforce: `pre`,
          resolveId(source) {
            const id = source.replaceAll(`\\`, `/`)
            const virtual: Record<string, string> = {
              blockTrial: `\0virtual:mock-block-trial`,
              blockSelection: `\0virtual:mock-block-selection`,
              accountProfile: `\0virtual:mock-account-profile`,
              ui: `\0virtual:mock-ui`,
            }
            for (const [name, virtualId] of Object.entries(virtual)) {
              if (id === `@/stores/${name}` || id.endsWith(`/stores/${name}`) || id.endsWith(`/stores/${name}.ts`))
                return virtualId
            }
            return null
          },
          load(id) {
            const sources: Record<string, string> = {
              '\0virtual:mock-block-trial': `
                import { ref } from 'vue'
                import { defineStore } from 'pinia'
                export const useBlockTrialStore = defineStore('task34c-block-trial', () => {
                  const harness = globalThis.__MOBI_FLOAT_BAR_HARNESS__
                  const mediaTarget = ref(null)
                  const session = ref(null)
                  function currentPreset() { return harness.preset }
                  function currentRankedPresets() { return harness.ranked }
                  function setFloatFocus() {}
                  function step(direction) { harness.calls.push(['step', direction]) }
                  function applyPreset(preset, options) { harness.calls.push(['applyPreset', preset && preset.id, options]) }
                  function selectNativeTrial() { harness.calls.push(['selectNativeTrial']) }
                  function commit() { harness.calls.push(['commit']) }
                  function cancel() { harness.calls.push(['cancel']) }
                  function applyPresetToAllSameKind() { harness.calls.push(['applyPresetToAllSameKind']) }
                  function restoreToPlainMarkdown() { harness.calls.push(['restoreToPlainMarkdown']) }
                  return { mediaTarget, session, currentPreset, currentRankedPresets, setFloatFocus, step, applyPreset, selectNativeTrial, commit, cancel, applyPresetToAllSameKind, restoreToPlainMarkdown }
                })
              `,
              '\0virtual:mock-block-selection': `
                import { ref } from 'vue'
                import { defineStore } from 'pinia'
                export const useBlockSelectionStore = defineStore('task34c-block-selection', () => {
                  const harness = globalThis.__MOBI_FLOAT_BAR_HARNESS__
                  const selection = ref(harness.selection)
                  return { selection }
                })
              `,
              '\0virtual:mock-account-profile': `
                import { reactive } from 'vue'
                import { defineStore } from 'pinia'
                export const useAccountProfileStore = defineStore('task34c-account-profile', () => {
                  const harness = globalThis.__MOBI_FLOAT_BAR_HARNESS__
                  const currentProfile = reactive({ favoriteBlockPresets: [] })
                  harness.profile = currentProfile
                  function toggleBlockPresetFavorite(id) {
                    harness.calls.push(['toggleBlockPresetFavorite', id])
                    const list = currentProfile.favoriteBlockPresets
                    const index = list.indexOf(id)
                    if (index >= 0) list.splice(index, 1)
                    else list.push(id)
                  }
                  return { currentProfile, toggleBlockPresetFavorite }
                })
              `,
              '\0virtual:mock-ui': `
                export function useUIStore() {
                  const harness = globalThis.__MOBI_FLOAT_BAR_HARNESS__
                  return {
                    openLibraryPage(page, category, mediaBlockIndex) {
                      harness.calls.push(['openLibraryPage', page, category, mediaBlockIndex])
                    },
                  }
                }
              `,
            }
            return sources[id] ?? null
          },
        },
        {
          name: `vue-client-sfc`,
          async transform(code, id) {
            const filename = id.split(`?`)[0] ?? id
            if (!filename.endsWith(`.vue`))
              return null
            const parsed = compiler.parse(code, { filename })
            if (parsed.errors.length)
              throw new Error(parsed.errors.map(String).join(`\n`))
            const scopeId = `data-v-${filename.replace(/\W/g, ``).slice(-8)}`
            const script = compiler.compileScript(parsed.descriptor, { id: scopeId })
            const template = compiler.compileTemplate({
              id: scopeId,
              filename,
              source: parsed.descriptor.template?.content ?? ``,
              scoped: false,
              compilerOptions: { bindingMetadata: script.bindings },
            })
            if (template.errors.length)
              throw new Error(template.errors.map(String).join(`\n`))
            const templateImport = template.code.match(/^import\s[\s\S]*?from\s+["']vue["']\s*/)?.[0] ?? ``
            const assembled = [
              `import { computed, nextTick, ref, watch } from 'vue'`,
              `import { storeToRefs } from 'pinia'`,
              templateImport,
              script.content.replace(`export default`, `const __sfc_main =`),
              template.code.slice(templateImport.length),
              `__sfc_main.render = render`,
              `export default __sfc_main`,
            ].join(`\n`)
            return {
              code: typescript.transpileModule(assembled, {
                compilerOptions: {
                  module: typescript.ModuleKind.ESNext,
                  target: typescript.ScriptTarget.ESNext,
                },
                fileName: filename.replace(/\.vue$/, `.ts`),
              }).outputText,
              map: null,
            }
          },
        },
      ],
    })

    const loaded = await server.ssrLoadModule(`/src/components/editor/FloatingBlockBar.vue`) as { default: object }
    const vue = await server.ssrLoadModule(`vue`) as {
      createApp: (component: object, props: object) => { unmount: () => void, use: (plugin: object) => void, mount: (el: Element) => unknown }
      nextTick: () => Promise<void>
    }
    const piniaMod = await server.ssrLoadModule(`pinia`) as {
      createPinia: () => object
      setActivePinia: (pinia: object) => void
    }
    nextTick = vue.nextTick
    Object.assign(server, { component: loaded.default, vue, piniaMod })
  }, 60_000)

  beforeEach(async () => {
    floatBarHarness.calls.length = 0
    floatBarHarness.profile?.favoriteBlockPresets.splice(0)
    const runtime = server as {
      close: () => Promise<void>
      component?: object
      vue?: { createApp: (component: object, props: object) => { unmount: () => void, use: (plugin: object) => void, mount: (el: Element) => unknown } }
      piniaMod?: { createPinia: () => object, setActivePinia: (pinia: object) => void }
    }
    app?.unmount()
    container?.remove()
    const pinia = runtime.piniaMod!.createPinia()
    runtime.piniaMod!.setActivePinia(pinia)
    container = document.createElement(`div`)
    document.body.appendChild(container)
    app = runtime.vue!.createApp(runtime.component!, {
      top: 8,
      left: 8,
      onClose: () => floatBarHarness.calls.push([`close`]),
    })
    app.use(pinia)
    app.mount(container)
    await nextTick()
  })

  afterAll(async () => {
    app?.unmount()
    container?.remove()
    await server?.close()
    delete (globalThis as { __MOBI_FLOAT_BAR_HARNESS__?: FloatBarHarness }).__MOBI_FLOAT_BAR_HARNESS__
  })

  it(`synthetic preset 显示贴完会变，点击后展开再收起`, async () => {
    expect(getBlockPreset(SYNTHETIC_PRESET_ID)).toBeUndefined()
    expect(blockCategories.flatMap(item => item.presets).some(item => item.id === SYNTHETIC_PRESET_ID)).toBe(false)

    const badge = container?.querySelector(`.paste-caveat-badge`)
    expect(badge).toBeTruthy()
    expect(badge?.textContent?.trim()).toBe(PASTE_CAVEAT_BADGE)
    expect(badge?.getAttribute(`title`)).toBe(floatBarHarness.preset.pasteCaveat)
    expect(badge?.getAttribute(`aria-expanded`)).toBe(`false`)
    expect(container?.querySelector(`.floating-block-bar__caveat`)).toBeNull()

    await clickControl(badge ?? undefined)
    expect(badge?.getAttribute(`aria-expanded`)).toBe(`true`)
    expect(container?.querySelector(`.floating-block-bar__caveat`)?.textContent).toBe(SYNTHETIC_PASTE_CAVEAT)

    await clickControl(badge ?? undefined)
    expect(badge?.getAttribute(`aria-expanded`)).toBe(`false`)
    expect(container?.querySelector(`.floating-block-bar__caveat`)).toBeNull()
  })

  it(`收藏、同款、进库列、还原接到对应动作`, async () => {
    const favorite = container?.querySelector(`[title="收藏"]`)
    expect(favorite).toBeTruthy()
    expect(favorite?.hasAttribute(`disabled`)).toBe(false)
    await clickControl(favorite ?? undefined)
    expect(container?.querySelector(`[title="取消收藏"]`)).toBeTruthy()
    expect(floatBarHarness.calls).toContainEqual([`toggleBlockPresetFavorite`, SYNTHETIC_PRESET_ID])
    await clickControl(container?.querySelector(`[title="取消收藏"]`) ?? undefined)
    expect(container?.querySelector(`[title="收藏"]`)).toBeTruthy()

    await clickControl(buttonByText(container!, `同款`))
    const menu = container?.querySelector(`.floating-block-bar__menu`)
    expect(menu?.textContent).toContain(`全篇二级标题都用这个`)
    expect(menu?.textContent).toContain(`只这一处`)
    await clickControl(buttonByText(menu!, `全篇二级标题都用这个`))
    expect(floatBarHarness.calls).toContainEqual([`applyPresetToAllSameKind`])
    expect(container?.querySelector(`.floating-block-bar__menu`)).toBeNull()

    await clickControl(buttonByText(container!, `同款`))
    const reopened = container?.querySelector(`.floating-block-bar__menu`)
    const sameKindCalls = floatBarHarness.calls.filter(call => Array.isArray(call) && call[0] === `applyPresetToAllSameKind`).length
    await clickControl(buttonByText(reopened!, `只这一处`))
    expect(container?.querySelector(`.floating-block-bar__menu`)).toBeNull()
    expect(floatBarHarness.calls.filter(call => Array.isArray(call) && call[0] === `applyPresetToAllSameKind`)).toHaveLength(sameKindCalls)

    await clickControl(container?.querySelector(`[title="在库列里看这一类"]`) ?? undefined)
    expect(floatBarHarness.calls).toContainEqual([`openLibraryPage`, `block`, `heading`, undefined])

    await clickControl(buttonByText(container!, `还原`))
    expect(floatBarHarness.calls).toContainEqual([`restoreToPlainMarkdown`])
    expect(floatBarHarness.calls).toContainEqual([`close`])
  })
})
