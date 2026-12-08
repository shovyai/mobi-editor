import { describe, expect, it } from 'vitest'
import { createCardImageSnapshot } from '@/utils/card-image-snapshot'

describe(`隐藏预览时导出图片`, () => {
  it(`在可布局的独立容器中导出，保留文章和样式范围，完成后清理`, () => {
    const parent = document.createElement(`div`)
    parent.style.display = `none`
    parent.innerHTML = `<div class="preview-panel" data-v-test><div id="output-wrapper"><div class="preview" style="width:393px"><h1>文章</h1><img src="https://example.test/a.png"><button class="preview-block-remove">删除</button></div></div></div>`
    document.body.appendChild(parent)
    const source = parent.querySelector<HTMLElement>(`.preview`)!
    const original = parent.innerHTML
    const snapshot = createCardImageSnapshot(source, 860)
    try {
      expect(snapshot.element.closest(`.preview-panel`)?.hasAttribute(`data-v-test`)).toBe(true)
      expect(snapshot.element.closest(`.preview-panel`)?.parentElement).toBe(document.body)
      expect((snapshot.element.closest(`.preview-panel`) as HTMLElement).style.width).toBe(`393px`)
      expect(snapshot.element.querySelector(`h1`)?.textContent).toBe(`文章`)
      expect(snapshot.element.querySelector(`img`)?.getAttribute(`src`)).toBe(`https://example.test/a.png`)
      expect(snapshot.element.querySelector(`.preview-block-remove`)).toBeNull()
      expect(parent.innerHTML).toBe(original)
    }
    finally {
      snapshot.dispose()
      expect(snapshot.element.isConnected).toBe(false)
      parent.remove()
    }
  })

  it(`快照里没有图片转存角标，预览本身的角标保留`, () => {
    const parent = document.createElement(`div`)
    parent.innerHTML = `<div class="preview"><img src="https://a.com/1.png" data-mobi-transfer="failed"><img src="https://a.com/2.png" data-mobi-transfer="pending"></div>`
    document.body.appendChild(parent)
    const source = parent.querySelector<HTMLElement>(`.preview`)!
    const snapshot = createCardImageSnapshot(source, 860)
    try {
      expect(snapshot.element.querySelectorAll(`[data-mobi-transfer]`)).toHaveLength(0)
      expect(snapshot.element.querySelectorAll(`img`)).toHaveLength(2)
      expect(source.querySelectorAll(`[data-mobi-transfer]`)).toHaveLength(2)
    }
    finally {
      snapshot.dispose()
      parent.remove()
    }
  })
})
