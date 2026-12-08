/**
 * 段落对齐：把「原文」和「改后」按段配对，供对照栏一行一对地展示。
 * 纯函数，不依赖编辑器。三层对齐：精确匹配 → 相似度有序配对（含拆分/合并）→ 兜底。
 */

export interface AlignRow {
  /** 行的稳定标识：按输出顺序编号（r0、r1…） */
  key: string
  kind: `same` | `changed` | `added` | `removed`
  /** 原文这一组段落的文字；added 时为空 */
  original: string
  /** 改后这一组段落的文字；removed 时为空 */
  revised: string
  /** 改后文字在传入的 revised 字符串里的范围；removed 时是插入点（from === to） */
  revisedFrom: number
  revisedTo: number
  /** 原文文字在传入的 original 字符串里的范围；added 时 from === to */
  originalFrom: number
  originalTo: number
  /** 对应关系的把握：exact（一字不差）、high（相似度达标）、low（只是顺序上对应） */
  confidence: `exact` | `high` | `low`
}

interface Para {
  from: number
  to: number
  /** 去掉 Markdown 标记和空白后的文字 */
  norm: string
  /** norm 的字符数（按码点） */
  size: number
  /** 字符二元组集合：只有做相似度配对时才用，按需生成（大文章根本不会走到） */
  grams: Set<string> | null
}

interface Group {
  oa: number
  ob: number
  ra: number
  rb: number
  confidence: AlignRow[`confidence`]
}

/** 相似度低于它的两段不算「同一段的改写」 */
const SIMILAR_MIN = 0.35
/**
 * 任一侧段数超过它就不做相似度动态规划（每次文档变化都要重算，段数大了会卡）：
 * 只做精确匹配，其余按位置一一对应，对应关系一律标 low
 */
const BIG_PARAS = 600
const HEADING_RE = /^\s{0,3}(?:>\s*)*#{1,6}[ \t]/
const QUOTE_PREFIX_RE = /^(?:>\s*)+/
// 行首的块级标记：引用、列表、有序列表（标题的 # 同样在这里去掉）
const LINE_MARK_RE = /^\s*(?:>\s*|(?:#{1,6}|[-*+]|\d+[.)])\s+)+/
const INLINE_MARK_RE = /[*_`~]/g

function normalize(raw: string): string {
  const plain = raw
    .split(`\n`)
    .map(line => line.replace(LINE_MARK_RE, ``))
    .join(``)
    .replace(INLINE_MARK_RE, ``)
    .replace(/\s+/g, ``)
  // 整段都是标记（如分隔线）时退回原文，免得所有这类段都被当成「相同」
  return plain || raw.replace(/\s+/g, ``)
}

function makePara(text: string, from: number, to: number): Para {
  const norm = normalize(text.slice(from, to))
  return { from, to, norm, size: Array.from(norm).length, grams: null }
}

function gramsOf(para: Para): Set<string> {
  if (!para.grams) {
    const chars = Array.from(para.norm)
    const grams = new Set<string>()
    for (let i = 0; i + 1 < chars.length; i++)
      grams.add(chars[i] + chars[i + 1])
    para.grams = grams
  }
  return para.grams
}

function splitParagraphs(text: string): Para[] {
  const paras: Para[] = []
  let start = -1
  let end = -1
  let offset = 0

  function flush() {
    if (start >= 0)
      paras.push(makePara(text, start, end))
    start = -1
  }

  for (const line of text.split(`\n`)) {
    const lineStart = offset
    offset += line.length + 1
    const trimmed = line.trim()
    // 只有引用标记的行（`>`、`> >`）等于空行：模型常把整段包进引用块，段与段之间只剩一个 `>`，
    // 不当成分隔的话整个引用块会并成一段，下面的对照就整体错位
    if (!trimmed || !trimmed.replace(QUOTE_PREFIX_RE, ``)) {
      flush()
      continue
    }
    const from = lineStart + (line.length - line.trimStart().length)
    const to = from + trimmed.length
    if (HEADING_RE.test(line)) {
      flush()
      paras.push(makePara(text, from, to))
      continue
    }
    if (start < 0)
      start = from
    end = to
  }
  flush()
  return paras
}

function diceSets(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size)
    return 0
  const small = a.size <= b.size ? a : b
  const large = small === a ? b : a
  let hit = 0
  for (const gram of small) {
    if (large.has(gram))
      hit++
  }
  return (2 * hit) / (a.size + b.size)
}

interface GapBounds {
  o0: number
  o1: number
  r0: number
  r1: number
}

/**
 * 一个空档里所有原文段 × 改后段的相似度（低于门槛记 0）。
 * 用「二元组 → 含它的改后段」倒排表统计共有二元组个数，不必对每一对做集合求交
 */
function fillSimilarities(o: Para[], r: Para[], bounds: GapBounds, sims: Float64Array): void {
  const n = bounds.o1 - bounds.o0
  const m = bounds.r1 - bounds.r0
  const index = new Map<string, number[]>()
  for (let j = 0; j < m; j++) {
    const para = r[bounds.r0 + j]
    if (para.size < 2)
      continue
    for (const gram of gramsOf(para)) {
      const list = index.get(gram)
      if (list)
        list.push(j)
      else
        index.set(gram, [j])
    }
  }
  const shared = new Int32Array(m)
  for (let i = 0; i < n; i++) {
    const a = o[bounds.o0 + i]
    // 太短的段没有二元组：只认全等
    if (a.size < 2) {
      for (let j = 0; j < m; j++)
        sims[i * m + j] = r[bounds.r0 + j].norm === a.norm ? 1 : 0
      continue
    }
    shared.fill(0)
    const gramsA = gramsOf(a)
    for (const gram of gramsA) {
      const list = index.get(gram)
      if (list) {
        for (const j of list)
          shared[j]++
      }
    }
    for (let j = 0; j < m; j++) {
      if (!shared[j])
        continue
      const score = (2 * shared[j]) / (gramsA.size + gramsOf(r[bounds.r0 + j]).size)
      sims[i * m + j] = score >= SIMILAR_MIN ? score : 0
    }
  }
}

function rangeGrams(paras: Para[], from: number, to: number): Set<string> {
  if (to - from === 1)
    return gramsOf(paras[from])
  const merged = new Set<string>()
  for (let i = from; i < to; i++) {
    for (const gram of gramsOf(paras[i]))
      merged.add(gram)
  }
  return merged
}

/** 第一层：规整后文字完全相同的段，按顺序做最长公共子序列配对。 */
function exactAnchors(o: Para[], r: Para[]): Array<[number, number]> {
  const n = o.length
  const m = r.length
  const width = m + 1
  const table = new Int32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = o[i].norm === r[j].norm
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (o[i].norm === r[j].norm) {
      pairs.push([i, j])
      i++
      j++
    }
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      i++
    }
    else {
      j++
    }
  }
  return pairs
}

/** 大文章的精确匹配：线性扫描，每个改后段取下一个还没用掉、位置在上一个配对之后的同文原文段（不求最长，求快） */
function greedyAnchors(o: Para[], r: Para[]): Array<[number, number]> {
  const slots = new Map<string, { list: number[], next: number }>()
  o.forEach((para, index) => {
    const slot = slots.get(para.norm)
    if (slot)
      slot.list.push(index)
    else
      slots.set(para.norm, { list: [index], next: 0 })
  })
  const pairs: Array<[number, number]> = []
  let last = -1
  r.forEach((para, index) => {
    const slot = slots.get(para.norm)
    if (!slot)
      return
    while (slot.next < slot.list.length && slot.list[slot.next] <= last)
      slot.next++
    if (slot.next >= slot.list.length)
      return
    last = slot.list[slot.next]
    slot.next++
    pairs.push([last, index])
  })
  return pairs
}

/**
 * 配对后向相邻的未配对段延伸（一对多或多对一）；
 * 拼起来的相似度提高才采纳，否则新段只会稀释已有的对应。
 */
function extendGroup(group: Group, score: number, o: Para[], r: Para[], bounds: GapBounds, pairedO: Uint8Array, pairedR: Uint8Array): void {
  let best = score
  for (;;) {
    const candidates: Array<[number, number, number, number]> = []
    if (group.rb - group.ra === 1) {
      if (group.oa - 1 >= bounds.o0 && !pairedO[group.oa - 1])
        candidates.push([group.oa - 1, group.ob, group.ra, group.rb])
      if (group.ob < bounds.o1 && !pairedO[group.ob])
        candidates.push([group.oa, group.ob + 1, group.ra, group.rb])
    }
    if (group.ob - group.oa === 1) {
      if (group.ra - 1 >= bounds.r0 && !pairedR[group.ra - 1])
        candidates.push([group.oa, group.ob, group.ra - 1, group.rb])
      if (group.rb < bounds.r1 && !pairedR[group.rb])
        candidates.push([group.oa, group.ob, group.ra, group.rb + 1])
    }
    let pick: [number, number, number, number] | null = null
    for (const candidate of candidates) {
      const value = diceSets(rangeGrams(o, candidate[0], candidate[1]), rangeGrams(r, candidate[2], candidate[3]))
      if (value > best + 1e-9) {
        best = value
        pick = candidate
      }
    }
    if (!pick) {
      return
    }[group.oa, group.ob, group.ra, group.rb] = pick
    for (let i = group.oa; i < group.ob; i++)
      pairedO[i] = 1
    for (let j = group.ra; j < group.rb; j++)
      pairedR[j] = 1
  }
}

/** 第二层：精确锚点之间的有序动态规划，使配对相似度之和最大。 */
function matchGap(o: Para[], r: Para[], bounds: GapBounds, pairedO: Uint8Array, pairedR: Uint8Array, groups: Group[]): void {
  const n = bounds.o1 - bounds.o0
  const m = bounds.r1 - bounds.r0
  if (!n || !m)
    return
  const sims = new Float64Array(n * m)
  fillSimilarities(o, r, bounds, sims)
  const width = m + 1
  const best = new Float64Array((n + 1) * width)
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let value = Math.max(best[(i - 1) * width + j], best[i * width + j - 1])
      const score = sims[(i - 1) * m + j - 1]
      if (score > 0 && best[(i - 1) * width + j - 1] + score > value)
        value = best[(i - 1) * width + j - 1] + score
      best[i * width + j] = value
    }
  }

  const found: Array<{ group: Group, score: number }> = []
  let i = n
  let j = m
  while (i > 0 && j > 0) {
    const score = sims[(i - 1) * m + j - 1]
    if (score > 0 && best[i * width + j] === best[(i - 1) * width + j - 1] + score) {
      const group: Group = { oa: bounds.o0 + i - 1, ob: bounds.o0 + i, ra: bounds.r0 + j - 1, rb: bounds.r0 + j, confidence: `high` }
      pairedO[group.oa] = 1
      pairedR[group.ra] = 1
      found.push({ group, score })
      i--
      j--
    }
    else if (best[i * width + j] === best[(i - 1) * width + j]) {
      i--
    }
    else {
      j--
    }
  }
  // 相似度高的先延伸，免得相邻两对争抢同一个未配对段时被弱的占走
  found.sort((a, b) => b.score - a.score)
  for (const { group, score } of found) {
    extendGroup(group, score, o, r, bounds, pairedO, pairedR)
    groups.push(group)
  }
}

function sliceRange(text: string, paras: Para[], from: number, to: number): { text: string, from: number, to: number } {
  const start = paras[from].from
  const end = paras[to - 1].to
  return { text: text.slice(start, end), from: start, to: end }
}

export function alignParagraphs(original: string, revised: string): AlignRow[] {
  const o = splitParagraphs(original)
  const r = splitParagraphs(revised)
  const pairedO = new Uint8Array(o.length)
  const pairedR = new Uint8Array(r.length)
  const groups: Group[] = []

  const big = o.length > BIG_PARAS || r.length > BIG_PARAS
  const anchors = big ? greedyAnchors(o, r) : exactAnchors(o, r)
  for (const [oi, ri] of anchors) {
    pairedO[oi] = 1
    pairedR[ri] = 1
    groups.push({ oa: oi, ob: oi + 1, ra: ri, rb: ri + 1, confidence: `exact` })
  }
  if (!big) {
    let o0 = 0
    let r0 = 0
    for (const [oi, ri] of [...anchors, [o.length, r.length]]) {
      matchGap(o, r, { o0, o1: oi, r0, r1: ri }, pairedO, pairedR, groups)
      o0 = oi + 1
      r0 = ri + 1
    }
  }
  // 各组在两侧都单调不重叠，按改后起点排序即得文档顺序
  groups.sort((a, b) => a.ra - b.ra)

  const rows: AlignRow[] = []
  // 前一个已对齐的原文段终点 / 前一个改后段终点：给 added、removed 行定位
  let originalEnd = 0
  let revisedEnd = 0

  function pushRow(kind: AlignRow[`kind`], confidence: AlignRow[`confidence`], oa: number, ob: number, ra: number, rb: number) {
    const hasOriginal = ob > oa
    const hasRevised = rb > ra
    const orig = hasOriginal ? sliceRange(original, o, oa, ob) : { text: ``, from: originalEnd, to: originalEnd }
    const rev = hasRevised ? sliceRange(revised, r, ra, rb) : { text: ``, from: revisedEnd, to: revisedEnd }
    rows.push({
      key: `r${rows.length}`,
      kind,
      original: orig.text,
      revised: rev.text,
      revisedFrom: rev.from,
      revisedTo: rev.to,
      originalFrom: orig.from,
      originalTo: orig.to,
      confidence,
    })
    if (hasRevised)
      revisedEnd = rev.to
    if (hasOriginal && hasRevised)
      originalEnd = orig.to
  }

  // 第三层：两个已配对组之间仍未配对的段
  function fill(oa: number, ob: number, ra: number, rb: number) {
    const n = ob - oa
    const m = rb - ra
    if (n && m) {
      if (n === m || big) {
        // 大文章：段数不同也按位置配对，多出来的一侧落成 added / removed，免得合成一行巨大的多对多
        const paired = Math.min(n, m)
        for (let k = 0; k < paired; k++)
          pushRow(`changed`, `low`, oa + k, oa + k + 1, ra + k, ra + k + 1)
        for (let k = paired; k < n; k++)
          pushRow(`removed`, `high`, oa + k, oa + k + 1, rb, rb)
        for (let k = paired; k < m; k++)
          pushRow(`added`, `high`, ob, ob, ra + k, ra + k + 1)
      }
      else {
        pushRow(`changed`, `low`, oa, ob, ra, rb)
      }
    }
    else if (n) {
      for (let k = oa; k < ob; k++)
        pushRow(`removed`, `high`, k, k + 1, ra, ra)
    }
    else {
      for (let k = ra; k < rb; k++)
        pushRow(`added`, `high`, oa, oa, k, k + 1)
    }
  }

  let oi = 0
  let ri = 0
  for (const group of groups) {
    fill(oi, group.oa, ri, group.ra)
    // 精确匹配是按去掉标记和空白后的文字配对的：原始文字不全等（标题降成正文、去掉加粗、列表压成一段）就不能说「没改」
    const unchanged = group.confidence === `exact` && original.slice(o[group.oa].from, o[group.ob - 1].to) === revised.slice(r[group.ra].from, r[group.rb - 1].to)
    pushRow(unchanged ? `same` : `changed`, group.confidence, group.oa, group.ob, group.ra, group.rb)
    oi = group.ob
    ri = group.rb
  }
  fill(oi, o.length, ri, r.length)
  return rows
}
