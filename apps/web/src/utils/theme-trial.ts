import type { ThemeConfig } from '@mobi/core'
import type { ThemeChangeSource } from '@/utils/library'
import { getThemeDefaultPrimaryColor } from '@mobi/shared/configs'
import { bucketCount } from '@/utils/telemetry'

export const THEME_TRIAL_COUNT_STEPS = [0, 1, 2, 3, 5, 8, 13]
export const THEME_ENTRY_SELECTOR = `[data-theme-id], [data-library-theme]`

export interface ThemeTrialSession {
  startTheme: string
  currentPreview: string | null
  source: ThemeChangeSource
  switches: number
}

export interface ThemeChangeMetadata {
  from: string
  trials?: string
}

export function bucketThemeTrials(switches: number): string {
  return bucketCount(switches, THEME_TRIAL_COUNT_STEPS)
}

export function nextTrialSession(
  session: ThemeTrialSession | null,
  themeId: string,
  source: ThemeChangeSource,
  officialTheme: string,
): ThemeTrialSession {
  if (!session) {
    return {
      startTheme: officialTheme,
      currentPreview: themeId,
      source,
      switches: themeId === officialTheme ? 0 : 1,
    }
  }

  if (session.currentPreview === themeId) {
    if (session.source === source)
      return session
    return { ...session, source }
  }

  return {
    ...session,
    currentPreview: themeId,
    source,
    switches: session.switches + 1,
  }
}

export function buildTrialApplyConfig(input: {
  themeName: string
  fontFamily: string
  fontSize: string
  isUseIndent: boolean
  isUseJustify: boolean
  lineHeight?: `tight` | `normal` | `loose`
}): ThemeConfig {
  return {
    themeName: input.themeName,
    overridesCSS: ``,
    variables: {
      primaryColor: getThemeDefaultPrimaryColor(input.themeName),
      fontFamily: input.fontFamily,
      fontSize: input.fontSize,
      isUseIndent: input.isUseIndent,
      isUseJustify: input.isUseJustify,
      lineHeight: input.lineHeight,
      headingStyles: {},
    },
  }
}

export function createPreviewGate() {
  let current = 0
  return {
    next() {
      current += 1
      return current
    },
    isCurrent(token: number) {
      return token === current
    },
    invalidate() {
      current += 1
    },
  }
}

export function planThemeTrialTelemetry(
  session: ThemeTrialSession | null,
  outcome: `commit` | `cancel`,
) {
  if (!session || session.switches <= 0)
    return null

  return {
    event: `theme_trial` as const,
    props: {
      source: session.source,
      outcome,
      trials: bucketThemeTrials(session.switches),
    },
  }
}

export function planThemeChangeMetadata(
  session: ThemeTrialSession | null,
): ThemeChangeMetadata | undefined {
  if (!session)
    return undefined

  const metadata: ThemeChangeMetadata = { from: session.startTheme }
  if (session.switches > 0)
    metadata.trials = bucketThemeTrials(session.switches)
  return metadata
}

export function commitThemeSelection<T extends string>(
  session: ThemeTrialSession | null,
  value: T,
  source: ThemeChangeSource,
  applyOfficial: (value: T, source: ThemeChangeSource, metadata?: ThemeChangeMetadata) => void,
) {
  applyOfficial(value, source, planThemeChangeMetadata(session))
}

export function relatedTargetStaysInThemeEntry(related: EventTarget | null): boolean {
  return related instanceof Element && Boolean(related.closest(THEME_ENTRY_SELECTOR))
}
