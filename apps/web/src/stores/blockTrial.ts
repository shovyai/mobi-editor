import type { PreviewBlockSelection } from '@/stores/blockSelection'
import type { TrialSource } from '@/utils/blocks/floating-bar'
import type { BlockPreset, BlockState } from '@/utils/blocks/types'
import { armBlockFieldEditJoin, resetBlockFieldEditJoin } from '@mobi/shared/editor'
import { filterVisibleBlockPresets } from '@/config/retired-features'
import { useAccountProfileStore } from '@/stores/accountProfile'
import { useBlockSelectionStore } from '@/stores/blockSelection'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useThemeTrialStore } from '@/stores/themeTrial'
import { rankPresetsByRecent } from '@/utils/account-profile'
import {
  attachBlockSourceKind,
  collectSameKindTargets,
  cyclePresetId,
  inferSourceKind,
  nativeMarkdownToState,
  planTrialCommit,
  planTrialWrite,
  selectionTitle,
  sourceKindLabel,
  supportsSameKind,
  TRIAL_COUNT_STEPS,
} from '@/utils/blocks/floating-bar'
import { blockStateToPlainMarkdown } from '@/utils/blocks/plain-markdown'
import {
  blockCategories,
  buildBlockMarkup,
  getBlockCategory,
  getBlockPreset,
} from '@/utils/blocks/registry'
import { bucketCount, trackEvent } from '@/utils/telemetry'

export interface MediaFloatTarget {
  kind: `media` | `image`
  index: number
}

interface BlockTrialSession {
  startPresetId: string | null
  currentPresetId: string | null
  startRaw: string
  startContent: string
  startState: BlockState
  startSelection: PreviewBlockSelection
  switches: number
  source: TrialSource
  rankedIds: string[]
  includeNative: boolean
  category: PreviewBlockSelection[`category`]
  sourceKind?: string
}

export const useBlockTrialStore = defineStore(`block-trial`, () => {
  const editorStore = useEditorStore()
  const postStore = usePostStore()
  const renderStore = useRenderStore()
  const profileStore = useAccountProfileStore()
  const blockSelectionStore = useBlockSelectionStore()

  const session = ref<BlockTrialSession | null>(null)
  const mediaTarget = ref<MediaFloatTarget | null>(null)
  const floatHasFocus = ref(false)
  const switches = computed(() => session.value?.switches ?? 0)
  let scrollLock: ((run: () => void) => void) | null = null

  const isActive = computed(() => Boolean(session.value))

  function setScrollLock(lock: ((run: () => void) => void) | null) {
    scrollLock = lock
  }

  function setFloatFocus(value: boolean) {
    floatHasFocus.value = value
  }

  function setMediaTarget(target: MediaFloatTarget | null) {
    mediaTarget.value = target
  }

  function clearMedia() {
    mediaTarget.value = null
  }

  function withLock(run: () => void) {
    if (scrollLock) {
      scrollLock(run)
      return
    }
    run()
  }

  function persistLiveContent() {
    const nextContent = editorStore.getContent()
    if (postStore.currentPost)
      postStore.updatePostContent(postStore.currentPost.id, nextContent)
    renderStore.render(nextContent)
    return nextContent
  }

  function rankedIdsFor(categoryId: string) {
    const category = getBlockCategory(categoryId)
    if (!category)
      return [] as string[]
    // 浮条左右切换时也不轮到退场的预设；当前这块自己的预设留着，切走后还能切回来
    const currentId = session.value?.startPresetId ?? blockSelectionStore.selection?.presetId
    return rankPresetsByRecent(
      filterVisibleBlockPresets(category.presets, [currentId]),
      profileStore.currentProfile?.recentBlockPresets,
    ).map(item => item.id)
  }

  function beginIfNeeded(source: TrialSource) {
    useThemeTrialStore().cancel()
    if (session.value)
      return session.value
    const selection = blockSelectionStore.selection
    if (!selection)
      return null
    const content = editorStore.getContent()
    const next: BlockTrialSession = {
      startPresetId: selection.presetId ?? null,
      currentPresetId: selection.presetId ?? null,
      startRaw: content.slice(selection.from, selection.to),
      startContent: content,
      startState: { ...selection.state },
      startSelection: {
        ...selection,
        state: { ...selection.state },
      },
      switches: 0,
      source,
      rankedIds: rankedIdsFor(selection.category),
      includeNative: !selection.presetId,
      category: selection.category,
      sourceKind: inferSourceKind(selection),
    }
    session.value = next
    resetBlockFieldEditJoin()
    return next
  }

  function syncSelection(
    preset: BlockPreset | null,
    range: { from: number, to: number },
    state: BlockState,
    sourceKind?: string,
    sourceOrdinal?: number,
  ) {
    const selection = blockSelectionStore.selection
    const categoryId = preset?.category ?? selection?.category
    if (!categoryId)
      return
    blockSelectionStore.select({
      category: categoryId,
      from: range.from,
      to: range.to,
      presetId: preset?.id,
      state: { ...state },
      title: preset ? selectionTitle(state, preset.name) : (selection?.title ?? ``),
      sourceKind: sourceKind ?? session.value?.sourceKind ?? selection?.sourceKind,
      sourceOrdinal: sourceOrdinal ?? selection?.sourceOrdinal,
    })
  }

  function replaceRangeWith(
    from: number,
    to: number,
    text: string,
    composeHistory: boolean,
  ) {
    return editorStore.replaceRange(from, to, text, {
      preserveBlockSelection: true,
      composeHistory,
    }) ?? { from, to: from + text.length }
  }

  function writePreset(preset: BlockPreset, state: BlockState, source: TrialSource) {
    const selection = blockSelectionStore.selection
    if (!selection)
      return
    const plan = planTrialWrite()
    const sourceKind = session.value?.sourceKind ?? inferSourceKind(selection)
    const markup = attachBlockSourceKind(buildBlockMarkup(preset, state), sourceKind)
    const nextRange = replaceRangeWith(selection.from, selection.to, markup, plan.composeHistory)
    persistLiveContent()
    syncSelection(preset, nextRange, state, sourceKind, selection.sourceOrdinal)
    armBlockFieldEditJoin()
    if (session.value) {
      session.value.currentPresetId = preset.id
      session.value.switches += 1
      session.value.source = source
    }
  }

  function restoreNative() {
    const current = session.value
    const selection = blockSelectionStore.selection
    if (!current || !selection)
      return
    const plan = planTrialWrite()
    const nextRange = replaceRangeWith(
      selection.from,
      selection.to,
      current.startRaw,
      plan.composeHistory,
    )
    persistLiveContent()
    blockSelectionStore.select({
      ...current.startSelection,
      from: nextRange.from,
      to: nextRange.to,
      presetId: undefined,
      state: { ...current.startState },
    })
    armBlockFieldEditJoin()
    current.currentPresetId = null
    current.switches += 1
    current.source = `float`
  }

  function selectNativeTrial() {
    const selection = blockSelectionStore.selection
    if (!selection)
      return
    withLock(() => {
      const current = beginIfNeeded(`float`)
      if (!current?.includeNative)
        return
      if (current.currentPresetId === null)
        return
      restoreNative()
    })
  }

  function applyPreset(preset: BlockPreset, options: { source?: TrialSource, state?: BlockState } = {}) {
    const selection = blockSelectionStore.selection
    if (!selection)
      return
    const source = options.source ?? `library`
    withLock(() => {
      beginIfNeeded(source)
      if (session.value?.currentPresetId === preset.id && selection.presetId === preset.id)
        return
      const state = { ...(options.state ?? selection.state) }
      writePreset(preset, state, source)
    })
  }

  function step(direction: -1 | 1) {
    const selection = blockSelectionStore.selection
    if (!selection)
      return
    withLock(() => {
      const current = beginIfNeeded(`float`)
      if (!current)
        return
      const nextId = cyclePresetId(
        current.rankedIds,
        current.currentPresetId,
        direction,
        current.includeNative,
      )
      if (nextId === current.currentPresetId)
        return
      if (nextId === null) {
        restoreNative()
        return
      }
      const preset = getBlockPreset(nextId)
      if (!preset)
        return
      writePreset(preset, { ...current.startState, ...selection.state }, `float`)
    })
  }

  watch(() => blockSelectionStore.selection, (next) => {
    if (!next && session.value)
      commit({ close: false })
  })

  function commit(options: { toast?: boolean, track?: boolean, close?: boolean } = {}) {
    const current = session.value
    if (!current) {
      if (options.close !== false)
        floatHasFocus.value = false
      return
    }
    const reverted = editorStore.getContent() === current.startContent
    const plan = reverted
      ? { track: false as const }
      : planTrialCommit(current)
    const shouldTrack = options.track !== false && plan.track
    const shouldToast = options.toast !== false && plan.track
    if (shouldTrack && current.currentPresetId && plan.props) {
      const preset = getBlockPreset(current.currentPresetId)
      profileStore.rememberBlockPreset(current.currentPresetId)
      trackEvent(`block_apply`, {
        category: current.category,
        preset: current.currentPresetId,
        source: plan.props.source,
        trials: plan.props.trials,
      })
      if (shouldToast && preset) {
        toast.success(`${sourceKindLabel(current.sourceKind, current.category)}已换成「${preset.name}」`)
      }
    }
    session.value = null
    if (options.close !== false)
      floatHasFocus.value = false
  }

  function drop() {
    session.value = null
    floatHasFocus.value = false
    mediaTarget.value = null
  }

  function cancel() {
    const current = session.value
    withLock(() => {
      if (current && current.currentPresetId !== current.startPresetId) {
        editorStore.undoEdit()
        const live = editorStore.getContent()
        if (live !== current.startContent) {
          editorStore.importContent(current.startContent, { preserveBlockSelection: true })
        }
        persistLiveContent()
        blockSelectionStore.select({
          ...current.startSelection,
          state: { ...current.startState },
        })
      }
      session.value = null
      floatHasFocus.value = false
    })
  }

  function adoptCurrentAsStart() {
    const selection = blockSelectionStore.selection
    if (!session.value || !selection)
      return
    session.value.startPresetId = selection.presetId ?? null
    session.value.currentPresetId = selection.presetId ?? null
    session.value.switches = 0
    session.value.startRaw = editorStore.getContent().slice(selection.from, selection.to)
    session.value.startContent = editorStore.getContent()
    session.value.startState = { ...selection.state }
    session.value.startSelection = { ...selection, state: { ...selection.state } }
    session.value.includeNative = !selection.presetId
  }

  function applyPresetToAllSameKind(preset?: BlockPreset, state?: BlockState) {
    const selection = blockSelectionStore.selection
    if (!selection)
      return
    const sourceKind = inferSourceKind(selection)
    if (!supportsSameKind(selection.category, sourceKind) || !sourceKind)
      return
    const activePreset = preset
      ?? (selection.presetId ? getBlockPreset(selection.presetId) : null)
      ?? (session.value?.currentPresetId ? getBlockPreset(session.value.currentPresetId) : null)
    if (!activePreset) {
      toast.success(`先用 ◀ ▶ 选一个样子`)
      return
    }

    withLock(() => {
      beginIfNeeded(`float`)
      const content = editorStore.getContent()
      const targets = collectSameKindTargets(content, {
        category: selection.category,
        sourceKind,
      })
      if (targets.length === 0)
        return

      if (!session.value)
        resetBlockFieldEditJoin()

      const category = getBlockCategory(selection.category)
      const templateState = { ...(state ?? selection.state) }
      let count = 0
      let currentRange = { from: selection.from, to: selection.to }

      for (const target of targets) {
        const targetState = target.type === `block` && target.state
          ? { ...target.state }
          : nativeMarkdownToState(selection.category, target.raw, activePreset)
        if (category) {
          const defaults = category.createDefaultState(activePreset)
          Object.keys(defaults).forEach((key) => {
            if (!(key in targetState))
              targetState[key] = defaults[key]
          })
        }
        if (templateState.fontScale != null && targetState.fontScale == null)
          targetState.fontScale = templateState.fontScale
        const markup = attachBlockSourceKind(buildBlockMarkup(activePreset, targetState), sourceKind)
        const joining = Boolean(session.value) || count > 0
        const nextRange = replaceRangeWith(target.from, target.to, markup, joining)
        if (count === 0)
          armBlockFieldEditJoin()
        if (target.from === selection.from || (
          selection.from >= target.from && selection.from < target.to
        )) {
          currentRange = nextRange
        }
        count += 1
      }

      persistLiveContent()
      syncSelection(activePreset, currentRange, templateState, sourceKind, selection.sourceOrdinal)
      toast.success(`已把 ${count} 处${sourceKindLabel(sourceKind, selection.category)}换成「${activePreset.name}」`)
      trackEvent(`block_apply`, {
        category: activePreset.category,
        preset: activePreset.id,
        scope: `all`,
        count: bucketCount(count, TRIAL_COUNT_STEPS),
      })
      profileStore.rememberBlockPreset(activePreset.id)
      adoptCurrentAsStart()
    })
  }

  function restoreToPlainMarkdown() {
    const selection = blockSelectionStore.selection
    if (!selection?.presetId)
      return
    const markdown = blockStateToPlainMarkdown(selection.category, selection.state)
    withLock(() => {
      replaceRangeWith(selection.from, selection.to, markdown, false)
      persistLiveContent()
      session.value = null
      blockSelectionStore.clear()
      floatHasFocus.value = false
      toast.success(`已还原为普通文本，会跟随当前主题`)
    })
  }

  function currentPreset(): BlockPreset | undefined {
    const id = session.value?.currentPresetId ?? blockSelectionStore.selection?.presetId
    return id ? getBlockPreset(id) : undefined
  }

  function currentRankedPresets() {
    const categoryId = session.value?.category ?? blockSelectionStore.selection?.category
    if (!categoryId)
      return [] as BlockPreset[]
    const category = blockCategories.find(item => item.id === categoryId)
    if (!category)
      return [] as BlockPreset[]
    const ids = session.value?.rankedIds ?? rankedIdsFor(categoryId)
    const map = new Map(category.presets.map(item => [item.id, item]))
    return ids.map(id => map.get(id)).filter((item): item is BlockPreset => Boolean(item))
  }

  return {
    session,
    mediaTarget,
    floatHasFocus,
    switches,
    isActive,
    setScrollLock,
    setFloatFocus,
    setMediaTarget,
    clearMedia,
    beginIfNeeded,
    applyPreset,
    selectNativeTrial,
    step,
    commit,
    cancel,
    drop,
    applyPresetToAllSameKind,
    restoreToPlainMarkdown,
    currentPreset,
    currentRankedPresets,
  }
})
