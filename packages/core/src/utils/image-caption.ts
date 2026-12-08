/** 显式 title（含空字符串）是用户设置的图注；未设置时沿用主题规则。 */
export function resolveImageCaption(legend: string, alt: string, title: string | null | undefined, href: string, raw = ``) {
  // marked 将显式空 title 转为 null，保留原始语法才能区分用户清空与未设置。
  if (/\s+(?:""|''|\(\))\s*\)$/u.test(raw))
    return ``
  if (title != null)
    return title
  for (const option of legend.split(`-`)) {
    if (option === `alt` && alt)
      return alt
    if (option === `filename`)
      return (href.split(/[?#]/u)[0].split(`/`).pop() || ``).replace(/\.[^.]*$/u, ``)
  }
  return ``
}
