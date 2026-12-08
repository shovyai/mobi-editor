import { beforeEach, describe, expect, it, vi } from 'vitest'

describe(`usePanelWidths：编辑器和稿子页共用一份宽度记录`, () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it(`两处各记一个键，互不覆盖`, async () => {
    const { usePanelWidths } = await import(`@/composables/usePanelWidths`)
    const editor = usePanelWidths()
    const drafts = usePanelWidths()
    editor.remember(`library`, 420)
    drafts.remember(`draftsNav`, 300)
    expect(editor.saved.value).toEqual({ library: 420, draftsNav: 300 })
    expect(drafts.saved.value).toEqual({ library: 420, draftsNav: 300 })
  })

  it(`启动时读本地存储里的值，坏数据丢掉`, async () => {
    localStorage.setItem(`MOBI__panel_widths`, JSON.stringify({ library: 410, style: `x`, post: 99999 }))
    const { usePanelWidths } = await import(`@/composables/usePanelWidths`)
    expect(usePanelWidths().saved.value).toEqual({ library: 410 })
  })

  it(`无效的宽度不会写进去`, async () => {
    const { usePanelWidths } = await import(`@/composables/usePanelWidths`)
    const widths = usePanelWidths()
    widths.remember(`style`, Number.NaN)
    widths.remember(`style`, 10)
    expect(widths.saved.value).toEqual({})
  })

  it(`重置只清掉指定的键，其余保留`, async () => {
    const { usePanelWidths } = await import(`@/composables/usePanelWidths`)
    const widths = usePanelWidths()
    widths.remember(`library`, 420)
    widths.remember(`style`, 320)
    widths.forget(`library`)
    expect(widths.saved.value).toEqual({ style: 320 })
  })
})
