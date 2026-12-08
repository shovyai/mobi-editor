import type { EmbedWindow } from '@/embed/obsidian-bridge'
import { createAck, createConflict, createError, createInit, createReady, createUpdate, OBSIDIAN_HOST_ORIGIN, PROTOCOL_MISMATCH_CODE } from '@mobi/shared/utils/obsidian-protocol'
import { describe, expect, it, vi } from 'vitest'
import { isObsidianEmbed, startObsidianBridge } from '@/embed/obsidian-bridge'

type Listener = (event: MessageEvent) => void

function fakeWindow(search: string, embedded = true) {
  const parent = { postMessage: vi.fn() }
  const listeners = new Set<Listener>()
  const win = {
    parent: embedded ? parent : undefined,
    location: { search },
    addEventListener: (_type: `message`, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: `message`, listener: Listener) => listeners.delete(listener),
  } as unknown as EmbedWindow & { parent: unknown }
  if (!embedded)
    (win as { parent: unknown }).parent = win
  const dispatch = (event: { data: unknown, origin: string, source: unknown }) => listeners.forEach(listener => listener(event as unknown as MessageEvent))
  return { win, parent, listeners, dispatch }
}

describe(`嵌入检测`, () => {
  it(`在 iframe 里且带 host=obsidian 才算嵌入`, () => {
    expect(isObsidianEmbed(fakeWindow(`?host=obsidian`).win)).toBe(true)
  })

  it(`普通网页访问不受影响`, () => {
    expect(isObsidianEmbed(fakeWindow(`?host=obsidian`, false).win)).toBe(false)
    expect(isObsidianEmbed(fakeWindow(``).win)).toBe(false)
    expect(isObsidianEmbed(fakeWindow(`?host=other`).win)).toBe(false)
  })
})

describe(`嵌入握手`, () => {
  it(`启动后向宿主发 ready，目标来源写死`, () => {
    const { win, parent } = fakeWindow(`?host=obsidian`)
    startObsidianBridge({ win, appVersion: `4.0.4`, onInit: vi.fn() })
    expect(parent.postMessage).toHaveBeenCalledWith(createReady(`4.0.4`), OBSIDIAN_HOST_ORIGIN)
  })

  it(`收到来自宿主、来源正确的 init 才处理`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onInit = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit })
    const init = createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 标题` })
    dispatch({ data: init, origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    expect(onInit).toHaveBeenCalledWith(init)
  })

  it(`丢弃来源不对的消息`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onInit = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit })
    dispatch({ data: createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), origin: `https://evil.example`, source: parent })
    expect(onInit).not.toHaveBeenCalled()
  })

  it(`来源是宿主就接受，即使发送者不是父窗口（标签页拖到弹出窗口后，插件代码仍在主窗口里发消息，event.source 是主窗口）`, () => {
    const { win, dispatch } = fakeWindow(`?host=obsidian`)
    const onInit = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit })
    dispatch({ data: createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), origin: OBSIDIAN_HOST_ORIGIN, source: {} })
    expect(onInit).toHaveBeenCalledTimes(1)
  })

  it(`丢弃格式不对的消息`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onInit = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit })
    dispatch({ data: { type: `init` }, origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    expect(onInit).not.toHaveBeenCalled()
  })

  it(`宿主协议号不同时，回复 protocol_mismatch 并触发回调，不调用 onInit`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onInit = vi.fn()
    const onProtocolMismatch = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit, onProtocolMismatch })
    dispatch({ data: { ...createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), protocol: 2 }, origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    expect(parent.postMessage).toHaveBeenLastCalledWith(createError(PROTOCOL_MISMATCH_CODE, `墨笔使用协议 1，插件使用协议 2`), OBSIDIAN_HOST_ORIGIN)
    expect(onProtocolMismatch).toHaveBeenCalledWith(2)
    expect(onInit).not.toHaveBeenCalled()
  })

  it(`协议号不同但来源不对时，不回复也不回调`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onProtocolMismatch = vi.fn()
    startObsidianBridge({ win, appVersion: `1`, onInit: vi.fn(), onProtocolMismatch })
    const data = { ...createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), protocol: 2 }
    dispatch({ data, origin: `https://evil.example`, source: parent })
    expect(parent.postMessage).toHaveBeenCalledTimes(1)
    expect(onProtocolMismatch).not.toHaveBeenCalled()
  })

  it(`没有提供 onProtocolMismatch 时协议号不同也能照常回复`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    startObsidianBridge({ win, appVersion: `1`, onInit: vi.fn() })
    dispatch({ data: { source: `mobi-obsidian`, protocol: 3, type: `init` }, origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    expect(parent.postMessage).toHaveBeenLastCalledWith(createError(PROTOCOL_MISMATCH_CODE, `墨笔使用协议 1，插件使用协议 3`), OBSIDIAN_HOST_ORIGIN)
  })

  it(`onInit 抛错时向宿主报告 error`, async () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    startObsidianBridge({ win, appVersion: `1`, onInit: () => Promise.reject(new Error(`载入失败`)) })
    dispatch({ data: createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(parent.postMessage).toHaveBeenLastCalledWith(createError(`init_failed`, `载入失败`), OBSIDIAN_HOST_ORIGIN)
  })

  it(`返回的停止函数会移除监听`, () => {
    const { win, listeners } = fakeWindow(`?host=obsidian`)
    const bridge = startObsidianBridge({ win, appVersion: `1`, onInit: vi.fn() })
    expect(listeners.size).toBe(1)
    bridge.stop()
    expect(listeners.size).toBe(0)
  })

  it(`update 与 conflict 分发给对应回调，目标来源写死`, () => {
    const { win, parent, dispatch } = fakeWindow(`?host=obsidian`)
    const onUpdate = vi.fn()
    const onConflict = vi.fn()
    const bridge = startObsidianBridge({ win, appVersion: `1`, onInit: vi.fn(), onUpdate, onConflict })
    dispatch({ data: createUpdate({ docId: `a.md`, markdown: `x`, assets: {}, force: false }), origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    dispatch({ data: createConflict(`a.md`, `note_changed`), origin: OBSIDIAN_HOST_ORIGIN, source: parent })
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onConflict).toHaveBeenCalledWith(createConflict(`a.md`, `note_changed`))
    bridge.post(createAck(`a.md`))
    expect(parent.postMessage).toHaveBeenLastCalledWith(createAck(`a.md`), OBSIDIAN_HOST_ORIGIN)
  })
})
