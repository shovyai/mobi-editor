import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useWidthDrag } from '@/composables/useWidthDrag'

function makeHandle() {
  const el = document.createElement(`div`)
  el.setPointerCapture = vi.fn()
  return el
}

function pointerDown(el: HTMLElement, clientX: number, button = 0) {
  return { button, clientX, pointerId: 1, currentTarget: el, preventDefault: vi.fn() } as unknown as PointerEvent
}

function move(el: HTMLElement, clientX: number) {
  el.dispatchEvent(new MouseEvent(`pointermove`, { clientX }))
}

function setup(overrides: Partial<Parameters<typeof useWidthDrag>[0]> = {}) {
  const commit = vi.fn()
  const reset = vi.fn()
  const scope = effectScope()
  const drag = scope.run(() => useWidthDrag({
    width: () => 248,
    limits: () => ({ min: 200, max: 420 }),
    commit,
    reset,
    ...overrides,
  }))!
  return { drag, commit, reset, scope }
}

describe(`useWidthDrag：自己画的拖拽手柄`, () => {
  it(`拖动时宽度跟着鼠标走，夹在上下限之间；松手才提交一次`, () => {
    const { drag, commit } = setup()
    const el = makeHandle()
    drag.onPointerDown(pointerDown(el, 100))
    expect(drag.dragging.value).toBe(true)
    move(el, 130)
    expect(drag.current.value).toBe(278)
    move(el, 900)
    expect(drag.current.value).toBe(420)
    move(el, 0)
    expect(drag.current.value).toBe(200)
    expect(commit).not.toHaveBeenCalled()
    el.dispatchEvent(new MouseEvent(`pointerup`))
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith(200)
    expect(drag.dragging.value).toBe(false)
    expect(drag.current.value).toBe(248)
  })

  it(`手柄在被调整那一块的左边时方向反过来（向右拖，那一块变窄）`, () => {
    const { drag } = setup({ direction: -1 })
    const el = makeHandle()
    drag.onPointerDown(pointerDown(el, 100))
    move(el, 130)
    expect(drag.current.value).toBe(218)
  })

  it(`只响应左键；没有移动过就不提交`, () => {
    const { drag, commit } = setup()
    const el = makeHandle()
    drag.onPointerDown(pointerDown(el, 100, 2))
    expect(drag.dragging.value).toBe(false)
    drag.onPointerDown(pointerDown(el, 100))
    el.dispatchEvent(new MouseEvent(`pointerup`))
    expect(commit).not.toHaveBeenCalled()
  })

  it(`左右方向键每次调 16 像素，同样夹在范围内`, () => {
    const { drag, commit } = setup()
    const event = (key: string) => ({ key, preventDefault: vi.fn() }) as unknown as KeyboardEvent
    drag.onKeydown(event(`ArrowRight`))
    expect(commit).toHaveBeenLastCalledWith(264)
    drag.onKeydown(event(`ArrowLeft`))
    expect(commit).toHaveBeenLastCalledWith(232)
    commit.mockClear()
    drag.onKeydown(event(`Enter`))
    expect(commit).not.toHaveBeenCalled()
  })

  it(`双击恢复默认`, () => {
    const { drag, reset } = setup()
    drag.onDblclick()
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it(`上下限按拖动开始那一刻取：窗口变化后不会用旧的范围`, () => {
    let max = 300
    const { drag } = setup({ limits: () => ({ min: 200, max }) })
    const el = makeHandle()
    max = 260
    drag.onPointerDown(pointerDown(el, 0))
    move(el, 500)
    expect(drag.current.value).toBe(260)
  })
})

describe(`拖拽手柄接在了哪些地方`, () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

  it(`写页目录、排版页双屏中缝、稿子页导航都用 useWidthDrag，并记住宽度`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toContain(`class="outline-resize"`)
    expect(editor).toContain(`class="dual-resize"`)
    expect(editor).toContain(`rememberPanelWidth(\`outline\``)
    expect(editor).toContain(`rememberPanelWidth(\`dualPhone\``)
    expect(read(`apps/web/src/views/DraftsView.vue`)).toContain(`useWidthDrag(`)
  })

  it(`每个手柄都能用键盘调（separator + tabindex + 方向键）并双击恢复`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    for (const name of [`outlineDrag`, `dualPhoneDrag`]) {
      expect(editor).toContain(`@keydown="${name}.onKeydown"`)
      expect(editor).toContain(`@dblclick="${name}.onDblclick"`)
    }
    expect(editor.match(/role="separator"/g)?.length).toBeGreaterThanOrEqual(2)
  })
})
