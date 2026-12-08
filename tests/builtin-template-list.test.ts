import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), `utf8`)
}

describe(`内置模板入口接线`, () => {
  it(`模板弹窗有「内置模板」「我的模板」两个页签，默认选内置模板`, () => {
    const dialog = readSource(`apps/web/src/components/editor/TemplateDialog.vue`)
    expect(dialog).toContain(`BuiltinTemplateList`)
    expect(dialog).toContain(`内置模板`)
    expect(dialog).toContain(`我的模板`)
    expect(dialog).toMatch(/const activeTab = ref\(`builtin`\)/u)
    expect(dialog).toContain(`v-model="activeTab"`)
    expect(dialog).toContain(`<TabsContent value="builtin"`)
    expect(dialog).toContain(`<TabsContent value="mine"`)
  })

  it(`文章菜单的「应用模板」打开「我的模板」页签，弹窗打开后复位为内置模板`, () => {
    const ui = readSource(`apps/web/src/stores/ui.ts`)
    expect(ui).toMatch(/const templateDialogTab = ref<'builtin' \| 'mine'>\(`builtin`\)/u)
    expect(ui).toMatch(/\n\s+templateDialogTab,/u)
    const postItem = readSource(`apps/web/src/components/editor/post-slider/PostItem.vue`)
    const apply = postItem.slice(postItem.indexOf(`function applyTemplate`))
    expect(apply.indexOf(`uiStore.templateDialogTab = \`mine\``)).toBeGreaterThan(-1)
    expect(apply.indexOf(`uiStore.templateDialogTab = \`mine\``)).toBeLessThan(apply.indexOf(`toggleShowTemplateDialog(true)`))
    const dialog = readSource(`apps/web/src/components/editor/TemplateDialog.vue`)
    expect(dialog).toContain(`watch(() => uiStore.isShowTemplateDialog`)
    expect(dialog).toContain(`activeTab.value = uiStore.templateDialogTab`)
    expect(dialog).toContain(`uiStore.templateDialogTab = \`builtin\``)
  })

  it(`套用后才关弹窗；插入失败（编辑器未挂载）时弹窗保持打开`, () => {
    const list = readSource(`apps/web/src/components/editor/BuiltinTemplateList.vue`)
    const insert = list.slice(list.indexOf(`function onInsert`), list.indexOf(`</script>`))
    expect(insert).toMatch(/if \(insertTemplate\(item\)\)/u)
  })

  it(`套用前的确认框说明主色和标题样式会恢复默认`, () => {
    const composable = readSource(`apps/web/src/composables/useBuiltinTemplate.ts`)
    expect(composable).toContain(`撤销只能还原正文，主题可以到主题库里换回去。自定义的主色和标题样式会恢复为该主题的默认值。`)
  })

  it(`工具栏入口叫「模板」`, () => {
    const toolbar = readSource(`apps/web/src/components/editor/MarkdownToolbar.vue`)
    expect(toolbar).toContain(`<MobiIcon :icon="LayoutTemplate" class="mr-2" /> 模板`)
    expect(toolbar).not.toContain(`正文模板`)
  })

  it(`内置模板列表有套用和插入两个动作，完成后关弹窗`, () => {
    const list = readSource(`apps/web/src/components/editor/BuiltinTemplateList.vue`)
    expect(list).toContain(`data-template-action="apply"`)
    expect(list).toContain(`data-template-action="insert"`)
    expect(list).toContain(`toggleShowTemplateDialog(false)`)
    expect(list).toContain(`filterTemplates`)
  })
})
