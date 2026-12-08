export interface ThemeRecommendationEnv {
  enabled?: string
  endpoint?: string
}

export interface ThemeRecommendationConfig {
  enabled: boolean
  endpoint: string
}

/** 本地开发接受 loopback HTTP，生产只接受 HTTPS。 */
export function isThemeRecommendationEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    if (url.protocol === `https:`)
      return true
    return url.protocol === `http:` && (url.hostname === `localhost` || url.hostname === `127.0.0.1`)
  }
  catch {
    return false
  }
}

export function readThemeRecommendationConfig(env?: ThemeRecommendationEnv): ThemeRecommendationConfig {
  const source = env ?? {
    enabled: import.meta.env.VITE_THEME_RECOMMENDATION_ENABLED,
    endpoint: import.meta.env.VITE_THEME_RECOMMENDATION_ENDPOINT,
  }
  const endpoint = typeof source.endpoint === `string` ? source.endpoint.trim() : ``
  const enabled = source.enabled === `true` && isThemeRecommendationEndpoint(endpoint)
  return { enabled, endpoint: enabled ? endpoint : `` }
}

export const themeRecommendationConfig = readThemeRecommendationConfig()
