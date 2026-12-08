import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (path: string) => readFileSync(resolve(root, path), `utf8`)
const fontsCss = read(`apps/web/src/assets/fonts.css`)

const SLICES = [`ui`, `common`, `rest`, `rare`] as const
/** 每片的体积上限（字节）。ui 是每个页面都会碰到的，common 是用户写稿名时的常用字 */
const MAX_BYTES = { ui: 200_000, common: 450_000, rest: 1_200_000, rare: 1_500_000 }
const dir = `apps/web/src/assets/fonts`

describe(`思源宋体标题子集：声明`, () => {
  const faces = fontsCss.match(/@font-face\s*\{[^}]*\}/g) ?? []

  it(`四片 @font-face：同一个自家名字、woff2、swap、字重给范围（避免 600 被合成粗体）、各有 unicode-range`, () => {
    expect(faces).toHaveLength(SLICES.length)
    for (const [index, face] of faces.entries()) {
      expect(face).toMatch(/font-family:\s*"Mobi Title Serif"/)
      expect(face).toContain(`src: url(./fonts/mobi-title-serif-${SLICES[index]}.woff2) format("woff2")`)
      expect(face).toMatch(/font-display:\s*swap/)
      expect(face).toMatch(/font-weight:\s*400 700/)
      expect(face).toMatch(/unicode-range:\s*U\+/)
    }
  })

  it(`字体令牌：子集在前，系统宋体栈在后`, () => {
    expect(read(`apps/web/src/assets/tokens.css`)).toMatch(/--mobi-font-title:\s*"Mobi Title Serif",\s*"Songti SC"/)
  })

  it(`tailwind 的 font-serif-cn 指向标题字体`, () => {
    const config = createRequire(import.meta.url)(resolve(root, `apps/web/tailwind.config.cjs`))
    expect(config.theme.extend.fontFamily[`serif-cn`]).toEqual([`var(--mobi-font-title)`])
  })

  it(`fonts.css 在入口里动态引入，不进首屏样式`, () => {
    expect(read(`apps/web/src/main.ts`)).toMatch(/import\(`@\/assets\/fonts\.css`\)|import\('@\/assets\/fonts\.css'\)/)
    expect(read(`apps/web/src/assets/tokens.css`)).not.toMatch(/@import[^;]*fonts\.css/)
  })
})

describe(`思源宋体标题子集：文件`, () => {
  const meta = JSON.parse(read(`${dir}/mobi-title-serif.meta.json`))

  it(`来源和许可证写明，源字体指纹在`, () => {
    expect(meta.license).toBe(`OFL-1.1`)
    expect(meta.source).toMatch(/SourceHanSerifSC-Medium\.otf/)
    expect(meta.sourceSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(read(`third_party/licenses/SourceHanSerif-OFL.txt`)).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/)
    expect(read(`THIRD_PARTY_NOTICES.md`)).toMatch(/Source Han Serif[\s\S]*OFL|思源宋体[\s\S]*OFL/)
  })

  for (const name of SLICES) {
    it(`${name} 片：woff2 存在、指纹一致、体积不超 ${MAX_BYTES[name] / 1000} KB、源字体里没有缺字`, () => {
      const slice = meta.slices[name]
      const path = resolve(root, dir, slice.file)
      expect(existsSync(path)).toBe(true)
      expect(createHash(`sha256`).update(readFileSync(path)).digest(`hex`)).toBe(slice.sha256)
      expect(statSync(path).size).toBe(slice.bytes)
      expect(slice.bytes).toBeLessThanOrEqual(MAX_BYTES[name])
      expect(slice.missingFromSource).toEqual([])
    })
  }

  it(`四片的字符互不重叠（重叠会让浏览器多下载一片）`, () => {
    const seen = new Map<number, string>()
    const dup: string[] = []
    for (const name of SLICES) {
      for (const cp of meta.slices[name].codepoints as number[]) {
        if (seen.has(cp))
          dup.push(`${String.fromCodePoint(cp)}:${seen.get(cp)}/${name}`)
        seen.set(cp, name)
      }
    }
    expect(dup).toEqual([])
  })

  it(`静态标题的字在 ui 片里：每个页面只需下载最小的一片`, () => {
    const ui = new Set<number>(meta.slices.ui.codepoints)
    for (const char of `墨笔稿子素材发布前检查差一步就能发了复制到公众号推送草稿箱已连接管理账号0123456789ABCabc，。、！？：；“”（）《》—…·`)
      expect(ui.has(char.codePointAt(0)!), char).toBe(true)
  })

  it(`gB2312 一级二级的字都被某一片收了`, () => {
    const all = new Set<number>(SLICES.flatMap(name => meta.slices[name].codepoints as number[]))
    const decoder = new TextDecoder(`gb2312`)
    const missing: string[] = []
    for (let hi = 0xB0; hi < 0xF8; hi++) {
      for (let lo = 0xA1; lo < 0xFF; lo++) {
        const char = decoder.decode(new Uint8Array([hi, lo]))
        // D7FA–D7FE 是 GB2312 没有分配的格子，WHATWG 解码器把它们映射到私有区，只看汉字
        if (/\p{Script=Han}/u.test(char) && !all.has(char.codePointAt(0)!))
          missing.push(char)
      }
    }
    expect(missing).toEqual([])
  })

  it(`脚本和字符表入库`, () => {
    expect(existsSync(resolve(root, `scripts/title-font-chars.txt`))).toBe(true)
    expect(existsSync(resolve(root, `scripts/build-title-font.py`))).toBe(true)
  })
})

describe(`宋体只用在 20px 以上的标题`, () => {
  const files = [
    `apps/web/src/components/shell/AppHeader.vue`,
    `apps/web/src/components/drawers/BottomSheet.vue`,
    `apps/web/src/components/drawers/SideDrawer.vue`,
    `apps/web/src/components/publish/AccountDrawer.vue`,
    `apps/web/src/views/DraftsView.vue`,
    `apps/web/src/views/PublishView.vue`,
  ]
  const BIG = /text-(?:xl|2xl|3xl|mobi-page|mobi-display)\b/

  it(`用 font-serif-cn 的元素，同一个 class 里必须带 20px 以上的字号；标志「墨 笔」除外`, () => {
    const bad: string[] = []
    for (const file of files) {
      read(file).split(`\n`).forEach((line, index) => {
        if (/font-serif-cn/.test(line) && !BIG.test(line) && !/墨 笔/.test(line))
          bad.push(`${file}:${index + 1}`)
      })
    }
    expect(bad).toEqual([])
  })

  it(`稿名输入框 .write-title 用标题字体`, () => {
    expect(read(`apps/web/src/views/CodemirrorEditor.vue`)).toMatch(/\.write-title \{[^}]*font-family:\s*var\(--mobi-font-title\)/)
  })
})
