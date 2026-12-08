import type { ThemeName } from '@mobi/shared/configs'
import type { LayoutStage } from '@/services/ai/layout'
import type { LayoutPlan, PlanBlock } from '@/utils/ai/layout-plan'
import type { LayoutProfile } from '@/utils/ai/layout-tags/vocabulary'
import type { TextUnit } from '@/utils/ai/segment'
import { themeOptions } from '@mobi/shared/configs'
import { computed, nextTick, ref } from 'vue'
import { ensureAiReady } from '@/composables/useAiGate'
import { useContentChangeConfirm } from '@/composables/useContentChangeConfirm'
import { useThemeChange } from '@/composables/useThemeChange'
import { AI_ERROR_TEXT, AI_MAX_INPUT_CHARS, AiRequestError } from '@/services/ai/client'
import { requestLayoutPlan } from '@/services/ai/layout'
import { useEditorStore } from '@/stores/editor'
import { usePostStore } from '@/stores/post'
import { getLayoutPreset } from '@/utils/ai/layout-catalog'
import { buildLayoutEdits } from '@/utils/ai/layout-plan'
import { segmentContent } from '@/utils/ai/segment'
import { buildBlockMarkup } from '@/utils/blocks/registry'
import { playPreviewSettle } from '@/utils/motion'

export type LayoutPhase = `idle` | `loading` | `ready` | `error`
/** 加载中的细分阶段：先识别文章画像，再搭配版式 */
export type LayoutStageState = `idle` | LayoutStage

/** 加载区按阶段显示的提示 */
export const LAYOUT_STAGE_TEXT: Record<LayoutStage, string> = {
  profile: `正在识别文章风格…`,
  compose: `正在搭配版式…`,
}

const WARMTH_CHIP = { 暖: `偏暖`, 冷: `偏冷`, 中性色: `中性色` } as const

export interface ProfileChip {
  key: string
  text: string
}

/** 画像展示用的只读小标签：文章类型、话题、气质、情绪、密度，再加有倾向才显示的冷暖、鲜明度、明暗偏好 */
export function profileChips(profile: LayoutProfile): ProfileChip[] {
  const chips: ProfileChip[] = [
    ...profile.genre.map(text => ({ key: `genre-${text}`, text })),
    ...profile.topic.map(text => ({ key: `topic-${text}`, text })),
    ...profile.tone.map(text => ({ key: `tone-${text}`, text })),
    ...profile.mood.map(text => ({ key: `mood-${text}`, text })),
    { key: `density`, text: `密度 ${profile.density}` },
  ]
  if (profile.warmth)
    chips.push({ key: `warmth`, text: WARMTH_CHIP[profile.warmth] })
  if (profile.vividness)
    chips.push({ key: `vividness`, text: `色彩${profile.vividness}` })
  if (profile.scheme)
    chips.push({ key: `scheme`, text: profile.scheme })
  return chips
}

export interface LayoutRow {
  key: number
  block: PlanBlock
  presetName: string
  before: string
  previewHtml: string
}

// 模块级状态：弹窗关掉再打开，方案还在，直到重新生成
const phase = ref<LayoutPhase>(`idle`)
const stage = ref<LayoutStageState>(`idle`)
const units = ref<TextUnit[]>([])
const plan = ref<LayoutPlan | null>(null)
const errorText = ref(``)
const chosen = ref<number[]>([])
const themeOn = ref(true)
const sentChars = ref(0)
/** 每次拿到新方案加一，界面用它当 key 重新播放列表入场动效 */
const resultVersion = ref(0)
/** 生成方案时的整篇正文，写回时要用它判断各单元前后有没有空行 */
const sourceContent = ref(``)
let controller: AbortController | null = null

export function useAiLayout() {
  const editorStore = useEditorStore()
  const postStore = usePostStore()
  const { changeContent } = useContentChangeConfirm()
  const { themeChanged } = useThemeChange()

  const rows = computed<LayoutRow[]>(() => (plan.value?.blocks ?? []).map((block, key) => {
    const preset = getLayoutPreset(block.preset)
    const unit = units.value[block.unit]
    const before = block.type === `replace`
      ? (unit?.raw ?? ``)
      : `（在这一段后面插入分隔线）${unit ? `\n${unit.raw.slice(0, 40)}${unit.raw.length > 40 ? `…` : ``}` : ``}`
    return {
      key,
      block,
      presetName: preset?.name ?? block.preset,
      before,
      previewHtml: preset ? buildBlockMarkup(preset, block.state, true) : ``,
    }
  }))

  const themeLabel = computed(() => {
    const id = plan.value?.theme?.id
    return themeOptions.find(option => option.value === id)?.label ?? id ?? ``
  })

  const profile = computed(() => plan.value?.profile ?? null)
  const themeColor = computed(() => plan.value?.themeColor ?? ``)
  const rejectedRows = computed(() => plan.value?.rejected ?? [])

  function cancel() {
    controller?.abort()
  }

  function reset() {
    phase.value = `idle`
    stage.value = `idle`
    plan.value = null
    units.value = []
    sourceContent.value = ``
    errorText.value = ``
    chosen.value = []
  }

  /** 打开弹窗时：上一次是失败，或者正文已经变了，就回到起点，别让旧结果误导 */
  function refreshOnOpen() {
    if (phase.value === `error` || (phase.value === `ready` && editorStore.getContent() !== sourceContent.value))
      reset()
  }

  async function generate() {
    if (phase.value === `loading`)
      return
    const config = await ensureAiReady()
    if (!config)
      return
    const content = editorStore.getContent()
    if (!content.trim()) {
      errorText.value = `正文是空的，先写点内容。`
      phase.value = `error`
      return
    }
    if (content.length > AI_MAX_INPUT_CHARS) {
      errorText.value = `正文超过 1.5 万字，请先只留下要排版的部分。`
      phase.value = `error`
      return
    }
    const nextUnits = segmentContent(content)
    if (!nextUnits.some(unit => unit.kind !== `protected`)) {
      errorText.value = `没有可排版的文字：一级标题、代码块、表格、图片、含链接的段落和已有板块都会被保护。`
      phase.value = `error`
      return
    }
    units.value = nextUnits
    sourceContent.value = content
    sentChars.value = content.length
    errorText.value = ``
    phase.value = `loading`
    stage.value = `profile`
    controller = new AbortController()
    try {
      const result = await requestLayoutPlan(config, nextUnits, {
        signal: controller.signal,
        onStage: (next) => {
          stage.value = next
        },
      })
      plan.value = result
      resultVersion.value += 1
      chosen.value = result.blocks.map((_, index) => index)
      themeOn.value = Boolean(result.theme)
      phase.value = `ready`
    }
    catch (error) {
      if (error instanceof AiRequestError && error.kind === `aborted`) {
        phase.value = `idle`
      }
      else {
        errorText.value = error instanceof AiRequestError ? error.message : AI_ERROR_TEXT[`bad-output`]
        phase.value = `error`
      }
    }
    finally {
      // 成功、失败、取消都回到 idle，别让下一次打开看到上次的阶段
      stage.value = `idle`
      controller = null
    }
  }

  function toggle(key: number) {
    chosen.value = chosen.value.includes(key) ? chosen.value.filter(item => item !== key) : [...chosen.value, key]
  }

  const canApply = computed(() => phase.value === `ready` && (chosen.value.length > 0 || (themeOn.value && Boolean(plan.value?.theme))))

  /** 写入勾选的板块（一次事务、一次撤销），再按勾选换主题。返回是否已写入 */
  async function apply() {
    const current = plan.value
    if (!current || !canApply.value)
      return false
    const blocks = current.blocks.filter((_, index) => chosen.value.includes(index))
    const edits = buildLayoutEdits(blocks, units.value, sourceContent.value)
    let applied = 0
    let stale = 0
    const wantTheme = themeOn.value && current.theme
    const done = await changeContent(null, () => {
      const outcome = editorStore.applyEdits(edits)
      applied = outcome.applied.length
      stale = outcome.stale.length
      if (applied && postStore.currentPost)
        postStore.updatePostContent(postStore.currentPost.id, editorStore.getContent())
      if (wantTheme)
        themeChanged(current.theme!.id as ThemeName, `library`)
    }, () => {
      const parts = [`已应用 ${applied} 处排版`]
      if (stale)
        parts.push(`${stale} 处因原文已变化跳过`)
      if (wantTheme)
        parts.push(`主题换成了「${themeLabel.value}」`)
      return `${parts.join(`，`)}。撤销只还原正文，主题到主题库里换回去`
    })
    if (done) {
      // 换主题时 themeChanged 自己会落定；只写了板块没换主题时，这里补上同样的反馈
      if (applied && !wantTheme)
        nextTick(() => playPreviewSettle(document.getElementById(`output`)))
      reset()
    }
    return done
  }

  return { resultVersion, phase, stage, profile, themeColor, rejectedRows, units, plan, errorText, chosen, themeOn, sentChars, rows, themeLabel, canApply, generate, cancel, reset, refreshOnOpen, toggle, apply }
}
