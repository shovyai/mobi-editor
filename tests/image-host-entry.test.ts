import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

// ui.ts 靠 unplugin-auto-import 注入全局函数，这里和 ui-store-view-mode.test.ts 一样手动 stub
const requireFromWeb = createRequire(resolve(process.cwd(), `apps/web/package.json`))
const vue = await import(`vue`)
const { createPinia, defineStore, setActivePinia } = requireFromWeb(`pinia`) as typeof import('pinia')
const { useDark, useToggle } = requireFromWeb(`@vueuse/core`) as typeof import('@vueuse/core')

for (const [name, value] of Object.entries({
  ref: vue.ref,
  computed: vue.computed,
  watch: vue.watch,
  onMounted: vue.onMounted,
  onBeforeUnmount: vue.onBeforeUnmount,
  defineStore,
  useDark,
  useToggle,
}))
  vi.stubGlobal(name, value)

const { useUIStore } = await import(`@/stores/ui`)

const read = (path: string) => readFileSync(resolve(process.cwd(), `apps/web/src`, path), `utf8`)

describe(`图床入口：强制显示图床设置的标记`, () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it(`从「高级：自定义图床」打开时置位，关闭后复位`, async () => {
    const ui = useUIStore()
    expect(ui.uploadImgDialogHostSettings).toBe(false)

    ui.openUploadImgDialog(undefined, { hostSettings: true })
    expect(ui.isShowUploadImgDialog).toBe(true)
    await vue.nextTick()
    expect(ui.uploadImgDialogHostSettings).toBe(true)

    ui.toggleShowUploadImgDialog(false)
    await vue.nextTick()
    expect(ui.uploadImgDialogHostSettings).toBe(false)
  })

  it(`不带选项打开（如「我的图片」入口）时不显示图床设置，即使上次没复位`, () => {
    const ui = useUIStore()
    ui.uploadImgDialogHostSettings = true

    ui.openUploadImgDialog()
    expect(ui.uploadImgDialogHostSettings).toBe(false)
  })

  it(`带页签打开时仍保留页签，标记独立`, () => {
    const ui = useUIStore()
    ui.openUploadImgDialog(`mp`, { hostSettings: true })
    expect(ui.uploadImgDialogInitialTab).toBe(`mp`)
    expect(ui.uploadImgDialogHostSettings).toBe(true)
  })
})

describe(`图床入口`, () => {
  it(`图片空间模式下，标记置位显示图床设置，复位显示图片面板`, () => {
    const dialog = read(`components/editor/UploadImgDialog.vue`)
    expect(dialog).toContain(`<ImageSpacePanel v-if="assetLibraryEnabled && !uiStore.uploadImgDialogHostSettings" />`)
    expect(dialog).toMatch(/<DialogContent v-else class="md:max-w-3xl/)
  })

  it(`设置菜单：图片空间模式有「高级：自定义图床」，且排在最后一组`, () => {
    const source = read(`components/editor/editor-header/SettingsDropdown.vue`)
    expect(source).toContain(`高级：自定义图床`)
    expect(source).toContain(`hostSettings: true`)
    expect(source.indexOf(`高级：自定义图床`)).toBeGreaterThan(source.indexOf(`isDark ? `))
  })

  it(`设置菜单：非图片空间模式文案保持「图床配置」`, () => {
    expect(read(`components/editor/editor-header/SettingsDropdown.vue`)).toContain(`图床配置`)
  })

  it(`插图面板：hasImageHost 含图片空间，所以图片空间模式下不引导去配置图床`, () => {
    const source = read(`components/editor/ImageQuickInsertDialog.vue`)
    expect(source).toMatch(/const hasImageHost = computed\(\(\) => isConfiguredImageHost\(imgHost\.value\) \|\| assetLibraryEnabled\)/)
    expect(source).toMatch(/v-if="\(activeTab === 'single' \|\| activeTab === 'batch'\) && !hasImageHost"[\s\S]{0,800}toggleShowUploadImgDialog\(true\)/)
  })
})
