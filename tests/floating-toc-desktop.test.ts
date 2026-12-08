import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const floatingToc = read(`apps/web/src/components/editor/FloatingToc.vue`)
const editorTools = read(`apps/web/src/components/editor/EditorTools.vue`)
const uiStore = read(`apps/web/src/stores/ui.ts`)
const codemirrorEditor = read(`apps/web/src/views/CodemirrorEditor.vue`)

// 背景：写页左侧目录面板由「目录显示」偏好（isOutlineShown，落盘，存储键是原来的
// isShowFloatingToc）决定要不要出现；编辑栏不够宽摆不下面板时，退回悬浮目录浮层
// （isFloatingTocOpen，不落盘）。工具栏「目录」按钮（EditorTools.vue）是双语义的：
// 编辑栏够宽时切偏好，不够宽时切浮层开合。
describe(`写页目录：桌面端工具栏按钮和悬浮按钮不再重复`, () => {
  it(`悬浮圆按钮只在手机端渲染，桌面端（有工具栏目录按钮）不再出现`, () => {
    expect(floatingToc).toMatch(/v-show="active && isMobile"/u)
  })

  it(`上一位代理加的窄桌面 !important 规则和专用 class 已经删掉`, () => {
    expect(floatingToc).not.toContain(`!important`)
    expect(floatingToc).not.toContain(`floating-toc-trigger`)
    expect(floatingToc).not.toMatch(/min-width: 769px.*max-width: 1279px/su)
  })

  it(`目录浮层是否展开看 isFloatingTocOpen：手机悬浮按钮和窄桌面工具栏按钮共用，固定住时都优先显示`, () => {
    expect(floatingToc).toContain(`isPanelVisible = computed(() => props.active && (isFloatingTocOpen.value || isPinFloatingToc.value))`)
  })

  it(`点击面板外部关闭时，不会把工具栏的目录按钮自己也算作「外部」（否则一点就先开又被关掉）`, () => {
    expect(floatingToc).toMatch(/ignore:\s*\[[^\]]*toc-toggle-btn[^\]]*\]/u)
    expect(editorTools).toContain(`toc-toggle-btn`)
  })
})

describe(`写页目录：左侧面板用「目录显示」偏好，浮层开合是另一个不落盘的状态`, () => {
  it(`store 里目录显示偏好用的是原存储键 isShowFloatingToc，默认 true`, () => {
    expect(uiStore).toContain(`isOutlineShown = store.reactive(addPrefix(\`isShowFloatingToc\`), true)`)
  })

  it(`store 里不再有清旧键的 discardLegacyFloatingTocKey`, () => {
    expect(uiStore).not.toContain(`discardLegacyFloatingTocKey`)
  })

  it(`目录浮层开合是一个不落盘的 ref，默认收起`, () => {
    expect(uiStore).toContain(`isFloatingTocOpen = ref(false)`)
  })

  it(`showOutline 依赖的是目录显示偏好，不是浮层开合状态`, () => {
    expect(codemirrorEditor).toMatch(/showOutline = computed\(\(\) => !isMobile\.value && step\.value === `write` && isOutlineShown\.value && viewMode\.value !== `preview` && outlineFits\.value\)/u)
    expect(codemirrorEditor).not.toMatch(/showOutline = computed\([^)]*isFloatingTocOpen/u)
  })

  it(`工具栏「目录」按钮按编辑栏宽度（wide prop）切不同的状态：够宽切偏好，不够宽切浮层`, () => {
    expect(editorTools).toContain(`uiStore.toggleOutlineShown()`)
    expect(editorTools).toContain(`uiStore.toggleFloatingTocOpen()`)
    expect(editorTools).toMatch(/if\s*\(\s*props\.wide\s*\)/u)
  })

  it(`把编辑栏够不够宽传给 EditorTools 的 wide prop`, () => {
    expect(codemirrorEditor).toContain(`<EditorTools v-if="!isMobile" :wide="outlineFits" />`)
  })

  it(`设置菜单「显示 / 隐藏目录」切的也是目录显示偏好，不是浮层开合`, () => {
    const settingsDropdown = read(`apps/web/src/components/editor/editor-header/SettingsDropdown.vue`)
    expect(settingsDropdown).toContain(`uiStore.toggleOutlineShown()`)
  })
})
