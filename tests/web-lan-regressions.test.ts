import { createHash, webcrypto } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { sha256Hex } from '@/services/api/image-file'
import { store } from '@/utils/storage'

const read = (file: string) => readFileSync(`apps/web/src/${file}`, `utf8`)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe(`insecure LAN HTTP`, () => {
  it.each([
    [`empty`, new Uint8Array()],
    [`ASCII`, new TextEncoder().encode(`abc`)],
    [`binary`, Uint8Array.from({ length: 259 }, (_, index) => index % 256)],
  ] as const)(`hashes %s bytes with and without Web Crypto`, async (_, bytes) => {
    const expected = createHash(`sha256`).update(bytes).digest(`hex`)
    vi.stubGlobal(`crypto`, webcrypto)
    expect(await sha256Hex(bytes.buffer)).toBe(expected)
    vi.stubGlobal(`crypto`, { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) })
    expect(await sha256Hex(bytes.buffer)).toBe(expected)
    vi.stubGlobal(`crypto`, undefined)
    expect(await sha256Hex(bytes.buffer)).toBe(expected)
  })

  it(`uses safe IDs for telemetry sessions`, () => {
    expect(read(`utils/telemetry.ts`)).toContain(`sessionId = safeRandomId().slice(0, 8)`)
  })

  it.each([
    `components/assets/AssetGrid.vue`,
    `components/assets/RecoveryCodeDialog.vue`,
    `components/publish/AccountDrawer.vue`,
  ])(`uses the LAN clipboard fallback in %s`, (file) => {
    expect(read(file)).toMatch(/\bcopyPlain\b/u)
    expect(read(file)).not.toContain(`navigator.clipboard.writeText`)
  })
})

describe(`reactive local storage`, () => {
  it(`persists synchronous migrations of nested stored data`, async () => {
    const scope = effectScope()
    localStorage.setItem(`accounts-test`, `[{"name":"original"}]`)
    try {
      const accounts = scope.run(() => store.reactive<Array<{ name: string }>>(`accounts-test`, []))!
      accounts.value[0].name = `migrated`
      await nextTick()
      expect(localStorage.getItem(`accounts-test`)).toBe(`[{"name":"migrated"}]`)
    }
    finally {
      scope.stop()
    }
  })

  it(`applies other tabs’ writes and deletions without echoing them and stops on disposal`, async () => {
    const scope = effectScope()
    const value = scope.run(() => store.reactive(`cross-tab-test`, { text: `default` }))!
    const engineSet = vi.spyOn(store.getEngine(), `set`)
    function receive(newValue: string | null) {
      if (newValue === null)
        localStorage.removeItem(`cross-tab-test`)
      else
        localStorage.setItem(`cross-tab-test`, newValue)
      window.dispatchEvent(new StorageEvent(`storage`, { key: `cross-tab-test`, newValue, storageArea: localStorage }))
    }
    try {
      receive(`{"text":"remote"}`)
      await nextTick()
      expect(value.value.text).toBe(`remote`)
      expect(engineSet).not.toHaveBeenCalled()
      receive(null)
      await nextTick()
      expect(value.value.text).toBe(`default`)
      expect(engineSet).not.toHaveBeenCalled()

      value.value.text = `local`
      await nextTick()
      expect(localStorage.getItem(`cross-tab-test`)).toBe(`{"text":"local"}`)
      scope.stop()
      receive(`{"text":"after disposal"}`)
      expect(value.value.text).toBe(`local`)
    }
    finally {
      scope.stop()
    }
  })
})

describe(`editor wiring`, () => {
  const editor = read(`views/CodemirrorEditor.vue`)

  it(`routes the desktop image settings entry to image management`, () => {
    expect(read(`components/editor/editor-header/SettingsDropdown.vue`)).toContain('uiStore.openAssetsPage(`images`)')
  })

  it(`shows template and inline code entries at compact widths`, () => {
    const more = read(`components/editor/MarkdownToolbar.vue`).split(`更多格式`)[1]
    expect(more).toContain(`@select="openTemplates"`)
    expect(more).toContain(`@select="insertCode"`)
  })

  it(`routes all assets drawer rows and shows the image thumbnails`, () => {
    const drawer = read(`components/drawers/AssetsDrawer.vue`)
    expect(drawer).toContain("row.id === 'myimages'")
    expect(drawer).toContain('uiStore.openAssetsPage(`images`)')
    expect(drawer).toContain(`uiStore.openBlockLibrary()`)
    expect(drawer).toContain('uiStore.openLayoutLibrary(`theme`)')
  })

  it(`lets preview image clicks reach the source sync when image layouts are retired`, () => {
    const handler = editor.split(`function handlePreviewContentClick`)[1].split(`const searchTabRef`)[0]
    expect(handler).toMatch(/if \(!isFeatureRetired\(\x60imageLayout\x60\) && target\.closest\(\x60img, figure\x60\)\)/u)
    expect(handler).toContain(`syncEditorToPreviewElement(block)`)
  })

  it(`registers mount cleanup at setup and safely stops the history timer`, () => {
    expect(editor).not.toMatch(/onMounted\(\(\) => \{(?:(?!^\}\)).)*onBeforeUnmount\(/msu)
    expect(editor).toMatch(/const currentPost = posts\.value\[currentPostIndex\.value\]\s*if \(!currentPost\)\s*return/u)
    expect(editor).toContain(`clearInterval(historyTimer.value)`)
  })

  it(`clears progress even when a pasted image upload rejects`, () => {
    expect(editor).toMatch(/const processFiles = async \(\) => \{\s*try \{.*?await uploadImage\(item\).*?finally \{\s*clearInterval\(intervalId\)/su)
  })

  it(`cancels pointer listeners on cancellation and drag teardown`, () => {
    const toc = read(`components/editor/FloatingToc.vue`)
    expect(toc).toContain('document.addEventListener(`pointercancel`, onPointerUp)')
    expect(toc).toContain('document.removeEventListener(`pointercancel`, onPointerUp)')
    expect(toc).toMatch(/return \(\) => \{[^}]*onPointerUp\(\)/u)
  })

  it(`omits retired image layouts from the empty recent activity text`, () => {
    expect(read(`components/library/RecentPage.vue`)).toContain('isFeatureRetired(`imageLayout`)')
  })

  it(`removes unused web components and helpers`, () => {
    expect(existsSync(`apps/web/src/components/editor/BrowserDraftNotice.vue`)).toBe(false)
    expect(existsSync(`apps/web/src/utils/theme-swatch.ts`)).toBe(false)
    expect(read(`utils/storage.ts`)).not.toContain(`customReactive`)
  })
})
