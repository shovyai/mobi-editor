import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizePreviewDual, resolveDualPreview } from '@/utils/preview-device'
import { mirrorOutputHtml, scopeThemeCss } from '@/utils/preview-mirror'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), `utf8`)

describe(`双屏预览：什么时候出现`, () => {
  it(`1920 和 2560 档默认就是双屏（auto），更窄的档没有双屏`, () => {
    expect(resolveDualPreview(`auto`, `wide`)).toBe(true)
    expect(resolveDualPreview(`auto`, `ultra`)).toBe(true)
    for (const tier of [`mobile`, `narrow`, `laptop`, `main`] as const) {
      expect(resolveDualPreview(`auto`, tier)).toBe(false)
      expect(resolveDualPreview(`on`, tier)).toBe(false)
    }
  })

  it(`用户点了普通 / 手机 / 电脑（off）就不再自动双屏；点了双屏（on）宽屏档下保持`, () => {
    expect(resolveDualPreview(`off`, `wide`)).toBe(false)
    expect(resolveDualPreview(`on`, `ultra`)).toBe(true)
  })

  it(`存下来的值只认 auto / on / off，其余退回 auto`, () => {
    expect(normalizePreviewDual(`on`)).toBe(`on`)
    expect(normalizePreviewDual(`off`)).toBe(`off`)
    expect(normalizePreviewDual(`auto`)).toBe(`auto`)
    expect(normalizePreviewDual(undefined)).toBe(`auto`)
    expect(normalizePreviewDual(`dual`)).toBe(`auto`)
  })
})

describe(`预览镜像：手机屏是电脑屏里真实预览的只读副本`, () => {
  it(`主题 CSS 里的 #output 换成镜像自己的作用域，不误伤 #output-wrapper 之类`, () => {
    const css = `:root{--a:1}#output{color:red}#output h1{font-size:2em}#output-wrapper{top:0}.x #output .y{margin:0}`
    expect(scopeThemeCss(css, `output-mirror`)).toBe(`:root{--a:1}#output-mirror{color:red}#output-mirror h1{font-size:2em}#output-wrapper{top:0}.x #output-mirror .y{margin:0}`)
  })

  it(`副本换成镜像作用域的 id，里面所有 id 都去掉（页面上不能有重复 id），内容保持不变`, () => {
    document.body.innerHTML = `<section id="output" class="md"><h1 id="t1">标题</h1><p data-x="1">正文 <a id="a1" href="#">链接</a></p></section>`
    const html = mirrorOutputHtml(document.getElementById(`output`)!, `output-mirror`)
    const holder = document.createElement(`div`)
    holder.innerHTML = html
    const root = holder.firstElementChild!
    expect(root.id).toBe(`output-mirror`)
    expect(root.className).toBe(`md`)
    expect(root.querySelectorAll(`[id]`)).toHaveLength(0)
    expect(root.querySelector(`h1`)?.textContent).toBe(`标题`)
    expect(root.querySelector(`p`)?.getAttribute(`data-x`)).toBe(`1`)
    // 原页面里的节点没被动
    expect(document.getElementById(`t1`)).not.toBeNull()
  })

  it(`镜像里的脚本、事件属性被去掉，副本是只读的`, () => {
    document.body.innerHTML = `<section id="output"><p onclick="alert(1)">x</p><script>alert(2)</script></section>`
    const html = mirrorOutputHtml(document.getElementById(`output`)!, `output-mirror`)
    expect(html).not.toMatch(/onclick|<script/i)
  })
})

describe(`双屏在排版页里的结构`, () => {
  const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)

  it(`设备切换多一个「双屏」，只在宽屏档出现`, () => {
    expect(editor).toMatch(/v-if="dualAvailable"[\s\S]{0,300}双屏/)
  })

  it(`双屏时左边是手机镜像，右边是真实预览的电脑窗口`, () => {
    expect(editor).toContain(`<PreviewMirror`)
    expect(editor).toMatch(/dual-stage/)
    // 默认 392，手机那一块的宽度可以拖（--dual-phone-w）
    expect(editor).toMatch(/\.dual-phone \{[^}]*width: var\(--dual-phone-w, 392px\)/)
  })

  it(`双屏里电脑窗口不封顶、不居中，贴着手机和右栏，三处间隙都是 16`, () => {
    expect(editor).toMatch(/\.dual-stage > :deep\(\.device-mac\) \{[^}]*max-width: none[^}]*margin-inline: 0/)
  })

  it(`窗口宽度变了，排版页左右栏清掉「拖过」标记再各算一遍，保持同宽`, () => {
    expect(editor).toMatch(/watch\(windowWidth, \(\) => \{\s*if \(step\.value !== `layout`\)\s*return\s*layoutRailUserSized\.left = false\s*layoutRailUserSized\.right = false\s*requestAnimationFrame/)
  })

  it(`点普通 / 手机 / 电脑会关掉双屏（setPreviewDual('off')），点双屏打开`, () => {
    const ui = read(`apps/web/src/stores/ui.ts`)
    expect(ui).toContain(`setPreviewDual`)
    expect(ui).toMatch(/function setPreviewDevice\(device: PreviewDevice\) \{[^}]*previewDual\.value = `off`/)
  })
})

describe(`预览镜像的更新方式`, () => {
  const mirror = read(`apps/web/src/components/layout/PreviewMirror.vue`)

  it(`同时看内容（#output-wrapper）和主题样式（#md-theme）的变化，主题样式节点被换掉时（head）重新挂`, () => {
    expect(mirror).toContain(`output-wrapper`)
    expect(mirror).toContain(`md-theme`)
    expect(mirror).toMatch(/observe\(document\.head, \{ childList: true \}\)/)
  })

  it(`用 setTimeout 合并更新，不用 requestAnimationFrame（后台标签页里 rAF 会暂停）`, () => {
    expect(mirror).not.toContain(`requestAnimationFrame`)
    expect(mirror).toContain(`window.setTimeout`)
  })

  it(`副本只读：不响应指针，对读屏隐藏`, () => {
    expect(mirror).toContain(`pointer-events: none`)
    expect(mirror).toContain(`aria-hidden="true"`)
  })
})

describe(`预览镜像：手机屏要能滚、能和电脑屏一起滚`, () => {
  const source = read(`apps/web/src/components/layout/PreviewMirror.vue`)
  const rule = (selector: string) => {
    const match = source.match(new RegExp(`${selector.replace(/\./g, `\\.`)}\\s*\\{([^}]*)\\}`))
    return match?.[1] ?? ``
  }

  it(`能滚动的那一层不能关掉指针事件，否则滚轮和触摸都落不到它上面`, () => {
    const scroller = rule(`.preview-mirror`)
    expect(scroller).toContain(`overflow-y: auto`)
    expect(scroller).not.toContain(`pointer-events: none`)
  })

  it(`副本里的内容仍然只读：点击、悬停穿透给滚动层`, () => {
    expect(rule(`.preview-mirror__page`)).toContain(`pointer-events: none`)
  })

  it(`排版页接了双屏同步滚动`, () => {
    const editor = read(`apps/web/src/views/CodemirrorEditor.vue`)
    expect(editor).toMatch(/usePaneScrollSync\(/)
  })
})
