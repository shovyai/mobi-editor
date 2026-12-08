import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getThemeDefaultPrimaryColor } from '@mobi/shared/configs'
import { describe, expect, it, vi } from 'vitest'
import { bucketCount } from '@/utils/telemetry'
import {
  bucketThemeTrials,
  buildTrialApplyConfig,
  commitThemeSelection,
  createPreviewGate,
  nextTrialSession,
  planThemeChangeMetadata,
  planThemeTrialTelemetry,
  relatedTargetStaysInThemeEntry,
  THEME_TRIAL_COUNT_STEPS,
} from '@/utils/theme-trial'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`主题试穿计划函数`, () => {
  it(`预览参数模拟正式切换，且不改正式 theme / headingStyles / primaryColorSource`, () => {
    const official = {
      theme: `default`,
      headingStyles: { h2: `border-left` as const },
      primaryColorSource: `manual` as const,
      primaryColor: `#ff4d4f`,
      fontFamily: `'PingFang SC', sans-serif`,
      fontSize: `16px`,
      isUseIndent: true,
      isUseJustify: true,
      recentThemes: [`default`],
      draft: { sourceId: `custom-1`, baseTheme: `default`, tokens: { h2: { color: `#111` } } },
    }

    const config = buildTrialApplyConfig({
      themeName: `blueprint`,
      fontFamily: official.fontFamily,
      fontSize: official.fontSize,
      isUseIndent: official.isUseIndent,
      isUseJustify: official.isUseJustify,
    })

    expect(config.themeName).toBe(`blueprint`)
    expect(config.overridesCSS).toBe(``)
    expect(config.variables.primaryColor).toBe(getThemeDefaultPrimaryColor(`blueprint`))
    expect(config.variables.headingStyles).toEqual({})
    expect(config.variables.fontFamily).toBe(official.fontFamily)
    expect(config.variables.fontSize).toBe(official.fontSize)
    expect(config.variables.isUseIndent).toBe(true)
    expect(config.variables.isUseJustify).toBe(true)

    expect(official.theme).toBe(`default`)
    expect(official.headingStyles).toEqual({ h2: `border-left` })
    expect(official.primaryColorSource).toBe(`manual`)
    expect(official.primaryColor).toBe(`#ff4d4f`)
    expect(official.recentThemes).toEqual([`default`])
    expect(official.draft).toEqual({ sourceId: `custom-1`, baseTheme: `default`, tokens: { h2: { color: `#111` } } })
  })

  it(`只有候选 id 真变化时 switches + 1，悬停当前主题不算切换`, () => {
    const firstSame = nextTrialSession(null, `default`, `quickbar`, `default`)
    expect(firstSame).toEqual({
      startTheme: `default`,
      currentPreview: `default`,
      source: `quickbar`,
      switches: 0,
    })

    const firstOther = nextTrialSession(null, `blueprint`, `quickbar`, `default`)
    expect(firstOther.switches).toBe(1)
    expect(firstOther.currentPreview).toBe(`blueprint`)

    const sameAgain = nextTrialSession(firstOther, `blueprint`, `more`, `default`)
    expect(sameAgain.switches).toBe(1)
    expect(sameAgain.source).toBe(`more`)

    const second = nextTrialSession(firstOther, `sequence`, `quickbar`, `default`)
    expect(second.switches).toBe(2)
    expect(second.currentPreview).toBe(`sequence`)
    expect(second.startTheme).toBe(`default`)
  })

  it(`过期预览不覆盖最后一次`, async () => {
    const gate = createPreviewGate()
    const applied: string[] = []
    let releaseSlow: () => void = () => {}
    const slow = new Promise<void>((resolve) => {
      releaseSlow = resolve
    })

    async function preview(id: string, ready: Promise<void>) {
      const token = gate.next()
      await ready
      if (!gate.isCurrent(token))
        return
      applied.push(id)
    }

    const stale = preview(`old`, slow)
    const latest = preview(`new`, Promise.resolve())
    await latest
    releaseSlow()
    await stale

    expect(applied).toEqual([`new`])
  })

  it(`cancel 恢复走 applyCurrentTheme，不写正式 theme`, () => {
    const store = readSource(`apps/web/src/stores/themeTrial.ts`)
    expect(store).toContain(`applyCurrentTheme`)
    expect(store).toContain(`finish(\`cancel\`)`)
    expect(store).not.toContain(`themeStore.theme =`)
    expect(store).not.toContain(`localStorage`)
    expect(store).not.toContain(`rememberRecentTheme`)
    expect(store).not.toContain(`replaceDraft`)
    expect(store).not.toMatch(/from ['"]@\/stores\/blockTrial/)
  })

  it(`commit 只调用 themeChanged 一次`, () => {
    const applyOfficial = vi.fn()
    const session = nextTrialSession(null, `ink`, `quickbar`, `default`)

    commitThemeSelection(session, `ink`, `quickbar`, applyOfficial)

    expect(applyOfficial).toHaveBeenCalledTimes(1)
    expect(applyOfficial).toHaveBeenCalledWith(`ink`, `quickbar`, {
      from: `default`,
      trials: bucketThemeTrials(1),
    })
  })

  it(`switches 按 0/1/2/3/5/8/13 分桶`, () => {
    expect(THEME_TRIAL_COUNT_STEPS).toEqual([0, 1, 2, 3, 5, 8, 13])
    expect(bucketThemeTrials(0)).toBe(bucketCount(0, [0, 1, 2, 3, 5, 8, 13]))
    expect(bucketThemeTrials(1)).toBe(`1-1`)
    expect(bucketThemeTrials(2)).toBe(`2-2`)
    expect(bucketThemeTrials(3)).toBe(`3-4`)
    expect(bucketThemeTrials(4)).toBe(`3-4`)
    expect(bucketThemeTrials(5)).toBe(`5-7`)
    expect(bucketThemeTrials(8)).toBe(`8-12`)
    expect(bucketThemeTrials(13)).toBe(`>=13`)
  })

  it(`无切换不记事件`, () => {
    const idle = nextTrialSession(null, `default`, `quickbar`, `default`)
    expect(planThemeTrialTelemetry(idle, `cancel`)).toBeNull()
    expect(planThemeTrialTelemetry(idle, `commit`)).toBeNull()
    expect(planThemeChangeMetadata(idle)).toEqual({ from: `default` })

    const switched = nextTrialSession(null, `ink`, `library`, `default`)
    expect(planThemeTrialTelemetry(switched, `commit`)).toEqual({
      event: `theme_trial`,
      props: {
        source: `library`,
        outcome: `commit`,
        trials: `1-1`,
      },
    })
    expect(planThemeTrialTelemetry(null, `cancel`)).toBeNull()
  })

  it(`相邻主题卡之间的 pointerleave / blur 不恢复`, () => {
    document.body.innerHTML = `<div data-theme-id="default"><span class="inner"></span></div>`
    const inner = document.querySelector(`.inner`)
    expect(relatedTargetStaysInThemeEntry(inner)).toBe(true)
    expect(relatedTargetStaysInThemeEntry(document.body)).toBe(false)
    expect(relatedTargetStaysInThemeEntry(null)).toBe(false)
  })
})

describe(`主题试穿接线与互斥`, () => {
  it(`共享 store 用 applyTheme 临时注入，预览路径不记 theme_change`, () => {
    const store = readSource(`apps/web/src/stores/themeTrial.ts`)
    const change = readSource(`apps/web/src/composables/useThemeChange.ts`)

    expect(store).toContain(`applyTheme`)
    expect(store).toContain(`createPreviewGate`)
    expect(store).toContain(`Escape`)
    expect(store).toContain(`trackEvent(\`theme_trial\``)
    expect(store).not.toContain(`trackEvent(\`theme_change\``)
    expect(change).toContain(`previewTheme`)
    expect(change).toContain(`commitTheme`)
    expect(change).toContain(`from`)
    expect(change).toContain(`trials`)
    expect(change).toMatch(/trackEvent\(`theme_change`/)
  })

  it(`blockTrial.beginIfNeeded 单向取消 themeTrial，themeTrial 不反向 import`, () => {
    const blockTrial = readSource(`apps/web/src/stores/blockTrial.ts`)
    const themeTrial = readSource(`apps/web/src/stores/themeTrial.ts`)
    const change = readSource(`apps/web/src/composables/useThemeChange.ts`)

    expect(blockTrial).toContain(`useThemeTrialStore`)
    expect(blockTrial).toContain(`beginIfNeeded`)
    expect(blockTrial).toMatch(/beginIfNeeded[\s\S]*cancel\(/)
    expect(themeTrial).not.toContain(`useBlockTrialStore`)
    expect(change).toContain(`commit({ close: false })`)
  })
})
