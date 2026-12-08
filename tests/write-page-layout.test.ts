import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OUTLINE_GAP_PX, OUTLINE_PANEL_PX, OUTLINE_WIDE_PX, showWriteOutline, WRITE_PREVIEW_PX } from '@/utils/workspace-layout'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
const outlineRail = read(`apps/web/src/components/editor/OutlineRail.vue`)
const toolbar = read(`apps/web/src/components/editor/MarkdownToolbar.vue`)
const tokens = read(`apps/web/src/assets/tokens.css`)
const imageCard = read(`apps/web/src/utils/editor-content-visibility.ts`)

/** 取某个选择器开头的第一条规则的花括号内容（模板和样式里都按缩进写，规则里不嵌套花括号） */
function rule(source: string, selector: string, from = 0) {
  const start = source.indexOf(`${selector} {`, from)
  expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf(`}`, start))
}

describe(`写页稿名和原文预览的字号（批 1 遗留，设计稿写页标题 34px）`, () => {
  it(`稿名用 3xl，手机再小一档用 2xl`, () => {
    expect(rule(editor, `.write-title`)).toContain(`font-size: var(--mobi-fs-3xl)`)
    const mobile = editor.indexOf(`@media (max-width: 767px)`, editor.indexOf(`.write-title {`))
    expect(rule(editor, `  .write-title`, mobile)).toContain(`font-size: var(--mobi-fs-2xl)`)
  })

  it(`卡片窄的时候（1279 以下）稿名退回 2xl，免得 1024 宽下 15 个字的标题折成两行`, () => {
    const narrow = editor.indexOf(`@media (max-width: 1279px)`, editor.indexOf(`.write-title {`))
    expect(narrow).toBeGreaterThan(0)
    expect(rule(editor, `  .write-title`, narrow)).toContain(`font-size: var(--mobi-fs-2xl)`)
  })

  it(`原文预览的一级标题 2xl、二级标题 xl`, () => {
    expect(rule(editor, `.plain-preview :deep(h1)`)).toContain(`font-size: var(--mobi-fs-2xl)`)
    expect(rule(editor, `.plain-preview :deep(h2)`)).toContain(`font-size: var(--mobi-fs-xl)`)
  })
})

describe(`写页浮起面板（769 起正文卡片和目录，1024 起预览卡片）`, () => {
  const floating = editor.slice(editor.indexOf(`写页（桌面）：浮起面板`))

  it(`画布用 desk，四周留白 16，面板之间的手柄变成 16px 间隙`, () => {
    expect(floating).toMatch(/\.is-write\s*\{[^}]*padding: 8px 16px 16px/u)
    expect(floating).toMatch(/\.is-write\s*\{[^}]*background: var\(--mobi-desk\)/u)
    expect(floating).toMatch(/\.is-write :deep\(\[id\^='reka-splitter-resize-handle-'\]\)\s*\{[^}]*width: 16px/u)
  })

  it(`分栏面板露出阴影：overflow visible !important，同时 min-width: 0`, () => {
    expect(floating).toMatch(/\.is-write :deep\(#editor-panel\)[^{]*\{[^}]*min-width: 0[^}]*overflow: visible !important/u)
    expect(floating).toContain(`.is-write :deep(#preview-panel)`)
  })

  it(`正文是一张卡片：面板圆角 + 环境阴影 + 面板底色`, () => {
    const card = rule(floating, `.is-write .editor-panel`)
    expect(card).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(card).toContain(`box-shadow: var(--mobi-elev-ambient)`)
    expect(card).toContain(`background: var(--mobi-surface)`)
  })

  it(`稿名和正文同一列：桌面写页的稿纸头不再左右缩进 8px`, () => {
    expect(rule(floating, `.is-write .editor-paper`)).toContain(`padding-inline: 0`)
  })

  it(`预览头一行放下：说明文字单行省略，不把收起按钮挤到第二行`, () => {
    expect(rule(floating, `.is-write .workspace-panel__copy`)).toMatch(/flex: 1/u)
    expect(rule(floating, `.is-write .workspace-panel__label`)).toMatch(/white-space: nowrap/u)
    const note = rule(editor, `.write-preview-note`)
    expect(note).toContain(`text-overflow: ellipsis`)
    expect(note).toContain(`white-space: nowrap`)
  })

  it(`预览也是卡片`, () => {
    const card = rule(floating, `.is-write .preview-panel`)
    expect(card).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(card).toContain(`box-shadow: var(--mobi-elev-ambient)`)
  })

  it(`卡片底部有一道渐隐，不拦截鼠标，AI 对照栏打开时不画`, () => {
    const fade = rule(floating, `.is-write .editor-panel:not(.is-compare)::after`)
    expect(fade).toContain(`linear-gradient(to bottom, transparent, var(--mobi-surface)`)
    expect(fade).toContain(`pointer-events: none`)
    expect(editor).toContain(`'is-compare': aiCompareShown`)
  })
})

describe(`工具栏和文末留白（交互对照板 3A）`, () => {
  const floating = editor.slice(editor.indexOf(`写页（桌面）：浮起面板`))

  it(`工具栏高度和离底距离是令牌，工具栏本身从令牌取`, () => {
    expect(tokens).toMatch(/--mobi-write-toolbar-h: 48px/u)
    expect(tokens).toMatch(/--mobi-write-toolbar-gap: 28px/u)
    expect(rule(toolbar, `.markdown-toolbar`)).toContain(`bottom: var(--mobi-write-toolbar-gap)`)
    expect(rule(toolbar, `.markdown-toolbar`)).toContain(`height: var(--mobi-write-toolbar-h)`)
  })

  it(`正文底部留白 = 工具栏高度 + 离底距离 + 一行正文`, () => {
    const scroller = rule(floating, `.is-write .editor-panel__body :deep(.cm-scroller)`)
    expect(scroller).toContain(`var(--mobi-write-toolbar-h)`)
    expect(scroller).toContain(`var(--mobi-write-toolbar-gap)`)
    expect(scroller).toMatch(/padding: 8px 0 calc\(/u)
  })

  it(`渐隐高度不小于这段留白，工具栏压在渐隐上面`, () => {
    const fade = rule(floating, `.is-write .editor-panel:not(.is-compare)::after`)
    expect(fade).toContain(`height: calc(`)
    expect(fade).toContain(`var(--mobi-write-toolbar-h)`)
    expect(rule(toolbar, `.markdown-toolbar`)).toMatch(/z-index: 2\d/u)
  })
})

describe(`目录面板`, () => {
  it(`桌面写页的目录是面板：面板圆角、环境阴影，底部是字数和阅读时长`, () => {
    const panel = rule(outlineRail, `.outline-rail`)
    expect(panel).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(panel).toContain(`box-shadow: var(--mobi-elev-ambient)`)
    expect(outlineRail).toContain(`outline-rail__stats`)
    expect(outlineRail).toContain(`分钟读完`)
  })

  it(`字数和阅读时长由写页传给目录`, () => {
    expect(editor).toMatch(/<OutlineRail[^>]*:char-count="editorCharCount"/u)
    expect(editor).toMatch(/<OutlineRail[^>]*:minutes="Math\.max\(1, readingTime\.minutes\)"/u)
  })

  it(`目录宽 232，和正文卡片隔 16；卡片不够宽（目录 + 间隙 + 640）时退回悬浮目录`, () => {
    expect(OUTLINE_PANEL_PX).toBe(232)
    expect(OUTLINE_GAP_PX).toBe(16)
    expect(showWriteOutline(888)).toBe(true)
    expect(showWriteOutline(887)).toBe(false)
    expect(showWriteOutline(1500)).toBe(true)
    expect(editor).toContain(`showWriteOutline(editorColumnWidth.value, aiCompareShown.value)`)
  })

  it(`aI 并排对照时目录加宽到 380，卡片装不下（目录 + 间隙 + 640）就不显示目录`, () => {
    expect(OUTLINE_WIDE_PX).toBe(380)
    expect(showWriteOutline(380 + 16 + 640, true)).toBe(true)
    expect(showWriteOutline(380 + 16 + 639, true)).toBe(false)
    // 窄桌面（编辑栏 992）：普通显示，并排不显示
    expect(showWriteOutline(992, false)).toBe(true)
    expect(showWriteOutline(992, true)).toBe(false)
  })
})

describe(`写页预览宽度`, () => {
  it(`默认 440px（设计稿 400，留一点给原文预览换行），不再是 520`, () => {
    expect(WRITE_PREVIEW_PX).toBe(440)
    expect(editor).toContain(`writePreviewPx(savedPanelWidths.value.preview)`)
    expect(editor).toContain(`/ mainPx)`)
    expect(editor).not.toContain(`(520 / mainPx)`)
  })
})

describe(`图片封面卡片`, () => {
  it(`卡片用 card 圆角和分组底，不再有等宽字体和 1px 描边`, () => {
    const theme = imageCard.slice(imageCard.indexOf(`embeddedContentProjectionTheme`))
    expect(theme).toContain(`'.cm-image-card'`)
    expect(theme).toContain(`var(--mobi-radius-card)`)
    expect(theme).toContain(`var(--mobi-surface-sunken)`)
    const imageSource = theme.slice(theme.indexOf(`'.cm-image-source'`), theme.indexOf(`'.cm-embedded-content-projection'`))
    expect(imageSource).not.toMatch(/monospace/u)
    expect(imageSource).toContain(`fontFamily: 'var(--mobi-font-sans)'`)
    expect(imageSource).not.toMatch(/border: '1px solid/u)
    // utils 下的 .ts 不引用界面字号令牌（tests/ui-lint-scan.test.ts），小字写 12px
    expect(imageSource).not.toContain(`--mobi-fs-`)
  })

  it(`封面图铺满卡片宽度，高度有上限，裁成封面比例`, () => {
    const theme = imageCard.slice(imageCard.indexOf(`'.cm-image-source__img'`))
    expect(theme).toMatch(/objectFit: 'cover'/u)
    expect(theme).toMatch(/maxHeight: '\d+px'/u)
  })
})

describe(`aI 并排对照时的写页布局`, () => {
  const ai = read(`apps/web/src/components/ai/ai-compare.css`)

  it(`并排时预览收起、行内和会话结束后还给用户：视图模式由 resolveReviewViewMode 决定，用非「用户设置」的 setter`, () => {
    expect(editor).toContain(`resolveReviewViewMode`)
    expect(editor).toMatch(/uiStore\.setViewMode\(next\)/u)
    expect(editor).toMatch(/watch\(\(\) => \[aiCompareShown\.value, aiActive\.value\]/u)
  })

  it(`桌面并排时稿名和 meta 行收起，给对照让位；手机不动`, () => {
    expect(editor).toContain(`<div v-show="!(aiCompareShown && !isMobile)" class="editor-paper">`)
  })

  it(`并排时目录栏加宽：--outline-w 取 OUTLINE_WIDE_PX（380），行内恢复默认`, () => {
    // 并排时目录宽度固定 380（outlinePanelPx 对 wide 返回 OUTLINE_WIDE_PX），行内时取用户拖过的宽度
    expect(editor).toMatch(/'--outline-w': `\$\{outlineWidthPx\}px`/u)
    expect(editor).toMatch(/outlineWidthPx = computed\(\(\) => aiCompareShown\.value \? OUTLINE_WIDE_PX/u)
    expect(editor).toContain(`OUTLINE_WIDE_PX`)
  })

  it(`目录在并排时是两列（原标题 / 改后标题），点一行让对照栏滚到对应行`, () => {
    expect(outlineRail).toContain(`ai.outlinePairs`)
    expect(outlineRail).toContain(`rowForHeading`)
    expect(outlineRail).toContain(`outline-rail__pair`)
    // 改了几个字的标题逐字标注（同对照栏的阈值），重写的标题整条划线 / 整条新增
    expect(outlineRail).toContain(`planInlineMarks`)
    expect(outlineRail).toContain(`sidePieces`)
    expect(rule(outlineRail, `.outline-rail__pair`)).toContain(`grid-template-columns: 1fr 1fr`)
  })

  it(`对照栏里删掉的字划线、新增的字带暖黄底`, () => {
    expect(rule(ai, `.ai-compare__text del`)).toContain(`text-decoration: line-through`)
    expect(rule(ai, `.ai-compare__text ins`)).toContain(`background: var(--mobi-mark)`)
    expect(rule(ai, `.ai-compare__text ins`)).toContain(`text-decoration: none`)
  })
})
