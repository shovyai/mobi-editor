import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { matchMobiAssetUrl } from '../apps/web/src/services/api/image-file'
import { isMobiAssetLibraryUrl } from '../apps/web/src/utils/clipboard-image-status'

const key = `u/abcdefghijkl/2026/09/abcdefghijklmnopqrstuv.jpg`
const good = `https://images.example.com/${key}`

describe(`素材库地址识别`, () => {
  it(`开关关闭时不把素材库地址当成自己的图床`, () => {
    expect(matchMobiAssetUrl(good, false)).toBe(false)
    expect(isMobiAssetLibraryUrl(good)).toBe(false)
  })

  it(`只接受自己的图片域名和约定路径`, () => {
    expect(matchMobiAssetUrl(good, true, `https://images.example.com`)).toBe(true)
    expect(matchMobiAssetUrl(`${window.location.origin}/${key}`, true)).toBe(true)
    expect(matchMobiAssetUrl(`${window.location.origin}/${key.replace(`.jpg`, `.png`)}`, true)).toBe(true)
    expect(matchMobiAssetUrl(good, true)).toBe(false)
    expect(matchMobiAssetUrl(good, true, `https://images.example.com:8443`)).toBe(false)
    expect(matchMobiAssetUrl(`https://cdn.example.com/${key}`, true, `https://cdn.example.com`)).toBe(true)
    expect(matchMobiAssetUrl(`https://example.com/${key}`, true)).toBe(false)
    expect(matchMobiAssetUrl(`https://images.example.com/u/short/2026/09/abcdefghijklmnopqrstuv.webp`, true)).toBe(false)
    expect(matchMobiAssetUrl(`not a url`, true)).toBe(false)
  })
})

describe(`素材库开关默认不改变现有文案`, () => {
  it(`复制警告仍保留原来的图床提示`, () => {
    const copy = readFileSync(resolve(process.cwd(), `apps/web/src/composables/useEditorCopyActions.ts`), `utf8`)
    expect(copy).toContain(`不配图床也可以直接贴`)
    expect(copy).toContain(`还没选图床`)
    expect(copy).toContain(`图片在墨笔素材库，粘贴后公众号通常会自动转存；要最稳可转存到公众号素材库。已照常复制。`)
  })
})
