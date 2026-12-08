import { describe, expect, it } from 'vitest'
import { isSpaceUrl, needsTransfer } from '../apps/web/src/services/images/space-url'

const origin = `https://img.editor.example.com`

describe(`isSpaceUrl`, () => {
  it(`当前空间的地址算`, () => {
    expect(isSpaceUrl(`https://img.editor.example.com/u/abc/2026/10/x.png`, origin, `abc`)).toBe(true)
  })
  it(`别的空间不算`, () => {
    expect(isSpaceUrl(`https://img.editor.example.com/u/other/2026/10/x.png`, origin, `abc`)).toBe(false)
  })
  it(`前缀相似的域名不算`, () => {
    expect(isSpaceUrl(`https://img.editor.example.com.evil.com/u/abc/x.png`, origin, `abc`)).toBe(false)
  })
  it(`还没有空间时都不算`, () => {
    expect(isSpaceUrl(`https://img.editor.example.com/u/abc/x.png`, origin, null)).toBe(false)
  })
})

describe(`needsTransfer`, () => {
  it(`外链和 data 图要转存，空间图、相对路径、公众号图不转`, () => {
    expect(needsTransfer(`https://a.com/x.png`, origin, `abc`)).toBe(true)
    expect(needsTransfer(`data:image/png;base64,AAAA`, origin, `abc`)).toBe(true)
    expect(needsTransfer(`https://img.editor.example.com/u/abc/2026/10/x.png`, origin, `abc`)).toBe(false)
    expect(needsTransfer(`./img/a.png`, origin, `abc`)).toBe(false)
    expect(needsTransfer(`https://mmbiz.qpic.cn/a.jpg`, origin, `abc`)).toBe(false)
    expect(needsTransfer(`LOADING_1`, origin, `abc`)).toBe(false)
  })
  it(`空间还没恢复（slug 未知）时，图片空间域名 /u/ 下的地址一律不转存`, () => {
    const mine = `https://img.editor.example.com/u/abc/2026/10/x.png`
    expect(needsTransfer(mine, origin, null)).toBe(false)
    expect(needsTransfer(mine, origin, undefined)).toBe(false)
    expect(needsTransfer(`https://img.editor.example.com/u/other/2026/10/x.png`, origin, null)).toBe(false)
    expect(needsTransfer(`http://127.0.0.1:8787/u/abc/2026/10/x.png`, `http://127.0.0.1:8787/`, null)).toBe(false)
  })
  it(`空间还没恢复时，外链、data 图、前缀相似的域名行为不变`, () => {
    expect(needsTransfer(`https://a.com/x.png`, origin, null)).toBe(true)
    expect(needsTransfer(`data:image/png;base64,AAAA`, origin, null)).toBe(true)
    expect(needsTransfer(`https://img.editor.example.com.evil.com/u/abc/x.png`, origin, null)).toBe(true)
    expect(needsTransfer(`https://img.editor.example.com/other/x.png`, origin, null)).toBe(true)
  })
  it(`slug 已知时，别人空间的地址仍按现有规则转存`, () => {
    expect(needsTransfer(`https://img.editor.example.com/u/other/2026/10/x.png`, origin, `abc`)).toBe(true)
  })
})
