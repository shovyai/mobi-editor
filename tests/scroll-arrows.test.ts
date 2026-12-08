import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveScrollArrows, scrollTargetFor } from '@/utils/scroll-arrows'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`标签栏箭头：什么时候显示`, () => {
  it(`放得下时两边都不显示`, () => {
    expect(resolveScrollArrows({ scrollLeft: 0, clientWidth: 300, scrollWidth: 300 })).toEqual({ left: false, right: false })
    expect(resolveScrollArrows({ scrollLeft: 0, clientWidth: 300, scrollWidth: 301 })).toEqual({ left: false, right: false })
  })

  it(`在最左边只显示右箭头`, () => {
    expect(resolveScrollArrows({ scrollLeft: 0, clientWidth: 300, scrollWidth: 520 })).toEqual({ left: false, right: true })
  })

  it(`在中间两边都显示`, () => {
    expect(resolveScrollArrows({ scrollLeft: 100, clientWidth: 300, scrollWidth: 520 })).toEqual({ left: true, right: true })
  })

  it(`滚到最右只显示左箭头，亚像素误差不算还能滚`, () => {
    expect(resolveScrollArrows({ scrollLeft: 220, clientWidth: 300, scrollWidth: 520 })).toEqual({ left: true, right: false })
    expect(resolveScrollArrows({ scrollLeft: 219.4, clientWidth: 300, scrollWidth: 520 })).toEqual({ left: true, right: false })
  })
})

describe(`标签栏箭头：点一下滚多远`, () => {
  it(`向右滚大半屏，留出一点上下文`, () => {
    const target = scrollTargetFor(`right`, { scrollLeft: 0, clientWidth: 300, scrollWidth: 900 })
    expect(target).toBeGreaterThan(150)
    expect(target).toBeLessThan(300)
  })

  it(`向左同理`, () => {
    const target = scrollTargetFor(`left`, { scrollLeft: 500, clientWidth: 300, scrollWidth: 900 })
    expect(500 - target).toBeGreaterThan(150)
    expect(500 - target).toBeLessThan(300)
  })

  it(`不会滚出两端`, () => {
    expect(scrollTargetFor(`left`, { scrollLeft: 40, clientWidth: 300, scrollWidth: 900 })).toBe(0)
    expect(scrollTargetFor(`right`, { scrollLeft: 560, clientWidth: 300, scrollWidth: 900 })).toBe(600)
  })
})

describe(`库列的分类标签栏`, () => {
  const source = readSource(`apps/web/src/components/library/LibraryColumn.vue`)
  const flatBlock = source.slice(source.indexOf(`v-if="flatTabs && props.categories.length"`) - 400, source.indexOf(`v-else-if="props.categories.length"`))

  it(`单行滚动的标签栏两边各有一个可点的箭头按钮，带无障碍名称`, () => {
    expect(flatBlock).toMatch(/<button[^>]*aria-label="向左滚动分类"/)
    expect(flatBlock).toMatch(/<button[^>]*aria-label="向右滚动分类"/)
    expect(flatBlock).toMatch(/@click="scrollTabs\(`left`\)"/)
    expect(flatBlock).toMatch(/@click="scrollTabs\(`right`\)"/)
  })

  it(`箭头只在那个方向还有内容时才出现`, () => {
    expect(flatBlock).toMatch(/v-if="tabArrows\.left"/)
    expect(flatBlock).toMatch(/v-if="tabArrows\.right"/)
  })

  it(`箭头在标签栏外面，不会被滑动下划线的 MutationObserver 当成标签`, () => {
    const tabsStart = flatBlock.indexOf(`class="library-column__tabs"`)
    const tabsEnd = flatBlock.indexOf(`</div>`, tabsStart)
    expect(flatBlock.slice(tabsStart, tabsEnd)).not.toContain(`library-column__arrow`)
  })

  it(`滚动、尺寸变化、标签变化都会刷新箭头状态`, () => {
    expect(source).toContain(`resolveScrollArrows`)
    expect(source).toMatch(/@scroll\.passive="updateTabArrows"/)
    expect(source).toContain(`ResizeObserver`)
  })

  it(`标签栏仍然可以横向滚动（滚动条本身仍是隐藏的）`, () => {
    expect(source).toMatch(/\.library-column--flat \.library-column__tabs\s*\{[^}]*overflow-x:\s*auto/)
  })
})
