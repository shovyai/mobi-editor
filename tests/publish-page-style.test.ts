import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDots } from '@/components/publish/publish-checks'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)
const view = read(`apps/web/src/views/PublishView.vue`)

/** 取样式里某条选择器的全部声明（同一个选择器在 @media 里可能再出现一次，合并起来看） */
function rule(selector: string, source = view) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, `\\$&`)
  return [...source.matchAll(new RegExp(`\\n\\s*${escaped} \\{([^}]*)\\}`, `g`))].map(match => match[1]).join(`\n`)
}

describe(`检查结果的一排小条`, () => {
  it(`一项一条，通过是 ok、建议看一眼是 warn，顺序和清单一致`, () => {
    const checks = [
      { id: `a`, ok: true, title: ``, detail: `` },
      { id: `b`, ok: false, title: ``, detail: `` },
      { id: `c`, ok: true, title: ``, detail: `` },
    ]
    expect(checkDots(checks)).toEqual([`ok`, `warn`, `ok`])
    expect(checkDots([])).toEqual([])
  })

  it(`页面上画出来，不朗读（文字摘要已经说了结果）`, () => {
    expect(view).toMatch(/class="check-dots" aria-hidden="true"/)
    expect(view).toContain(`checkDots(checks.value)`)
  })
})

describe(`发布页：画布上三块浮起面板`, () => {
  it(`页面底色是画布 --mobi-desk`, () => {
    expect(view).toMatch(/class="publish-page[^"]*bg-mobi-desk/)
  })

  it(`面板：24px 圆角、环境阴影、面板底色，没有 1px 边框`, () => {
    const css = rule(`.publish-card`)
    expect(css).toContain(`border-radius: var(--mobi-radius-panel)`)
    expect(css).toContain(`box-shadow: var(--mobi-elev-ambient)`)
    expect(css).toContain(`background: var(--mobi-surface)`)
    expect(css).not.toMatch(/border: 1px/)
  })

  it(`检查清单、复制、导出都是面板`, () => {
    expect(view).toMatch(/<section class="publish-card pg-check"/)
    expect(view).toMatch(/<article class="publish-card pg-copy/)
    expect(view).toMatch(/<article class="publish-card pg-export"/)
  })

  it(`桌面两列：左 700 封顶，右 380–460，面板间 16px；1920 起各放宽一档`, () => {
    expect(view).toMatch(/grid-template-columns: minmax\(0, 700px\) minmax\(380px, 460px\)/)
    expect(view).toMatch(/column-gap: 16px/)
    expect(view).toMatch(/@media \(min-width: 1920px\)[\s\S]*?grid-template-columns: minmax\(0, 760px\) minmax\(420px, 500px\)/)
  })

  it(`推送表单展开时复制和导出仍挪到左边清单下面`, () => {
    expect(view).toContain(`.is-composing .pg-copy`)
    expect(view).toContain(`grid-row: 1 / span 4`)
  })
})

describe(`检查卡片`, () => {
  it(`每项一张卡：分组底、16px 圆角，图标 | 文字 | 操作三列`, () => {
    const css = rule(`.check-row`)
    expect(css).toContain(`background: var(--mobi-surface-sunken)`)
    expect(css).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(css).toContain(`grid-template-columns: 36px minmax(0, 1fr) auto`)
    expect(css).not.toMatch(/border-top/)
  })

  it(`状态图标是 36px 的圆角方块（12px），成功薄荷、提醒奶油`, () => {
    const chip = rule(`.check-row__chip`)
    expect(chip).toContain(`width: 36px`)
    expect(chip).toContain(`height: 36px`)
    expect(chip).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(rule(`.check-row__chip.is-ok`)).toContain(`background: var(--mobi-ok-soft)`)
    expect(rule(`.check-row__chip.is-warn`)).toContain(`background: var(--mobi-caution-soft)`)
  })

  it(`操作按钮是胶囊小按钮（32px），不再是 40px 的描边按钮`, () => {
    expect(view).toMatch(/<Button[^>]*size="sm"[^>]*class="check-row__action/)
    expect(rule(`.check-row__action`)).toContain(`border-radius: var(--mobi-radius-full)`)
  })
})

describe(`复制区`, () => {
  it(`上面是浅绯色块托两页叠放的稿纸，装饰用，不朗读`, () => {
    expect(view).toMatch(/class="copy-art" aria-hidden="true"/)
    expect(view.match(/copy-art__page/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
    const art = rule(`.copy-art`)
    expect(art).toContain(`background: var(--mobi-tint-blush)`)
    expect(art).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(rule(`.copy-art__page`)).toContain(`background: var(--mobi-paper)`)
  })

  it(`标题用宋体 20px（--mobi-font-title / --mobi-fs-xl）`, () => {
    const css = rule(`.copy-title`)
    expect(css).toContain(`font-family: var(--mobi-font-title)`)
    expect(css).toContain(`font-size: var(--mobi-fs-xl)`)
  })

  it(`「复制」是 48px 的朱砂胶囊（size lg + 全圆角）`, () => {
    expect(view).toMatch(/size="lg"[\s\S]{0,200}class="copy-btn/)
    expect(rule(`.copy-btn`)).toContain(`border-radius: var(--mobi-radius-full)`)
  })

  it(`「复制成其他格式」在按钮右边同一行`, () => {
    expect(view).toMatch(/class="copy-row"[\s\S]*?class="copy-action"[\s\S]*?复制成其他格式/)
  })

  it(`手机吸底时不放装饰图，免得吸底条太高`, () => {
    const mobile = /@media \(max-width: 767px\)\s*\{([\s\S]*?)\n\}\n/.exec(view)?.[1] ?? ``
    expect(mobile).toMatch(/\.copy-art\s*\{[^}]*display:\s*none/)
  })
})

describe(`导出：三列小卡片`, () => {
  it(`导出标题 17px，不用宋体（宋体只给 20px 以上的标题）`, () => {
    expect(rule(`.export-title`)).not.toContain(`--mobi-font-title`)
  })

  it(`五种导出都在：Markdown、网页、网页（无样式）、PDF、长图`, () => {
    for (const label of [`Markdown`, `网页`, `网页（无样式）`, `PDF 文档`, `长图`])
      expect(view).toContain(label)
  })

  it(`网格三列、8px 间隙；卡片分组底、16px 圆角`, () => {
    expect(rule(`.export-grid`)).toMatch(/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
    const card = rule(`.export-card`)
    expect(card).toContain(`background: var(--mobi-surface-sunken)`)
    expect(card).toContain(`border-radius: var(--mobi-radius-card)`)
  })

  it(`每张卡一个色块角标，字用色块对应的深色字`, () => {
    for (const tint of [`sand`, `peri`, `butter`, `mint`, `blush`]) {
      const css = rule(`.export-card__badge[data-tint='${tint}']`)
      expect(css, tint).toContain(`background: var(--mobi-tint-${tint})`)
      expect(css, tint).toContain(`color: var(--mobi-tint-${tint}-ink)`)
    }
  })
})

describe(`发布页手机：复制按钮整宽`, () => {
  const publish = readFileSync(resolve(process.cwd(), `apps/web/src/views/PublishView.vue`), `utf8`)
  const mobile = publish.slice(publish.indexOf(`@media (max-width: 767px) {`), publish.indexOf(`@media (min-width: 768px) {`))

  function rule(selector: string) {
    const start = mobile.indexOf(`  ${selector} {`)
    expect(start, `找不到规则 ${selector}`).toBeGreaterThanOrEqual(0)
    return mobile.slice(start, mobile.indexOf(`}`, start))
  }

  it(`复制按钮占满吸底面板的宽度（设计稿 48 高、整宽），三种状态下宽度都不变`, () => {
    expect(rule(`.copy-row`)).toContain(`flex-direction: column`)
    expect(rule(`.copy-action`)).toContain(`width: 100%`)
    expect(rule(`.copy-btn`)).toContain(`width: 100%`)
    expect(rule(`.copy-btn`)).toContain(`min-width: 0`)
  })

  it(`「复制成其他格式」居中，触屏高度不小于 44`, () => {
    expect(rule(`.more-copy`)).toContain(`align-self: center`)
    expect(rule(`.more-copy`)).toMatch(/min-height: 44px/u)
  })
})
