import {
  createAck,
  createChange,
  createConflict,
  createError,
  createInit,
  createPull,
  createReady,
  createUpdate,
  OBSIDIAN_HOST_ORIGIN,
  OBSIDIAN_PROTOCOL,
  OBSIDIAN_SOURCE,
  parseAppMessage,
  parseHostMessage,
  peerProtocolOf,
  PROTOCOL_MISMATCH_CODE,
} from '@mobi/shared/utils/obsidian-protocol'
import { describe, expect, it } from 'vitest'

describe(`obsidian 消息协议`, () => {
  it(`常量固定`, () => {
    expect(OBSIDIAN_SOURCE).toBe(`mobi-obsidian`)
    expect(OBSIDIAN_PROTOCOL).toBe(1)
    expect(OBSIDIAN_HOST_ORIGIN).toBe(`app://obsidian.md`)
  })

  it(`ready 能往返`, () => {
    const message = createReady(`4.0.4`)
    expect(parseAppMessage(JSON.parse(JSON.stringify(message)))).toEqual(message)
  })

  it(`error 能往返，缺字段被拒`, () => {
    const message = createError(`init_failed`, `出错了`)
    expect(parseAppMessage(JSON.parse(JSON.stringify(message)))).toEqual(message)
    expect(parseAppMessage({ ...message, message: undefined })).toBeNull()
  })

  it(`init 能往返，多余字段被剔除`, () => {
    const message = createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `# 标题` })
    expect(parseHostMessage(JSON.parse(JSON.stringify(message)))).toEqual(message)
    expect(parseHostMessage({ ...message, extra: 1 })).toEqual(message)
  })

  it(`init 缺字段或类型不对被拒`, () => {
    const message = createInit({ docId: `a.md`, title: `标题`, path: `a.md`, markdown: `x` })
    expect(parseHostMessage({ ...message, markdown: undefined })).toBeNull()
    expect(parseHostMessage({ ...message, title: 1 })).toBeNull()
  })

  it(`来源或协议版本不对被拒`, () => {
    const message = createReady(`1`)
    expect(parseAppMessage({ ...message, source: `other` })).toBeNull()
    expect(parseAppMessage({ ...message, protocol: 2 })).toBeNull()
    expect(parseAppMessage(null)).toBeNull()
    expect(parseAppMessage(`ready`)).toBeNull()
  })

  it(`两个方向的消息不能互相冒充`, () => {
    expect(parseHostMessage(createReady(`1`))).toBeNull()
    expect(parseAppMessage(createInit({ docId: `a`, title: `a`, path: `a`, markdown: `a` }))).toBeNull()
  })

  it(`协议号不同的消息能读出对方的协议号`, () => {
    expect(peerProtocolOf({ ...createReady(`1`), protocol: 2 })).toBe(2)
    expect(PROTOCOL_MISMATCH_CODE).toBe(`protocol_mismatch`)
  })

  it(`协议号相同、来源不对、非对象、协议号不是数字都返回 null`, () => {
    expect(peerProtocolOf(createReady(`1`))).toBeNull()
    expect(peerProtocolOf({ ...createReady(`1`), source: `other`, protocol: 2 })).toBeNull()
    expect(peerProtocolOf(null)).toBeNull()
    expect(peerProtocolOf(`ready`)).toBeNull()
    expect(peerProtocolOf({ ...createReady(`1`), protocol: `2` })).toBeNull()
    expect(peerProtocolOf({ source: OBSIDIAN_SOURCE, protocol: 2 })).toBeNull()
  })
})

describe(`双向同步消息`, () => {
  it(`init 带可选的 assets 与 writeBack，缺省为 {} 与 false`, () => {
    const plain = parseHostMessage(createInit({ docId: `a.md`, title: `a`, path: `a.md`, markdown: `x` }))
    expect(plain).toMatchObject({ type: `init`, assets: {}, writeBack: false })
    const rich = parseHostMessage(createInit({ docId: `a.md`, title: `a`, path: `a.md`, markdown: `x`, assets: { 'mobi-asset:0a1b2c3d': `data:image/png;base64,AAAA` }, writeBack: true }))
    expect(rich).toMatchObject({ assets: { 'mobi-asset:0a1b2c3d': `data:image/png;base64,AAAA` }, writeBack: true })
  })

  it(`旧插件发来的 init（没有新字段）仍然能解析`, () => {
    const legacy = { source: `mobi-obsidian`, protocol: 1, type: `init`, docId: `a`, title: `a`, path: `a.md`, markdown: `x` }
    expect(parseHostMessage(legacy)).toMatchObject({ assets: {}, writeBack: false })
  })

  it(`assets 里有非字符串值就整条丢弃`, () => {
    const bad = { ...createInit({ docId: `a`, title: `a`, path: `a.md`, markdown: `x` }), assets: { k: 1 } }
    expect(parseHostMessage(bad)).toBeNull()
  })

  it(`update 与 conflict 往返`, () => {
    const update = createUpdate({ docId: `a.md`, markdown: `新`, assets: {}, force: true })
    expect(parseHostMessage(update)).toEqual(update)
    const conflict = createConflict(`a.md`, `note_dirty`)
    expect(parseHostMessage(conflict)).toEqual(conflict)
  })

  it(`未知的 conflict 原因被丢弃`, () => {
    expect(parseHostMessage({ ...createConflict(`a.md`, `note_dirty`), reason: `whatever` })).toBeNull()
  })

  it(`change、pull、ack 往返`, () => {
    for (const message of [createChange({ docId: `a.md`, revision: 3, markdown: `x`, force: false }), createPull(`a.md`), createAck(`a.md`)])
      expect(parseAppMessage(message)).toEqual(message)
  })

  it(`change 的 revision 必须是有限数字`, () => {
    const bad = { ...createChange({ docId: `a.md`, revision: 1, markdown: `x`, force: false }), revision: `1` }
    expect(parseAppMessage(bad)).toBeNull()
  })
})
