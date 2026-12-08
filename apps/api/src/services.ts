export interface ModerationInput {
  objectKey: string
  mime: string
  size: number
}

export interface ModerationService {
  inspect: (input: ModerationInput) => Promise<{ ok: boolean, reason?: string }>
}

export class NoopModeration implements ModerationService {
  async inspect() {
    return { ok: true }
  }
}

export interface CdnRefresher {
  refresh: (urls: string[]) => Promise<void>
}

export { NoopCdnRefresher } from './cdn'
