import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { filterAssets, usageLevel } from '@/utils/asset-grid'

const ROOT = resolve(__dirname, `..`)
const read = (path: string) => readFileSync(resolve(ROOT, path), `utf8`)

const myImages = read(`apps/web/src/components/library/MyImagesPage.vue`)
const library = read(`apps/web/src/components/assets/ImageSpaceLibrary.vue`)
const grid = read(`apps/web/src/components/assets/AssetGrid.vue`)
const panel = read(`apps/web/src/components/assets/ImageSpacePanel.vue`)

/** AssetGrid 的页面变体模板：第一个 <section v-if="variant === 'page'"> 到 <section v-else> */
const gridPage = grid.slice(grid.indexOf(`<section v-if="variant === 'page'"`), grid.indexOf(`<section v-else`))
/** ImageSpaceLibrary 的页面变体模板：<section v-else ...> 到 </template> 之前 */
const libraryPage = library.slice(library.indexOf(`<section v-else`), library.indexOf(`</template>\n\n<style`))
/** ImageSpaceLibrary / AssetGrid 的面板变体（对话框、手机、编辑器里在用的原样式） */
const libraryPanel = library.slice(library.indexOf(`<section v-if="variant === 'panel'"`), library.indexOf(`<section v-else`))
const gridPanel = grid.slice(grid.indexOf(`<section v-else`), grid.indexOf(`</template>\n\n<style`))

function styleOf(source: string) {
  const start = source.indexOf(`<style`)
  return start < 0 ? `` : source.slice(source.indexOf(`>`, start) + 1)
}

/** 取一条 CSS 规则的声明块（选择器整行相等）；找不到就让用例失败 */
function rule(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, `\\$&`)
  const match = styleOf(source).match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, `u`))
  expect(match, selector).not.toBeNull()
  return match![1]
}

function asset(id: string, fileName: string) {
  return {
    id,
    url: `https://img.example/${id}.png`,
    fileName,
    mime: `image/png`,
    sizeBytes: 1024,
    width: 10,
    height: 10,
    createdAt: `2026-10-01T00:00:00Z`,
    lastUsedAt: null,
  }
}

describe(`filterAssets`, () => {
  const items = [asset(`1`, `封面-十月周报.png`), asset(`2`, `Team-Photo.JPG`), asset(`3`, `数据图.png`)]

  it(`空查询（含只有空格）原样返回同一个数组`, () => {
    expect(filterAssets(items, ``)).toBe(items)
    expect(filterAssets(items, `   `)).toBe(items)
  })

  it(`按文件名包含匹配，不分大小写`, () => {
    expect(filterAssets(items, `team`).map(item => item.id)).toEqual([`2`])
    expect(filterAssets(items, `PHOTO`).map(item => item.id)).toEqual([`2`])
    expect(filterAssets(items, `.png`).map(item => item.id)).toEqual([`1`, `3`])
  })

  it(`中文可以匹配`, () => {
    expect(filterAssets(items, `周报`).map(item => item.id)).toEqual([`1`])
    expect(filterAssets(items, `图`).map(item => item.id)).toEqual([`3`])
  })

  it(`没有匹配返回空数组`, () => {
    expect(filterAssets(items, `不存在`)).toEqual([])
  })

  it(`不改入参`, () => {
    const copy = JSON.stringify(items)
    filterAssets(items, `周报`)
    expect(JSON.stringify(items)).toBe(copy)
    expect(items).toHaveLength(3)
  })
})

describe(`usageLevel`, () => {
  it(`比例夹在 0 到 1`, () => {
    expect(usageLevel(50, 200).ratio).toBe(0.25)
    expect(usageLevel(300, 200).ratio).toBe(1)
    expect(usageLevel(-5, 200).ratio).toBe(0)
  })

  it(`quota 不大于 0 时比例是 0、状态正常`, () => {
    expect(usageLevel(100, 0)).toEqual({ ratio: 0, level: `normal` })
    expect(usageLevel(100, -1)).toEqual({ ratio: 0, level: `normal` })
  })

  it(`0.9 是临界：达到就是 warn，0.89 还是 normal`, () => {
    expect(usageLevel(180, 200).level).toBe(`warn`)
    expect(usageLevel(89, 100).level).toBe(`normal`)
    expect(usageLevel(90, 100).level).toBe(`warn`)
    expect(usageLevel(200, 200).level).toBe(`warn`)
  })
})

describe(`页面变体的开关`, () => {
  it(`imageSpaceLibrary 和 AssetGrid 都有 variant 属性，默认 panel`, () => {
    for (const source of [library, grid]) {
      expect(source).toMatch(/variant\?:\s*`panel`\s*\|\s*`page`/u)
      expect(source).toMatch(/variant:\s*`panel`/u)
    }
  })

  it(`对话框里的 ImageSpacePanel 不传 variant，外观不变`, () => {
    expect(panel).not.toMatch(/<ImageSpaceLibrary[^>]*variant/u)
    expect(panel).not.toContain(`:variant`)
    expect(panel).toContain(`<ImageSpaceLibrary v-if="isMobile" />`)
  })

  it(`myImagesPage 只在页面模式下传 page，搜索词交给图片库`, () => {
    expect(myImages).toContain(`useLibraryPageMode`)
    expect(myImages).toMatch(/:variant="pageMode \? 'page' : 'panel'"/u)
    expect(myImages).toContain(`:query="search"`)
    expect(myImages).toContain(`search-placeholder`)
    expect(myImages).toContain(`搜文件名`)
  })

  it(`面板变体的原模板一字不动：两列 grid、复制 URL、行内确认`, () => {
    expect(gridPanel).toContain(`<ul class="grid grid-cols-2 gap-2">`)
    expect(gridPanel).toContain(`复制 URL`)
    expect(gridPanel).toContain(`v-if="canInsert"`)
    expect(libraryPanel).toContain(`<AssetGrid />`)
    expect(libraryPanel).toContain(`已有恢复码？`)
    expect(libraryPanel).toContain(`还没有图片。在正文里粘贴、拖入或插入图片，会自动存到这里。`)
  })
})

describe(`我的图片：网格与图块`, () => {
  it(`minmax(168px, 1fr) 只出现在页面变体的网格规则里`, () => {
    expect(grid.match(/minmax\(168px, 1fr\)/gu)).toHaveLength(1)
    expect(rule(grid, `.asset-tiles`)).toContain(`repeat(auto-fill, minmax(168px, 1fr))`)
    expect(rule(grid, `.asset-tiles`)).toMatch(/gap:\s*14px/u)
    expect(gridPanel).not.toContain(`168px`)
  })

  it(`图块是方块：aspect-ratio 1、card 圆角、裁切、没加载出来时是 sunken 底色`, () => {
    const body = rule(grid, `.asset-tile`)
    expect(body).toMatch(/aspect-ratio:\s*1\b/u)
    expect(body).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(body).toContain(`overflow: hidden`)
    expect(body).toContain(`background: var(--mobi-surface-sunken)`)
    expect(rule(grid, `.asset-tile__img`)).toContain(`object-fit: cover`)
  })

  it(`悬停和键盘焦点都会露出文件名遮罩和按钮，悬停描边用主色`, () => {
    expect(styleOf(grid)).toContain(`.asset-tile:focus-within`)
    expect(styleOf(grid)).toContain(`0 0 0 1.5px var(--mobi-primary)`)
    expect(styleOf(grid)).toContain(`linear-gradient(transparent, rgba(0, 0, 0, 0.5))`)
  })

  it(`图块右上角的图标按钮：28×28、ctl 圆角、surface 底、soft 阴影`, () => {
    const body = rule(grid, `.asset-tile__btn`)
    expect(body).toContain(`width: 28px`)
    expect(body).toContain(`height: 28px`)
    expect(body).toContain(`border-radius: var(--mobi-radius-ctl)`)
    expect(body).toContain(`background: var(--mobi-surface)`)
    expect(body).toContain(`box-shadow: var(--mobi-elev-soft)`)
  })

  it(`复制地址和删除是带 aria-label 的图标按钮`, () => {
    expect(gridPage).toContain(`aria-label="复制图片地址"`)
    expect(gridPage).toContain(`aria-label="删除图片"`)
    expect(gridPage).toContain(`@click="copyUrl(asset.url)"`)
    expect(gridPage).toContain(`v-if="canInsert"`)
  })

  it(`删除二次确认保留 pendingDeleteId，文案和确认、取消都在`, () => {
    expect(gridPage).toContain(`pendingDeleteId`)
    expect(gridPage).toContain(`已经贴进公众号的文章，如果公众号没有转存这张图，会显示不出来`)
    expect(gridPage).toContain(`确认删除`)
    expect(gridPage).toContain(`@click="remove(asset.id)"`)
    expect(gridPage).toMatch(/@click="pendingDeleteId = ``"/u)
    expect(gridPage).toContain(`text-mobi-danger`)
    expect(rule(grid, `.asset-tile__confirm`)).toContain(`color-mix(in srgb, var(--mobi-surface) 85%, transparent)`)
  })

  it(`上传队列在页面变体里是占位图块，四个状态都有模板，并排在已有图片之前`, () => {
    for (const status of [`uploading`, `error`, `done`, `canceled`])
      expect(gridPage, status).toContain(`task.status === \`${status}\``)
    expect(gridPage).toContain(`assets.cancel(task.id)`)
    expect(gridPage).toContain(`assets.retry(task.id)`)
    expect(gridPage).toContain(`assets.dismiss(task.id)`)
    expect(gridPage.indexOf(`v-for="task in assets.queue"`)).toBeLessThan(gridPage.indexOf(`v-for="asset in shown"`))
    expect(rule(grid, `.asset-tile--uploading`)).toContain(`var(--mobi-tint-peri)`)
    expect(rule(grid, `.asset-tile--error`)).toContain(`var(--mobi-tint-blush)`)
    expect(styleOf(grid)).toContain(`tabular-nums`)
  })

  it(`进度条 6px，宽度走内联百分比`, () => {
    expect(rule(grid, `.asset-tile__bar`)).toContain(`height: 6px`)
    expect(gridPage).toMatch(/:style="\{ width: `\$\{Math\.round\(task\.progress \* 100\)\}%` \}"/u)
  })

  it(`加载更多、搜索无结果的提示都在`, () => {
    expect(gridPage).toContain(`加载更多`)
    expect(gridPage).toContain(`assets.loadMore()`)
    expect(gridPage).toContain(`已加载的图片里没有匹配，试试加载更多`)
    expect(grid).toContain(`filterAssets(assets.items, props.query)`)
  })
})

describe(`我的图片：用量、空状态与管理区`, () => {
  it(`用量条：文字 + 6px 轨道 + 填充，≥0.9 用 danger`, () => {
    expect(libraryPage).toContain(`已用 {{ formatMb(owner.owner.storageBytes) }} / {{ formatMb(owner.owner.quotaBytes) }}`)
    expect(library).toContain(`usageLevel(owner.owner.storageBytes, owner.owner.quotaBytes)`)
    expect(libraryPage).toMatch(/:style="\{ width: `\$\{usage\.ratio \* 100\}%` \}"/u)
    expect(rule(library, `.image-page-usage__track`)).toContain(`height: 6px`)
    expect(rule(library, `.image-page-usage__track`)).toContain(`var(--mobi-field)`)
    expect(rule(library, `.image-page-usage__fill`)).toContain(`var(--mobi-tint-peri-ink)`)
    expect(rule(library, `.image-page-usage__fill.is-warn`)).toContain(`var(--mobi-danger)`)
    expect(styleOf(library)).toContain(`tabular-nums`)
  })

  it(`空状态：插画位已接上 EmptyIllustration，上传按钮通知外壳，恢复码入口沿用 showRestore`, () => {
    expect(libraryPage).toContain(`class="my-images__art"`)
    expect(libraryPage).toContain(`还没有图片`)
    expect(libraryPage).toContain(`在稿子里粘贴或拖入图片，会自动存到这里。也可以直接上传。`)
    expect(libraryPage).toContain(`用恢复码找回`)
    expect(libraryPage).toContain(`showRestore = true`)
    expect(libraryPage).toContain(`emit('upload')`)
    expect(library).toMatch(/defineEmits<\{\s*upload: \[\]\s*\}>\(\)/u)
    expect(rule(library, `.image-page-empty__title`)).toContain(`font-family: var(--mobi-font-title)`)
    expect(rule(library, `.image-page-empty__title`)).toContain(`font-size: var(--mobi-fs-xl)`)
  })

  it(`图片空间管理：默认收起的 details，含恢复码、忘记、恢复、恢复选择、删除全部`, () => {
    expect(libraryPage).toMatch(/<details(?![^>]*\sopen)[^>]*>/u)
    const details = libraryPage.slice(libraryPage.indexOf(`<details`))
    expect(details).toContain(`图片空间管理`)
    for (const text of [`查看恢复码`, `忘记这台设备`, `在这台设备恢复`, `删除全部图片`, `合并到恢复的空间`, `只切换`, `先保存恢复码`, `仍然切换`, `placeholder="输入恢复码"`, `placeholder="输入删除"`])
      expect(details, text).toContain(text)
    for (const call of [`@click="recoveryDialogOpen = true"`, `@click="forget"`, `@click="restore()"`, `@click="removeAll"`, `@click="requestSwitch"`, `@click="confirmSwitch"`, `@click="saveRecoveryCodeFirst"`])
      expect(details, call).toContain(call)
    expect(details).toContain(`text-mobi-danger`)
    expect(rule(library, `.image-page-manage`)).toContain(`background: var(--mobi-surface-sunken)`)
    expect(rule(library, `.image-page-manage`)).toContain(`border-radius: var(--mobi-radius-card)`)
  })

  it(`管理区的箭头展开时旋转，用动效令牌，并尊重减少动态效果`, () => {
    expect(styleOf(library)).toMatch(/\[open\][^{]*\{[^}]*rotate\(180deg\)/u)
    expect(styleOf(library)).toContain(`var(--mobi-dur-fast)`)
    expect(styleOf(library)).toContain(`prefers-reduced-motion: reduce`)
  })

  it(`业务逻辑还在：恢复状态机、owner.restore、recoveryDialogOpen、刷新`, () => {
    for (const text of [`transitionRestoreChoice`, `owner.restore(`, `recoveryDialogOpen.value = true`, `assets.refresh()`, `watch(recoveryCodeSavedVersion`])
      expect(library, text).toContain(text)
  })
})

describe(`我的图片：外壳、拖放与上传按钮`, () => {
  it(`标题行右端是「上传图片」墨色按钮，保留 fileInput.click 和进度文案`, () => {
    expect(myImages).toContain(`#actions`)
    expect(myImages).toContain(`variant="ink"`)
    expect(myImages).toContain(`fileInput?.click()`)
    expect(myImages).toContain(`正在上传 \${progress.done}/\${progress.total}…`)
    expect(myImages).toContain(`:disabled="busy"`)
  })

  it(`标题旁数量：N 张，没加载完写「N 张已加载」`, () => {
    expect(myImages).toContain(`张已加载`)
    expect(myImages).toContain(`assets.done ?`)
  })

  it(`虚线提示条的文案和样式`, () => {
    expect(myImages).toContain(`把图片拖到这里，JPG / PNG / GIF。在正文里粘贴或插入的图片，也会自动存到这里。`)
    const body = rule(myImages, `.my-images__tip`)
    expect(body).toContain(`1.5px dashed var(--mobi-line-strong)`)
    expect(body).toContain(`border-radius: var(--mobi-radius-card)`)
    expect(body).toContain(`padding: 10px 16px`)
  })

  it(`拖入覆盖层盖住整个内容区，不拦截 drop，处理挂在根容器上`, () => {
    const overlay = rule(myImages, `.my-images__overlay`)
    expect(overlay).toContain(`pointer-events: none`)
    expect(overlay).toContain(`var(--mobi-primary)`)
    expect(overlay).toMatch(/inset:\s*0/u)
    expect(myImages).toContain(`松开，上传图片`)
    expect(myImages).toMatch(/<div[^>]*class="my-images"[^>]*@dragover/u)
    expect(myImages).toContain(`@drop.prevent="onDrop"`)
  })

  it(`校验、toast 和防重入没动`, () => {
    expect(myImages).toContain(`checkImageForSpace(file)`)
    expect(myImages).toContain(`已上传 \${ok} 张图片`)
    expect(myImages).toContain(`if (!valid.length || busy.value)`)
  })

  it(`手机上的旧样式规则还在（ul.grid 覆盖只管面板变体）`, () => {
    expect(myImages).toContain(`:deep(ul.grid)`)
    expect(myImages).toContain(`.my-images__drop`)
  })
})

describe(`图标走 MobiIcon，不直接写 lucide 标签`, () => {
  it(`三个组件的模板里没有直接的 lucide 标签`, () => {
    for (const [name, source] of [[`MyImagesPage`, myImages], [`ImageSpaceLibrary`, library], [`AssetGrid`, grid]] as const) {
      const template = source.slice(source.indexOf(`<template>`), !source.includes(`<style`) ? undefined : source.indexOf(`<style`))
      expect(template, name).not.toMatch(/<(?:Plus|Copy|Trash2|Image|Search|ChevronDown|Upload|Loader2|ImageIcon)[\s/>]/u)
    }
    expect(gridPage).toContain(`<MobiIcon`)
    expect(libraryPage).toContain(`<MobiIcon`)
  })
})

describe(`我的图片：按钮样式`, () => {
  it(`页面变体里所有 Button 都显式写了 variant，没有默认的朱砂主按钮`, () => {
    const buttons = libraryPage.match(/<Button\s[^>]*>/gu) ?? []
    expect(buttons.length).toBeGreaterThan(0)
    for (const tag of buttons)
      expect(tag).toMatch(/variant="outline"/u)
    const gridButtons = gridPage.match(/<Button\s[^>]*>/gu) ?? []
    for (const tag of gridButtons)
      expect(tag).toMatch(/variant="(?:outline|ghost)"/u)
  })

  it(`面板变体里那些默认样式的主按钮保持原样`, () => {
    const defaults = (libraryPanel.match(/<Button\s[^>]*>/gu) ?? []).filter(tag => !tag.includes(`variant=`))
    expect(defaults).toHaveLength(4)
  })
})
