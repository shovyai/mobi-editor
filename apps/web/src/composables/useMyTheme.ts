import type { ThemeName } from '@mobi/shared/configs'
import type { CustomTheme, CustomThemeStyle, ThemeDraft } from '@/utils/theme-designer'
import { getThemeDefaultPrimaryColor } from '@mobi/shared/configs'
import { useEditorStore } from '@/stores/editor'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useThemeDesignerStore } from '@/stores/themeDesigner'
import { createClientId } from '@/utils/id'
import { loadStylePresets, toPlainSnapshot } from '@/utils/style-panel'
import { trackEvent } from '@/utils/telemetry'
import { migrateStylePresets } from '@/utils/theme-designer'
import { toast } from '@/utils/toast'

const LEGACY_PRESET_STORAGE_KEY = `mobi_savedStylePresets`
const LEGACY_PRESET_MIGRATED_KEY = `mobi_stylePresetsMigrated`

type DeletedMyTheme = NonNullable<ReturnType<ReturnType<typeof useThemeDesignerStore>[`deleteCustomTheme`]>>

/**
 * 「我的主题」：把当前整套样式存下来，随时一键套回去。
 * 存的是样式快照（主色、字号、行距、小标题、代码块、公众号开关）加上设计器里已有的微调值。
 */
export function useMyTheme() {
  const themeStore = useThemeStore()
  const designerStore = useThemeDesignerStore()
  const editorStore = useEditorStore()
  const renderStore = useRenderStore()
  const { customThemes } = storeToRefs(designerStore)

  function refreshPreview() {
    themeStore.updateCodeTheme()
    renderStore.render(renderStore.resolvePreviewContent(editorStore.getContent()))
  }

  function captureStyle(): CustomThemeStyle {
    return toPlainSnapshot({
      fontFamily: themeStore.fontFamily,
      fontSize: themeStore.fontSize,
      primaryColor: String(themeStore.primaryColor),
      primaryColorSource: themeStore.primaryColorSource === `theme` ? `theme` : `manual`,
      lineHeight: themeStore.lineHeight,
      headingStyles: { ...themeStore.headingStyles },
      isUseIndent: themeStore.isUseIndent,
      isUseJustify: themeStore.isUseJustify,
      codeBlockTheme: themeStore.codeBlockTheme,
      codeBlockFrame: themeStore.codeBlockFrame,
      codeBlockTone: themeStore.codeBlockTone,
      isShowCodeLanguage: themeStore.isShowCodeLanguage,
      isShowLineNumber: themeStore.isShowLineNumber,
      isCiteStatus: themeStore.isCiteStatus,
      isCountStatus: themeStore.isCountStatus,
      legend: themeStore.legend,
    })
  }

  /** 返回 null 表示保存成功，否则是要给用户看的原因 */
  function saveCurrent(rawName: string): string | null {
    const name = rawName.trim()
    if (!name)
      return `主题名称不能为空`
    if (designerStore.isNameTaken(name))
      return `已经有同名主题了`

    designerStore.saveDraftAsNew(name, captureStyle())
    toast.success(`已存为我的主题「${name}」`)
    trackEvent(`style_adjust`, { control: `my_theme_save`, surface: `layout` })
    return null
  }

  /** 把一份草稿加一份样式快照整套铺回编辑器；没有快照就按旧版「只换版式」处理 */
  async function restore(draft: ThemeDraft, style: CustomThemeStyle | null) {
    designerStore.replaceDraft(draft, false)
    themeStore.theme = draft.baseTheme as ThemeName

    if (style) {
      themeStore.fontFamily = style.fontFamily
      themeStore.fontSize = style.fontSize
      themeStore.restorePrimaryColorState(style.primaryColor, style.primaryColorSource)
      themeStore.lineHeight = style.lineHeight
      themeStore.headingStyles = { ...style.headingStyles }
      themeStore.isUseIndent = style.isUseIndent
      themeStore.isUseJustify = style.isUseJustify
      themeStore.codeBlockTheme = style.codeBlockTheme
      themeStore.codeBlockFrame = style.codeBlockFrame
      themeStore.codeBlockTone = style.codeBlockTone
      themeStore.isShowCodeLanguage = style.isShowCodeLanguage
      themeStore.isShowLineNumber = style.isShowLineNumber
      themeStore.isCiteStatus = style.isCiteStatus
      themeStore.isCountStatus = style.isCountStatus
      themeStore.legend = style.legend
    }
    else {
      // 只存了微调值的旧主题：主色回到主题自带，小标题清空
      themeStore.restorePrimaryColorState(getThemeDefaultPrimaryColor(draft.baseTheme as ThemeName), `theme`)
      themeStore.headingStyles = {}
    }

    await themeStore.applyCurrentTheme()
    refreshPreview()
  }

  async function apply(id: string) {
    const target = customThemes.value.find(item => item.id === id)
    if (!target)
      return

    // 套用会覆盖当前没存的样式，给一次撤销的机会
    const before = { draft: toPlainSnapshot(designerStore.draft), style: captureStyle() }
    await restore({
      sourceId: target.id,
      name: target.name,
      baseTheme: target.baseTheme,
      tokens: toPlainSnapshot(target.tokens),
    }, target.style ?? null)
    toast.success(`已套用「${target.name}」`, {
      duration: 5000,
      action: { label: `撤销`, onClick: () => void restore(before.draft, before.style) },
    })
    trackEvent(`style_adjust`, { control: `my_theme_apply`, surface: `layout` })
  }

  function rename(item: CustomTheme) {
    const name = window.prompt(`请输入新的主题名称`, item.name)?.trim()
    if (!name || name === item.name)
      return

    if (designerStore.isNameTaken(name, item.id)) {
      toast.error(`已经有同名主题了`)
      return
    }

    designerStore.renameCustomTheme(item.id, name)
    toast.success(`已重命名为「${name}」`)
  }

  function undoRemove(removal: DeletedMyTheme) {
    designerStore.restoreCustomTheme(removal)
    toast.success(`主题「${removal.item.name}」已恢复`)
  }

  function remove(item: CustomTheme) {
    const removal = designerStore.deleteCustomTheme(item.id)
    if (!removal)
      return

    void themeStore.applyCurrentTheme()
    toast.success(`主题「${item.name}」已删除`, {
      duration: 5000,
      action: { label: `撤销`, onClick: () => undoRemove(removal) },
    })
  }

  /** 旧版「方案」存在本机，只迁一次，原数据留着不删 */
  function migrateLegacyPresets() {
    try {
      if (localStorage.getItem(LEGACY_PRESET_MIGRATED_KEY))
        return

      const migrated = migrateStylePresets(
        loadStylePresets(localStorage, LEGACY_PRESET_STORAGE_KEY),
        customThemes.value,
        Date.now(),
        createClientId,
      )
      designerStore.addCustomThemes(migrated)
      localStorage.setItem(LEGACY_PRESET_MIGRATED_KEY, `1`)
      if (migrated.length)
        trackEvent(`style_adjust`, { control: `my_theme_migrate`, surface: `layout`, count: migrated.length })
    }
    catch (error) {
      console.error(`[my-theme] 迁移旧方案失败：`, error)
    }
  }

  return { customThemes, apply, saveCurrent, rename, remove, migrateLegacyPresets }
}
