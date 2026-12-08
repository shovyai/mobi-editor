export interface DiagnosticStep {
  event: string
  props: Record<string, string | number | boolean>
}
export interface FeedbackDiagnostics {
  schema: 1
  capturedAt?: number
  sessionId?: string
  steps: Array<DiagnosticStep & { agoMs: number }>
  lastCopy?: DiagnosticStep & { agoMs: number }
}
export function sanitizeDiagnosticStep(input: unknown): DiagnosticStep | null
export function sanitizeFeedbackDiagnostics(input: unknown): FeedbackDiagnostics | undefined
