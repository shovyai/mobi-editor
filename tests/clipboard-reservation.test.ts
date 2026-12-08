import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reserveClipboardWrite } from '@/utils/clipboard-reservation'

class FakeClipboardItem {
  readonly types: string[]
  constructor(readonly data: Record<string, Promise<Blob> | Blob>) {
    this.types = Object.keys(data)
  }

  async getType(type: string) {
    return await this.data[type]
  }
}

function blobs(html = `<p>正文</p>`, text = `正文`) {
  return {
    'text/html': new Blob([html], { type: `text/html` }),
    'text/plain': new Blob([text], { type: `text/plain` }),
  }
}

function installClipboard(write: (items: FakeClipboardItem[]) => Promise<void>) {
  vi.stubGlobal(`ClipboardItem`, FakeClipboardItem)
  vi.stubGlobal(`navigator`, { clipboard: { write } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe(`在点击手势里先占住剪贴板，内容整理好再填进去`, () => {
  it(`浏览器没有 ClipboardItem 或 clipboard.write 就返回 null，走原来的流程`, () => {
    vi.stubGlobal(`ClipboardItem`, undefined)
    vi.stubGlobal(`navigator`, { clipboard: { write: vi.fn() } })
    expect(reserveClipboardWrite()).toBeNull()

    vi.stubGlobal(`ClipboardItem`, FakeClipboardItem)
    vi.stubGlobal(`navigator`, {})
    expect(reserveClipboardWrite()).toBeNull()
  })

  it(`调用时立刻（同步）发起 clipboard.write，此时内容还没整理好`, () => {
    const write = vi.fn(async (items: FakeClipboardItem[]) => {
      await Promise.all(items[0].types.map(type => items[0].getType(type)))
    })
    installClipboard(write)
    const reservation = reserveClipboardWrite()
    expect(reservation).not.toBeNull()
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0][0].types.sort()).toEqual([`text/html`, `text/plain`])
    reservation!.cancel(new Error(`收工`))
    return reservation!.done.catch(() => {})
  })

  it(`整理好之后 fulfill，两种格式的内容原样进入剪贴板，done 随之完成`, async () => {
    const written: Record<string, string> = {}
    installClipboard(async (items) => {
      for (const type of items[0].types)
        written[type] = await (await items[0].getType(type)).text()
    })
    const reservation = reserveClipboardWrite()!
    reservation.fulfill(blobs(`<p>已排版</p>`, `已排版`))
    await reservation.done
    expect(written).toEqual({ 'text/html': `<p>已排版</p>`, 'text/plain': `已排版` })
  })

  it(`整理中途出错就 cancel：剪贴板原有内容不动，done 以这个错误结束`, async () => {
    installClipboard(async (items) => {
      await Promise.all(items[0].types.map(type => items[0].getType(type)))
    })
    const reservation = reserveClipboardWrite()!
    const error = new Error(`处理内容时出错了`)
    reservation.cancel(error)
    await expect(reservation.done).rejects.toBe(error)
  })

  it(`浏览器直接拒绝（比如页面没有焦点）：done 以这个错误结束，之后再 fulfill / cancel 不会抛出未处理的拒绝`, async () => {
    installClipboard(async () => {
      throw new DOMException(`Document is not focused.`, `NotAllowedError`)
    })
    const reservation = reserveClipboardWrite()!
    await expect(reservation.done).rejects.toMatchObject({ name: `NotAllowedError` })
    reservation.fulfill(blobs())
    reservation.cancel(new Error(`多余的取消`))
  })

  it(`clipboard.write 同步就抛错：返回 null`, () => {
    vi.stubGlobal(`ClipboardItem`, FakeClipboardItem)
    vi.stubGlobal(`navigator`, { clipboard: { write: () => { throw new TypeError(`bad`) } } })
    expect(reserveClipboardWrite()).toBeNull()
  })
})

describe(`复制流程接上了预占剪贴板`, () => {
  const source = readFileSync(resolve(process.cwd(), `apps/web/src/composables/useEditorCopyActions.ts`), `utf8`)

  it(`点击的同一个同步阶段就预占：reserveClipboardWrite 在 350ms 延迟之前`, () => {
    const copyBody = source.slice(source.indexOf(`async function copy(`))
    expect(copyBody.indexOf(`reserveClipboardWrite()`)).toBeGreaterThan(-1)
    expect(copyBody.indexOf(`reserveClipboardWrite()`)).toBeLessThan(copyBody.indexOf(`await delay(350)`))
  })

  it(`整理出错时放弃预占；整理好了才把内容交给浏览器，并等它写完`, () => {
    expect(source.match(/reservation\?\.cancel\(/g)?.length).toBeGreaterThanOrEqual(2)
    expect(source).toContain(`reservation.fulfill(payload)`)
    expect(source).toContain(`await reservation.done`)
  })

  it(`浏览器不支持预占时仍走原来整理完再写的流程；被拒绝时进入原有的兼容复制兜底`, () => {
    expect(source).toContain(`writeClipboardItems([new ClipboardItem(payload)])`)
    expect(source).toContain(`fallbackCopyUsingExecCommand(temp)`)
  })

  it(`进了发布页和首屏空闲时都提前加载 juice`, () => {
    expect(readFileSync(resolve(process.cwd(), `apps/web/src/views/PublishView.vue`), `utf8`)).toContain(`preloadJuice()`)
    expect(readFileSync(resolve(process.cwd(), `apps/web/src/views/CodemirrorEditor.vue`), `utf8`)).toContain(`preloadJuice()`)
  })
})
