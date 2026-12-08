import { describe, expect, it, vi } from 'vitest'

describe(`本地封面选择`, () => {
  it(`选中文件后保留预览，点正文图会清掉`, async () => {
    const { useCoverPick } = await import(`@/services/wechat-draft/cover-pick`)
    const resetInput = vi.fn()
    const revoked: string[] = []
    const cover = useCoverPick({
      resetInput,
      createObjectUrl: () => `blob:preview`,
      revokeObjectUrl: url => revoked.push(url),
      async load() {
        return { width: 8, height: 8, source: {} as CanvasImageSource }
      },
      async encode() {
        return new Blob([new Uint8Array(4)], { type: `image/jpeg` })
      },
    })
    const file = new File([new Uint8Array(4)], `small.jpg`, { type: `image/jpeg` })
    await cover.pick(file)
    expect(cover.file.value).toBe(file)
    expect(cover.previewUrl.value).toBe(`blob:preview`)
    expect(cover.src.value).toBe(``)
    cover.chooseSrc(`https://x.test/a.png`)
    expect(cover.file.value).toBeNull()
    expect(revoked).toContain(`blob:preview`)
    expect(resetInput).toHaveBeenCalled()
    await cover.pick(file)
    cover.reopen([{ src: `https://x.test/a.png`, kind: `space` }])
    expect(cover.file.value).toBe(file)
    expect(cover.src.value).toBe(``)
    cover.chooseSrc(``)
    cover.reopen([{ src: `https://x.test/a.png`, kind: `space` }])
    expect(cover.src.value).toBe(`https://x.test/a.png`)
  })

  it(`解码失败时清掉文件并提示换 JPG 或 PNG`, async () => {
    const { useCoverPick } = await import(`@/services/wechat-draft/cover-pick`)
    const cover = useCoverPick({
      async load() {
        throw new DOMException(`The source image could not be decoded.`)
      },
    })
    await cover.pick(new File([new Uint8Array(4)], `small.jpg`, { type: `image/jpeg` }))
    expect(cover.error.value).toBe(`这张封面读不出来，请换 JPG 或 PNG`)
    expect(cover.file.value).toBeNull()
  })
})
