import type { ThemeName } from '@mobi/shared/configs'
import { themeOptions } from '@mobi/shared/configs'

export interface ThemeDecisionMeta {
  surface: `light` | `dark`
  numbering: `none` | `headings`
}

const darkThemes = new Set<ThemeName>([`blueprint`, `terminal`, `neon`])
const headingNumberThemes = new Set<ThemeName>([`sequence`])

export const themeDecisionMeta = Object.fromEntries(
  themeOptions.map(option => [
    option.value,
    {
      surface: darkThemes.has(option.value) ? `dark` : `light`,
      numbering: headingNumberThemes.has(option.value) ? `headings` : `none`,
    } satisfies ThemeDecisionMeta,
  ]),
) as Record<ThemeName, ThemeDecisionMeta>

export function themeDecisionBadges(theme: ThemeName): string[] {
  const meta = themeDecisionMeta[theme]
  const badges: string[] = []
  if (meta.surface === `dark`)
    badges.push(`深色底`)
  if (meta.numbering === `headings`)
    badges.push(`标题自动编号`)
  return badges
}
