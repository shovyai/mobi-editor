import type { ThemeName } from '@mobi/shared/configs'
import type { ThemeChangeSource } from '@/utils/library'
import type { ThemeChangeMetadata, ThemeTrialSession } from '@/utils/theme-trial'
import { applyTheme } from '@mobi/core'
import { useThemeStore } from '@/stores/theme'
import { trackEvent } from '@/utils/telemetry'
import {
  buildTrialApplyConfig,
  createPreviewGate,
  nextTrialSession,
  planThemeChangeMetadata,
  planThemeTrialTelemetry,
} from '@/utils/theme-trial'

export const useThemeTrialStore = defineStore(`theme-trial`, () => {
  const themeStore = useThemeStore()
  const session = ref<ThemeTrialSession | null>(null)
  const gate = createPreviewGate()
  const isActive = computed(() => Boolean(session.value))
  let chain = Promise.resolve()

  function onEscape(event: KeyboardEvent) {
    if (event.key !== `Escape`)
      return
    void cancel()
  }

  function listenEscape(on: boolean) {
    if (typeof window === `undefined`)
      return
    window.removeEventListener(`keydown`, onEscape)
    if (on)
      window.addEventListener(`keydown`, onEscape)
  }

  function enqueue(run: () => Promise<void>) {
    chain = chain.then(run, run)
    return chain
  }

  async function preview(themeName: ThemeName, source: ThemeChangeSource) {
    if (session.value?.currentPreview === themeName) {
      session.value = nextTrialSession(session.value, themeName, source, themeStore.theme)
      return
    }

    session.value = nextTrialSession(session.value, themeName, source, themeStore.theme)
    listenEscape(true)
    const token = gate.next()
    const config = buildTrialApplyConfig({
      themeName,
      fontFamily: themeStore.fontFamily,
      fontSize: themeStore.fontSize,
      isUseIndent: themeStore.isUseIndent,
      isUseJustify: themeStore.isUseJustify,
      lineHeight: themeStore.lineHeight,
    })

    await enqueue(async () => {
      if (!gate.isCurrent(token))
        return
      await applyTheme(config)
      if (gate.isCurrent(token) || session.value)
        return
      await themeStore.applyCurrentTheme()
    })
  }

  function finish(outcome: `commit` | `cancel`) {
    const current = session.value
    gate.invalidate()
    session.value = null
    listenEscape(false)
    const telemetry = planThemeTrialTelemetry(current, outcome)
    if (telemetry)
      trackEvent(`theme_trial`, telemetry.props)
    return current
  }

  async function cancel() {
    if (!session.value)
      return
    finish(`cancel`)
    await enqueue(() => themeStore.applyCurrentTheme())
  }

  function commit(): ThemeChangeMetadata | undefined {
    const current = session.value
    if (!current)
      return undefined
    const metadata = planThemeChangeMetadata(current)
    finish(`commit`)
    return metadata
  }

  return {
    session,
    isActive,
    preview,
    cancel,
    commit,
  }
})
