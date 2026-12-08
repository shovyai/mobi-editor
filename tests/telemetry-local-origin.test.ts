// @vitest-environment-options {"url":"https://editor.example.com/"}
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isLocalTelemetryOrigin, isLoopbackHttpOrigin } from '../packages/shared/src/utils/telemetry-origin.js'

vi.mock(`@/config/telemetry`, () => ({ TELEMETRY_ENDPOINT: `https://telemetry.test` }))

beforeEach(() => {
  vi.stubEnv(`DEV`, false)
  vi.stubEnv(`VITE_SITE_URL`, `https://editor.example.com/`)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
})

it.each([
  `http://localhost:5173`,
  `http://127.0.0.2:4173`,
  `http://[::1]:5173`,
  `http://192.168.1.5:5173`,
  `http://10.0.0.5`,
  `http://172.16.0.5`,
  `http://dev.localhost:5173`,
  `http://mobi.local`,
  `http://[fd00::1]`,
  `file:///index.html`,
])(`识别本机或局域网来源 %s`, (origin) => {
  expect(isLocalTelemetryOrigin(origin)).toBe(true)
})

it.each([`http://localhost:5173/mobi/`, `http://192.168.1.5:4173/`, `file:///index.html`])(`前端 %s 连关闭页面的 beacon 也不发送`, async (href) => {
  vi.resetModules()
  vi.stubGlobal(`location`, new URL(href))
  const fetchMock = vi.fn()
  const beacon = vi.fn()
  vi.stubGlobal(`fetch`, fetchMock)
  vi.stubGlobal(`navigator`, { sendBeacon: beacon })
  vi.useFakeTimers()
  const telemetry = await import(`@/utils/telemetry`)
  telemetry.trackAppOpen()
  telemetry.trackContentEdit(`type`, 500)
  telemetry.trackSessionEnd()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).not.toHaveBeenCalled()
  expect(beacon).not.toHaveBeenCalled()
  expect(telemetry.getTelemetryAnonId()).toBe(``)
})

it(`开发构建在公网地址也关闭匿名采集，生产构建仍正常上报`, async () => {
  vi.resetModules()
  vi.useFakeTimers()
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal(`fetch`, fetchMock)
  const telemetry = await import(`@/utils/telemetry`)
  vi.stubEnv(`DEV`, true)
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).not.toHaveBeenCalled()
  vi.stubEnv(`DEV`, false)
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it.each([`https://editor.example.com`, `https://www.editor.example.com`, `https://localhost.example.com`, `http://198.51.100.20`, `http://203.0.113.20`, null])(`保留公网或无来源请求 %s`, (origin) => {
  expect(isLocalTelemetryOrigin(origin)).toBe(false)
})

it(`浏览器沙箱的不透明来源排除`, () => {
  expect(isLocalTelemetryOrigin(`null`)).toBe(true)
})

it(`离线嵌入构建：回环来源在用户同意后上报，平台是 obsidian-offline`, async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal(`__MOBI_OFFLINE_EMBED__`, true)
  vi.stubGlobal(`location`, new URL(`http://127.0.0.1:41234/?host=obsidian&src=obsidian&pv=0.1.0&telemetry=on`))
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal(`fetch`, fetchMock)
  const telemetry = await import(`@/utils/telemetry`)
  telemetry.applyTelemetrySwitchFromUrl()
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body)
  expect(body.platform).toBe(`obsidian-offline`)
})

it(`在线构建的回环来源即使带 Obsidian 参数也不上报`, async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal(`__MOBI_OFFLINE_EMBED__`, false)
  vi.stubGlobal(`location`, new URL(`http://127.0.0.1:5174/mobi/?host=obsidian&src=obsidian&pv=0.1.0`))
  const fetchMock = vi.fn()
  vi.stubGlobal(`fetch`, fetchMock)
  const telemetry = await import(`@/utils/telemetry`)
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).not.toHaveBeenCalled()
})

it(`在线版嵌入：来源是 editor.example.com，平台是 obsidian`, async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal(`__MOBI_OFFLINE_EMBED__`, false)
  vi.stubGlobal(`location`, new URL(`https://editor.example.com/?host=obsidian&src=obsidian&pv=0.1.0&telemetry=on`))
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal(`fetch`, fetchMock)
  const telemetry = await import(`@/utils/telemetry`)
  telemetry.applyTelemetrySwitchFromUrl()
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body)
  expect(body.platform).toBe(`obsidian`)
})

it(`在线版嵌入：默认不上报`, async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal(`__MOBI_OFFLINE_EMBED__`, false)
  vi.stubGlobal(`location`, new URL(`https://editor.example.com/?host=obsidian&src=obsidian&pv=0.1.0`))
  const fetchMock = vi.fn()
  vi.stubGlobal(`fetch`, fetchMock)
  const telemetry = await import(`@/utils/telemetry`)
  telemetry.trackAppOpen()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each([`http://127.0.0.1:41234`, `http://127.0.0.1:1`, `http://127.0.0.1:65535`])(`isLoopbackHttpOrigin 认 %s`, (origin) => {
  expect(isLoopbackHttpOrigin(origin)).toBe(true)
})

it.each([`https://127.0.0.1:41234`, `http://127.0.0.1`, `http://127.0.0.1:41234/`, `http://localhost:41234`, `http://127.0.0.2:41234`, `http://[::1]:41234`, `http://192.168.1.5:41234`, `http://127.0.0.1:123456`, null, undefined])(`isLoopbackHttpOrigin 不认 %s`, (origin) => {
  expect(isLoopbackHttpOrigin(origin as string | null | undefined)).toBe(false)
})
