import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, watchEffect } from 'vue'
import { applyScrollRatio, bindScrollSync, scrollRatio, usePaneScrollSync, useScrollSync } from '../apps/web/src/composables/useScrollSync'

const pane = (scrollTop: number, scrollHeight: number, clientHeight: number) => ({ scrollTop, scrollHeight, clientHeight })

describe(`写页同步滚动`, () => {
  it(`预览重绘的滚动不拉动正文，用户滚预览后仍能同步，继续输入交回正文`, () => {
    vi.stubGlobal(`watchEffect`, watchEffect)
    vi.stubGlobal(`requestAnimationFrame`, () => 1)
    vi.stubGlobal(`cancelAnimationFrame`, () => {})
    const editor = document.createElement(`div`)
    const preview = document.createElement(`div`)
    for (const el of [editor, preview]) {
      Object.defineProperty(el, `scrollHeight`, { value: 2000 })
      Object.defineProperty(el, `clientHeight`, { value: 500 })
    }
    editor.scrollTop = 900
    preview.scrollTop = 900
    const scope = effectScope()
    scope.run(() => useScrollSync(ref({ scrollDOM: editor } as any), ref(preview), ref(true)))
    try {
      preview.scrollTop = 400
      preview.dispatchEvent(new Event(`scroll`))
      expect(editor.scrollTop).toBe(900)
      preview.dispatchEvent(new Event(`wheel`))
      preview.scrollTop = 600
      preview.dispatchEvent(new Event(`scroll`))
      expect(editor.scrollTop).toBe(600)
      editor.dispatchEvent(new Event(`keydown`))
      preview.scrollTop = 300
      preview.dispatchEvent(new Event(`scroll`))
      expect(editor.scrollTop).toBe(600)
    }
    finally {
      scope.stop()
      vi.unstubAllGlobals()
    }
  })
  it(`按滚动比例换算，到底就是 1，内容不够一屏恒为 0`, () => {
    expect(scrollRatio(pane(0, 1000, 500))).toBe(0)
    expect(scrollRatio(pane(250, 1000, 500))).toBe(0.5)
    expect(scrollRatio(pane(500, 1000, 500))).toBe(1)
    expect(scrollRatio(pane(0, 400, 500))).toBe(0)
  })

  it(`把比例套到另一边，范围外的值夹回去，不够一屏的那边不动`, () => {
    const target = pane(0, 2000, 500)
    expect(applyScrollRatio(target, 0.5)).toBe(true)
    expect(target.scrollTop).toBe(750)
    applyScrollRatio(target, 3)
    expect(target.scrollTop).toBe(1500)
    const short = pane(0, 300, 500)
    expect(applyScrollRatio(short, 0.5)).toBe(false)
    expect(short.scrollTop).toBe(0)
  })
})

describe(`排版页双屏同步滚动`, () => {
  function makePane(scrollHeight: number, clientHeight: number) {
    const el = document.createElement(`div`)
    Object.defineProperty(el, `scrollHeight`, { value: scrollHeight })
    Object.defineProperty(el, `clientHeight`, { value: clientHeight })
    return el
  }

  it(`滚手机屏，电脑屏按比例跟着走；滚电脑屏，手机屏也跟着走`, () => {
    vi.stubGlobal(`requestAnimationFrame`, (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal(`cancelAnimationFrame`, () => {})
    const phone = makePane(3000, 500)
    const desktop = makePane(2000, 500)
    const unbind = bindScrollSync(phone, desktop)
    try {
      phone.dispatchEvent(new Event(`wheel`))
      phone.scrollTop = 1250
      phone.dispatchEvent(new Event(`scroll`))
      expect(desktop.scrollTop).toBe(750)

      desktop.dispatchEvent(new Event(`wheel`))
      desktop.scrollTop = 1500
      desktop.dispatchEvent(new Event(`scroll`))
      expect(phone.scrollTop).toBe(2500)
    }
    finally {
      unbind()
      vi.unstubAllGlobals()
    }
  })

  it(`没有人操作过的一边不会反过来带动对方（重绘引起的滚动锚定不算）`, () => {
    vi.stubGlobal(`requestAnimationFrame`, (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal(`cancelAnimationFrame`, () => {})
    const phone = makePane(3000, 500)
    const desktop = makePane(2000, 500)
    const unbind = bindScrollSync(phone, desktop)
    try {
      desktop.scrollTop = 600
      desktop.dispatchEvent(new Event(`scroll`))
      expect(phone.scrollTop).toBe(0)
    }
    finally {
      unbind()
      vi.unstubAllGlobals()
    }
  })

  it(`解除绑定后不再同步`, () => {
    vi.stubGlobal(`requestAnimationFrame`, (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal(`cancelAnimationFrame`, () => {})
    const phone = makePane(3000, 500)
    const desktop = makePane(2000, 500)
    bindScrollSync(phone, desktop)()
    phone.dispatchEvent(new Event(`wheel`))
    phone.scrollTop = 1000
    phone.dispatchEvent(new Event(`scroll`))
    expect(desktop.scrollTop).toBe(0)
    vi.unstubAllGlobals()
  })

  it(`开关关掉就不绑定，打开才绑定，再关掉又解除`, async () => {
    vi.stubGlobal(`watchEffect`, watchEffect)
    vi.stubGlobal(`requestAnimationFrame`, (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal(`cancelAnimationFrame`, () => {})
    const phone = makePane(3000, 500)
    const desktop = makePane(2000, 500)
    const enabled = ref(false)
    const scope = effectScope()
    scope.run(() => usePaneScrollSync(ref(phone), ref(desktop), enabled))
    try {
      phone.dispatchEvent(new Event(`wheel`))
      phone.scrollTop = 1250
      phone.dispatchEvent(new Event(`scroll`))
      expect(desktop.scrollTop).toBe(0)

      enabled.value = true
      await nextTick()
      phone.dispatchEvent(new Event(`wheel`))
      phone.scrollTop = 1250
      phone.dispatchEvent(new Event(`scroll`))
      expect(desktop.scrollTop).toBe(750)

      enabled.value = false
      await nextTick()
      phone.scrollTop = 2000
      phone.dispatchEvent(new Event(`scroll`))
      expect(desktop.scrollTop).toBe(750)
    }
    finally {
      scope.stop()
      vi.unstubAllGlobals()
    }
  })
})
