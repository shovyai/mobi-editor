export type AppStep = `write` | `layout` | `publish` | `drafts`
export type LegalHash = `privacy` | `terms`
export type ParsedHash = AppStep | LegalHash

const STEPS = new Set<AppStep>([`write`, `layout`, `publish`, `drafts`])
const LEGAL = new Set<LegalHash>([`privacy`, `terms`])

function normalizeHash(hash: string) {
  const bare = hash.trim().replace(/^#/, ``).toLowerCase()
  const collapsed = bare.replace(/\/{2,}/g, `/`).replace(/^\/+|\/+$/g, ``)
  return collapsed
}

export function parseHash(hash: string): ParsedHash | null {
  const token = normalizeHash(hash)
  if (!token)
    return null
  if (STEPS.has(token as AppStep))
    return token as AppStep
  if (LEGAL.has(token as LegalHash))
    return token as LegalHash
  return null
}

export function isAppStep(value: ParsedHash | null): value is AppStep {
  return value != null && STEPS.has(value as AppStep)
}

export function stepToHash(step: AppStep) {
  return `#/${step}`
}
