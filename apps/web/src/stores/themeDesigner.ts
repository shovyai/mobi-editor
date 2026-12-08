import type {
  CustomTheme,
  CustomThemeStyle,
  ThemeDraft,
} from '@/utils/theme-designer'
import { addPrefix } from '@/utils'
import { createClientId } from '@/utils/id'
import { store } from '@/utils/storage'
import { removeSavedItem, restoreSavedItem } from '@/utils/style-panel'
import { trackEvent } from '@/utils/telemetry'
import {
  cloneThemeTokens,
  countThemeTokens,
  generateThemeOverrideCSS,
  sanitizeCustomThemeStyle,
  sanitizeThemeTokens,
} from '@/utils/theme-designer'
import {
  createHistoryState,
  pushHistory as pushHistoryState,
} from '@/utils/theme-designer/history'

const HISTORY_LIMIT = 60

interface DeletedCustomTheme {
  item: CustomTheme
  index: number
}

function createEmptyDraft(baseTheme: string): ThemeDraft {
  return {
    sourceId: null,
    name: ``,
    baseTheme,
    tokens: {},
  }
}

function cloneThemeDraft(source: ThemeDraft): ThemeDraft {
  return {
    sourceId: source.sourceId,
    name: source.name,
    baseTheme: source.baseTheme,
    tokens: cloneThemeTokens(source.tokens),
  }
}

function normalizeCustomTheme(raw: Partial<CustomTheme>): CustomTheme {
  const now = Date.now()
  return {
    id: typeof raw.id === `string` && raw.id ? raw.id : createClientId(),
    name: typeof raw.name === `string` && raw.name.trim() ? raw.name.trim() : `未命名主题`,
    baseTheme: typeof raw.baseTheme === `string` ? raw.baseTheme : `default`,
    tokens: sanitizeThemeTokens(raw.tokens),
    ...(raw.style ? { style: sanitizeCustomThemeStyle(raw.style) } : {}),
    createdAt: typeof raw.createdAt === `number` ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === `number` ? raw.updatedAt : now,
  }
}

/**
 * 主题可视化编辑器 Store
 * 只负责 token 草稿、自定义主题的增删改查和覆盖层 CSS 的生成，
 * 不直接依赖 theme store，由 theme store 反向读取 overrideCSS
 */
export const useThemeDesignerStore = defineStore(`themeDesigner`, () => {
  const customThemes = store.reactive<CustomTheme[]>(addPrefix(`custom_themes`), [])
  const draft = store.reactive<ThemeDraft>(addPrefix(`theme_designer_draft`), createEmptyDraft(`default`))

  customThemes.value = (Array.isArray(customThemes.value) ? customThemes.value : []).map(normalizeCustomTheme)
  draft.value = {
    sourceId: typeof draft.value?.sourceId === `string` ? draft.value.sourceId : null,
    name: typeof draft.value?.name === `string` ? draft.value.name : ``,
    baseTheme: typeof draft.value?.baseTheme === `string` ? draft.value.baseTheme : `default`,
    tokens: sanitizeThemeTokens(draft.value?.tokens),
  }

  const history = ref(createHistoryState<ThemeDraft>())

  const overrideCSS = computed(() => generateThemeOverrideCSS(draft.value.tokens))
  const hasCodeBackgroundOverride = computed(() => `background` in (draft.value.tokens.codeBlock || {}))
  const hasCodeTextOverride = computed(() => `textColor` in (draft.value.tokens.codeBlock || {}))

  function checkpoint() {
    history.value = pushHistoryState(history.value, cloneThemeDraft(draft.value), HISTORY_LIMIT)
  }

  function replaceDraft(next: ThemeDraft, recordHistory = true) {
    if (recordHistory)
      checkpoint()

    draft.value = {
      sourceId: typeof next.sourceId === `string` ? next.sourceId : null,
      name: typeof next.name === `string` ? next.name : ``,
      baseTheme: typeof next.baseTheme === `string` ? next.baseTheme : `default`,
      tokens: sanitizeThemeTokens(next.tokens),
    }
  }

  /**
   * 同步基础主题：用户在样式面板里换了内置主题时调用，可视化调整会保留在新主题之上
   */
  function setBaseTheme(baseTheme: string) {
    if (draft.value.baseTheme === baseTheme)
      return

    draft.value = { ...draft.value, baseTheme }
  }

  function detachSource() {
    if (draft.value.sourceId === null)
      return

    draft.value = { ...draft.value, sourceId: null }
  }

  function isNameTaken(name: string, exceptId?: string) {
    return customThemes.value.some(item => item.name === name.trim() && item.id !== exceptId)
  }

  function saveDraftAsNew(name: string, style?: CustomThemeStyle): CustomTheme {
    const now = Date.now()
    const created: CustomTheme = {
      id: createClientId(),
      name: name.trim(),
      baseTheme: draft.value.baseTheme,
      tokens: cloneThemeTokens(draft.value.tokens),
      ...(style ? { style } : {}),
      createdAt: now,
      updatedAt: now,
    }

    customThemes.value = [created, ...customThemes.value]
    draft.value = { ...draft.value, sourceId: created.id, name: created.name }
    trackEvent(`style_adjust`, { control: `custom_layout_save`, surface: `panel`, tokens: countThemeTokens(created.tokens) })

    return created
  }

  /** 把迁移来的旧方案并入我的主题 */
  function addCustomThemes(items: CustomTheme[]) {
    if (!items.length)
      return

    customThemes.value = [...items, ...customThemes.value]
  }

  function renameCustomTheme(id: string, name: string) {
    customThemes.value = customThemes.value.map(item => item.id === id
      ? { ...item, name: name.trim(), updatedAt: Date.now() }
      : item)

    if (draft.value.sourceId === id) {
      draft.value = { ...draft.value, name: name.trim() }
    }
  }

  function deleteCustomTheme(id: string): DeletedCustomTheme | null {
    const result = removeSavedItem(customThemes.value, item => item.id === id)
    if (!result)
      return null

    customThemes.value = result.items

    if (draft.value.sourceId === id) {
      draft.value = { ...draft.value, sourceId: null }
    }

    return result.removal
  }

  function restoreCustomTheme(removal: DeletedCustomTheme) {
    if (customThemes.value.some(item => item.id === removal.item.id))
      return

    customThemes.value = restoreSavedItem(customThemes.value, removal)
  }

  return {
    // State
    customThemes,
    draft,

    // Getters
    overrideCSS,
    hasCodeBackgroundOverride,
    hasCodeTextOverride,

    // Actions
    replaceDraft,
    checkpoint,
    setBaseTheme,
    detachSource,
    isNameTaken,
    saveDraftAsNew,
    addCustomThemes,
    renameCustomTheme,
    deleteCustomTheme,
    restoreCustomTheme,
  }
})
