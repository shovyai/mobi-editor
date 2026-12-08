import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const header = read(`apps/web/src/components/shell/AppHeader.vue`)
const dock = read(`apps/web/src/components/shell/MobileDock.vue`)
const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
const tokens = read(`apps/web/src/assets/tokens.css`)
const bar = read(`apps/web/src/components/ai/AiRevisionBar.vue`)
const column = read(`apps/web/src/components/ai/AiCompareColumn.vue`)
const inlineHook = read(`apps/web/src/composables/useAiInlineDiff.ts`)
const inlineField = read(`apps/web/src/utils/ai/inline-field.ts`)

function rule(source: string, selector: string) {
  const start = source.indexOf(`${selector} {`)
  expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf(`}`, start))
}

describe(`手机顶栏：AI 改写期间`, () => {
  const mobile = header.slice(header.indexOf(`<header class="mobile-header">`), header.indexOf(`</header>`, header.indexOf(`<header class="mobile-header">`)))

  it(`顶栏中间换成「AI 改写 N 处」，右边换成朱砂「完成」（= 全部保留）；平时是三步页签和「⋯」`, () => {
    expect(mobile).toContain(`v-if="aiReviewing"`)
    expect(mobile).toMatch(/AI 改写/u)
    expect(mobile).toContain(`ai.reviewItems.value.length`)
    expect(mobile).toMatch(/<button[^>]*class="mobile-header__done"[^>]*@click="ai\.finish\(\)"/u)
    expect(mobile).toMatch(/v-else[^>]*class="mobile-header__steps"/u)
    expect(header).toContain(`const aiReviewing = computed(() => isMobile.value && ai.active.value)`)
  })

  it(`「完成」是朱砂胶囊，触屏高度不小于 36`, () => {
    const done = rule(header, `.mobile-header__done`)
    expect(done).toContain(`background: var(--mobi-primary-fill)`)
    expect(done).toContain(`color: var(--mobi-text-on-primary)`)
    expect(done).toContain(`border-radius: var(--mobi-radius-full)`)
    expect(done).toMatch(/height: (3[6-9]|4\d)px/u)
  })
})

describe(`手机审阅期间的版面`, () => {
  it(`底栏（胶囊工具栏和「下一步」）在审阅期间收起，让位给审阅卡`, () => {
    expect(dock).toContain(`useAiRewrite()`)
    expect(dock).toMatch(/if \(aiActive\.value\)\s*return false/u)
  })

  it(`写页挂着审阅卡；审阅期间卡片底边让出审阅卡的高度（令牌 --mobi-mobile-review-h）`, () => {
    expect(editor).toContain(`<AiReviewCard />`)
    expect(editor).toContain(`'is-reviewing': aiReviewing`)
    expect(tokens).toMatch(/--mobi-mobile-review-h: \d+px/u)
    const phone = editor.slice(editor.indexOf(`写页（手机）：正文卡片`))
    expect(rule(phone, `.is-write .codeMirror-wrapper.is-reviewing`)).toContain(`var(--mobi-mobile-review-h)`)
  })

  it(`手机也用行内标注：计划不再排除手机，并排的对照栏只在桌面`, () => {
    expect(inlineHook).not.toContain(`!uiStore.isMobile`)
    expect(inlineHook).toMatch(/\(uiStore\.isMobile \|\| !ai\.compareOpen\.value\)/u)
  })

  it(`行内标注里的操作条和「看原文」在手机上隐藏（审阅卡里有同样的按钮）`, () => {
    expect(inlineField).toMatch(/'@media \(max-width: 768px\)': \{[^}]*'\.cm-ai-actions': \{ display: `none` \}/u)
    expect(inlineField).toContain(`'.cm-ai-original-toggle': { display: \`none\` }`)
  })

  it(`旧的手机修订栏和对照栏头部已经去掉：修订栏组件不再渲染条，对照栏只剩桌面`, () => {
    expect(bar).not.toContain(`data-ai-revision-bar`)
    expect(bar).not.toContain(`data-ai-compare-toggle`)
    expect(column).not.toContain(`ai-compare__bar`)
    expect(column).not.toContain(`data-ai-compare-keep-all`)
  })
})
