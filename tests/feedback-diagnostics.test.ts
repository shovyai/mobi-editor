// @vitest-environment-options {"url":"https://editor.example.com/"}
import { sanitizeFeedbackDiagnostics } from '@mobi/shared/utils/feedback-diagnostics.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock(`@/config/telemetry`, () => ({ TELEMETRY_ENDPOINT: `https://telemetry.test` }))

beforeEach(() => vi.stubEnv(`DEV`, false))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.head.innerHTML = ``
  document.body.innerHTML = ``
})

describe(`反馈操作链`, () => {
  it(`反馈直接携带复制配置、操作顺序和结果，无需等待埋点批量发送`, async () => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.setSystemTime(1000000)
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true })))
    vi.stubGlobal(`fetch`, fetchImpl)
    const { trackEvent } = await import(`@/utils/telemetry`)
    const { submitFeedback, collectFeedbackContext } = await import(`@/utils/feedback`)
    trackEvent(`style_adjust`, { control: `font_family`, value: `宋体` })
    trackEvent(`copy_stage`, { attempt: `first`, stage: `start`, theme: `swiss`, font: `宋体`, fontSize: `18px`, mode: `txt` })
    vi.setSystemTime(1002000)
    trackEvent(`copy_stage`, { attempt: `first`, stage: `success` })
    trackEvent(`copy_verdict`, { verdict: `bad` })
    await submitFeedback({ types: [`paste`], message: `字体不一样` }, collectFeedbackContext())
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    const diagnostics = body.context.diagnostics
    expect(diagnostics.sessionId).toBeTruthy()
    expect(diagnostics.capturedAt).toBe(1002000)
    expect(diagnostics.steps.map((step: { event: string }) => step.event)).toEqual([`style_adjust`, `copy_stage`, `copy_stage`, `copy_verdict`])
    expect(diagnostics.lastCopy.props).toMatchObject({ font: `宋体`, fontSize: `18px`, theme: `swiss`, stage: `success` })
    expect(diagnostics.steps[1].agoMs).toBe(2000)
  })

  it(`环形记录有数量和时限边界，关闭统计会清空复制快照`, async () => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.stubGlobal(`fetch`, vi.fn(async () => new Response(null, { status: 204 })))
    vi.setSystemTime(1000000)
    const { trackEvent, getFeedbackDiagnostics, setTelemetryConsent } = await import(`@/utils/telemetry`)
    trackEvent(`copy_stage`, { attempt: `old`, stage: `start`, font: `宋体` })
    trackEvent(`copy_stage`, { attempt: `new`, stage: `start`, font: `苹方` })
    trackEvent(`copy_stage`, { attempt: `new`, stage: `failed`, reason: `copy_process` })
    for (let index = 0; index < 40; index++)
      trackEvent(`theme_change`, { theme: `swiss` })
    const snapshot = getFeedbackDiagnostics()!
    expect(snapshot.steps).toHaveLength(30)
    expect(snapshot.lastCopy?.props).toMatchObject({ font: `苹方`, stage: `failed`, reason: `copy_process` })
    vi.setSystemTime(1900001)
    expect(getFeedbackDiagnostics()?.steps).toEqual([])
    expect(getFeedbackDiagnostics()?.lastCopy).toBeUndefined()
    setTelemetryConsent(false)
    expect(getFeedbackDiagnostics()).toBeUndefined()
    setTelemetryConsent(true)
    expect(getFeedbackDiagnostics()?.steps).toEqual([])
  })

  it(`共享清洗函数剔除正文、地址、异常文字、未知操作与无效时间，并限制条数`, () => {
    const safe = sanitizeFeedbackDiagnostics({
      schema: 1,
      sessionId: `safe-session`,
      html: `PRIVATE`,
      lastCopy: { event: `copy_stage`, props: { stage: `failed`, reason: `clipboard_write`, html: `PRIVATE` }, agoMs: 200 },
      steps: [
        { event: `error`, props: { kind: `copy_process`, message: `PRIVATE`, url: `PRIVATE` }, agoMs: 100 },
        { event: `style_adjust`, props: { control: `primary_color`, value: `PRIVATE` }, agoMs: 200 },
        { event: `unknown`, props: {}, agoMs: 200 },
        { event: `theme_change`, props: { theme: `swiss` }, agoMs: -1 },
        { event: `theme_change`, props: { theme: `swiss` }, agoMs: 900001 },
      ],
    })!
    expect(JSON.stringify(safe)).not.toContain(`PRIVATE`)
    expect(safe.steps).toHaveLength(2)
    expect(safe.lastCopy?.props).toEqual({ stage: `failed`, reason: `clipboard_write` })
    const step = { event: `theme_change`, props: { theme: `swiss` }, agoMs: 0 }
    expect(sanitizeFeedbackDiagnostics({ schema: 1, steps: Array.from({ length: 40 }, () => step) })?.steps).toHaveLength(30)
  })
})
