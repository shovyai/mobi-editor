const CN_NUMBERS = `一二三四五六七八九十百零〇两`

/**
 * 标题自己写了序号的几种写法。
 * 宁可漏判也不误判：误判会让主题的编号被吞掉，漏判只是维持现状（多一个徽标）。
 * 所以「3 种方法」「1.5 倍速」「第一次尝试」「A股」这类看着像、其实不是序号的都不算。
 */
const ORDINAL_PATTERNS: RegExp[] = [
  // 一、 二. 十一： （一） (二) 三.
  new RegExp(`^[（(]?[${CN_NUMBERS}]+[）)]?[、.．:：）)]`),
  // 1. 1、 1: 1)  ——「1.5」这种小数不算
  /^\d{1,2}(?:[.．](?!\d)|[、:：）)])/,
  // （3） (3)
  /^[（(]\d{1,2}[）)]/,
  // 01 背景（两位补零的编号）
  /^0\d\s+\S/,
  // 第一点 第二章 第3步 第三部分
  new RegExp(`^第[${CN_NUMBERS}\\d]+[点章节部分步条篇讲项]`),
  // ① ⑴ ❶ ㈠
  /^[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽❶❷❸❹❺❻❼❽❾❿㈠㈡㈢㈣㈤㈥㈦㈧㈨㈩]/,
  // A. 方案一 / B、方案二（「e.g.」「A股」不算：点号后必须有空格）
  /^[A-Z][.．)）]\s+\S/i,
  /^[A-Z]、/i,
  // Step 1 / Part 2 / Chapter 3
  /^(?:step|part|chapter|section|point|tip)\s*\d+/i,
  // I. II. IV、
  /^[IVX]{1,4}[.．、)]\s*\S/,
]

/** 标题是否已经自带序号（传入显示出来的文字或渲染后的行内 HTML 都行） */
export function hasOwnOrdinal(heading: string): boolean {
  const text = heading
    .replace(/<[^>]*>/g, ``)
    .replace(/&nbsp;|\xA0/g, ` `)
    .trim()
  if (!text)
    return false
  return ORDINAL_PATTERNS.some(pattern => pattern.test(text))
}
