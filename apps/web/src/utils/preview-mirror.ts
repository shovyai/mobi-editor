/**
 * 双屏预览里手机屏是「电脑屏里真实预览的只读副本」：把 #output 的内容复制一份，
 * 再把主题 CSS 里 #output 开头的选择器换成副本自己的作用域。和主题样例卡（theme-sample.ts）同一个思路。
 */

/** #output 后面不是 - 或字母数字时才换，#output-wrapper 之类不动 */
export function scopeThemeCss(css: string, scopeId: string) {
  return css.replace(/#output(?![\w-])/g, `#${scopeId}`)
}

/**
 * 复制 #output 成副本的 HTML：根节点换成 scopeId，里面所有 id 去掉（页面上不能有重复 id），
 * 脚本和事件属性去掉。原节点不动。
 */
export function mirrorOutputHtml(output: Element, scopeId: string) {
  const clone = output.cloneNode(true) as Element
  clone.setAttribute(`id`, scopeId)
  clone.querySelectorAll(`[id]`).forEach(element => element.removeAttribute(`id`))
  clone.querySelectorAll(`script`).forEach(element => element.remove())
  for (const element of [clone, ...clone.querySelectorAll(`*`)]) {
    for (const name of element.getAttributeNames()) {
      if (name.startsWith(`on`))
        element.removeAttribute(name)
    }
  }
  return clone.outerHTML
}
