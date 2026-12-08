import { createError, createInit, createReady, PROTOCOL_MISMATCH_CODE } from '@mobi/shared/utils/obsidian-protocol'
import { describe, expect, it, vi } from 'vitest'
import { createHostBridge } from '../apps/obsidian/src/bridge'

type Listener = (event: MessageEvent) => void

function fakeTarget() {
  const listeners = new Set<Listener>()
  return {
    listeners,
    addEventListener: (_type: `message`, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: `message`, listener: Listener) => listeners.delete(listener),
    dispatch: (event: { data: unknown, origin: string, source: unknown }) => listeners.forEach(listener => listener(event as unknown as MessageEvent)),
  }
}

function setup(frame: { postMessage: ReturnType<typeof vi.fn> } | null) {
  const target = fakeTarget()
  const onMessage = vi.fn()
  const onRejected = vi.fn()
  const bridge = createHostBridge({
    target,
    getFrame: () => frame,
    expectedOrigin: `http://127.0.0.1:41234`,
    onMessage,
    onRejected,
  })
  return { target, onMessage, onRejected, bridge }
}

describe(`宿主消息桥`, () => {
  it(`接受来自 iframe、来源正确的合法消息`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage } = setup(frame)
    target.dispatch({ data: createReady(`4.0.4`), origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).toHaveBeenCalledWith(createReady(`4.0.4`))
  })

  it(`丢弃不是来自这个 iframe 的消息`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage, onRejected } = setup(frame)
    target.dispatch({ data: createReady(`1`), origin: `http://127.0.0.1:41234`, source: {} })
    expect(onMessage).not.toHaveBeenCalled()
    expect(onRejected).not.toHaveBeenCalled()
  })

  it(`来源不符时丢弃，并报告实际来源`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage, onRejected } = setup(frame)
    target.dispatch({ data: createReady(`1`), origin: `https://evil.example`, source: frame })
    expect(onMessage).not.toHaveBeenCalled()
    expect(onRejected).toHaveBeenCalledWith(`https://evil.example`)
  })

  it(`丢弃格式不对的消息`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage } = setup(frame)
    target.dispatch({ data: { type: `ready` }, origin: `http://127.0.0.1:41234`, source: frame })
    target.dispatch({ data: createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }), origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).not.toHaveBeenCalled()
  })

  it(`来源正确但协议号不同时，向回调报告 protocol_mismatch`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage } = setup(frame)
    target.dispatch({ data: { source: `mobi-obsidian`, protocol: 2, type: `ready`, appVersion: `9` }, origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).toHaveBeenCalledTimes(1)
    expect(onMessage).toHaveBeenCalledWith(createError(PROTOCOL_MISMATCH_CODE, `墨笔使用协议 2，插件使用协议 1`))
  })

  it(`协议号不同但来源不对时，只触发 onRejected`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage, onRejected } = setup(frame)
    target.dispatch({ data: { source: `mobi-obsidian`, protocol: 2, type: `ready`, appVersion: `9` }, origin: `https://evil.example`, source: frame })
    expect(onMessage).not.toHaveBeenCalled()
    expect(onRejected).toHaveBeenCalledWith(`https://evil.example`)
  })

  it(`协议号相同但格式不对的消息仍被静默丢弃`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage } = setup(frame)
    target.dispatch({ data: { source: `mobi-obsidian`, protocol: 1, type: `ready` }, origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).not.toHaveBeenCalled()
  })

  it(`error 消息也会转给回调`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, onMessage } = setup(frame)
    target.dispatch({ data: createError(`x`, `y`), origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).toHaveBeenCalledWith(createError(`x`, `y`))
  })

  it(`发送时把目标来源写死`, () => {
    const frame = { postMessage: vi.fn() }
    const { bridge } = setup(frame)
    const message = createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` })
    expect(bridge.send(message)).toBe(true)
    expect(frame.postMessage).toHaveBeenCalledWith(message, `http://127.0.0.1:41234`)
  })

  it(`没有 iframe 时发送返回 false`, () => {
    const { bridge } = setup(null)
    expect(bridge.send(createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }))).toBe(false)
  })

  it(`dispose 后不再监听`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, bridge } = setup(frame)
    expect(target.listeners.size).toBe(1)
    bridge.dispose()
    expect(target.listeners.size).toBe(0)
  })

  it(`dispose 后发送返回 false 且不发消息`, () => {
    const frame = { postMessage: vi.fn() }
    const { bridge } = setup(frame)
    bridge.dispose()
    expect(bridge.send(createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }))).toBe(false)
    expect(frame.postMessage).not.toHaveBeenCalled()
  })

  it(`通过 addTarget 加入的第二个目标上的合法消息也会被接受`, () => {
    const frame = { postMessage: vi.fn() }
    const { onMessage, bridge } = setup(frame)
    const popout = fakeTarget()
    bridge.addTarget(popout)
    popout.dispatch({ data: createReady(`4.0.4`), origin: `http://127.0.0.1:41234`, source: frame })
    expect(onMessage).toHaveBeenCalledWith(createReady(`4.0.4`))
  })

  it(`同一个目标重复 addTarget 只挂一次监听`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, bridge } = setup(frame)
    const popout = fakeTarget()
    const addSpy = vi.spyOn(popout, `addEventListener`)
    bridge.addTarget(popout)
    bridge.addTarget(popout)
    bridge.addTarget(target)
    expect(addSpy).toHaveBeenCalledTimes(1)
    expect(popout.listeners.size).toBe(1)
    expect(target.listeners.size).toBe(1)
  })

  it(`dispose 后两个目标上的监听都被摘掉，之后再 addTarget 不会挂监听`, () => {
    const frame = { postMessage: vi.fn() }
    const { target, bridge } = setup(frame)
    const popout = fakeTarget()
    bridge.addTarget(popout)
    expect(popout.listeners.size).toBe(1)
    bridge.dispose()
    expect(target.listeners.size).toBe(0)
    expect(popout.listeners.size).toBe(0)
    const late = fakeTarget()
    bridge.addTarget(late)
    expect(late.listeners.size).toBe(0)
  })
})
