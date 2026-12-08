// @vitest-environment-options {"url":"https://editor.example.com/"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock(`@/config/telemetry`, () => ({ TELEMETRY_ENDPOINT: `https://telemetry.test` }))

beforeEach(() => vi.stubEnv(`DEV`, false))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe(`隐私页统计选择`, () => {
  it(`sends coarse paste conversion outcomes without clipboard contents`, async () => {
    vi.useFakeTimers()
    vi.resetModules()
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal(`fetch`, fetchImpl)
    const { trackPasteConversion } = await import(`@/utils/telemetry`)
    trackPasteConversion(`converted`, 450, true)
    trackPasteConversion(`undone`, 60, false)
    await vi.advanceTimersByTimeAsync(60000)
    const payload = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    expect(payload.events.map((event: { props: unknown }) => event.props)).toEqual([
      { outcome: `converted`, chars: `300-799`, images: true, schema: 3, edited: false },
      { outcome: `undone`, chars: `0-299`, images: false, schema: 3, edited: false },
    ])
  })

  it(`关闭后清空等待发送的事件，重新开启仅发送新的事件`, async () => {
    vi.useFakeTimers()
    vi.resetModules()
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal(`fetch`, fetchImpl)
    const { setTelemetryConsent, getTelemetryConsent, trackEvent } = await import(`@/utils/telemetry`)
    setTelemetryConsent(true)
    trackEvent(`before_opt_out`)
    setTelemetryConsent(false)
    expect(getTelemetryConsent()).toBe(false)
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetchImpl).not.toHaveBeenCalled()
    trackEvent(`while_disabled`)
    setTelemetryConsent(true)
    trackEvent(`after_opt_in`)
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const payload = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    expect(payload.events.map((event: { event: string }) => event.event)).toEqual([`after_opt_in`])
  })
})
