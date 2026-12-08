import type { ThemeName } from '@mobi/shared/configs'
import type { ThemeChangeSource } from '@/utils/library'
import type { ThemeChangeMetadata } from '@/utils/theme-trial'
import { getThemeDefaultPrimaryColor } from '@mobi/shared/configs'
import { nextTick } from 'vue'
import { useBlockTrialStore } from '@/stores/blockTrial'
import { useEditorStore } from '@/stores/editor'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useThemeDesignerStore } from '@/stores/themeDesigner'
import { useThemeTrialStore } from '@/stores/themeTrial'
import { playPreviewSettle } from '@/utils/motion'
import { trackEvent } from '@/utils/telemetry'
import { relatedTargetStaysInThemeEntry } from '@/utils/theme-trial'

export function useThemeChange() {
  const themeStore = useThemeStore()
  const themeDesignerStore = useThemeDesignerStore()
  const editorStore = useEditorStore()
  const renderStore = useRenderStore()
  const themeTrialStore = useThemeTrialStore()
  const blockTrialStore = useBlockTrialStore()

  function themeChanged(value: ThemeName, source: ThemeChangeSource, metadata?: ThemeChangeMetadata) {
    const from = metadata?.from ?? themeStore.theme
    if (themeStore.theme === value && !themeDesignerStore.draft.sourceId) {
      themeStore.applyCurrentTheme()
      return
    }

    themeDesignerStore.checkpoint()
    themeDesignerStore.replaceDraft({
      sourceId: null,
      name: ``,
      baseTheme: value,
      tokens: {},
    }, false)
    themeStore.theme = value
    themeStore.restorePrimaryColorState(getThemeDefaultPrimaryColor(value), `theme`)
    themeStore.headingStyles = {}
    themeStore.rememberRecentTheme(value)
    themeStore.applyCurrentTheme()
    themeStore.updateCodeTheme()
    renderStore.render(renderStore.resolvePreviewContent(editorStore.getContent()))
    // 预览内容换完之后再落一下；悬停试穿（previewTheme）不走这里，不会闪
    nextTick(() => playPreviewSettle(document.getElementById(`output`)))
    trackEvent(`theme_change`, {
      theme: value,
      source,
      from,
      ...(metadata?.trials ? { trials: metadata.trials } : {}),
    })
  }

  function settleBlockTrial() {
    if (blockTrialStore.isActive)
      blockTrialStore.commit({ close: false })
  }

  function previewTheme(value: ThemeName, source: ThemeChangeSource) {
    settleBlockTrial()
    return themeTrialStore.preview(value, source)
  }

  function restoreTheme() {
    return themeTrialStore.cancel()
  }

  function restoreThemeIfLeft(event: PointerEvent | FocusEvent) {
    if (relatedTargetStaysInThemeEntry(event.relatedTarget))
      return
    return restoreTheme()
  }

  function commitTheme(value: ThemeName, source: ThemeChangeSource) {
    settleBlockTrial()
    const metadata = themeTrialStore.commit()
    themeChanged(value, source, metadata)
  }

  return { themeChanged, previewTheme, restoreTheme, restoreThemeIfLeft, commitTheme }
}
