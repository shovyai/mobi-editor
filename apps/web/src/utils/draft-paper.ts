/** 稿子行左边的「纸张缩略块」：颜色由稿子 id 稳定决定，首字取标题 */

export type PaperTint = 'sand' | 'peri' | 'mint' | 'butter' | 'blush'

const TINTS: readonly PaperTint[] = [`sand`, `peri`, `mint`, `butter`, `blush`]

/** 同一个 id 永远是同一种颜色（FNV-1a 哈希，五色大致均匀） */
export function paperTint(id: string): PaperTint {
  let hash = 0x811C9DC5
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return TINTS[(hash >>> 0) % TINTS.length]
}

/** 标题的第一个非空白字符；按 Unicode 字符取，不拆 emoji；空标题用「未」 */
export function paperChar(title: string): string {
  return Array.from(title).find(char => char.trim() !== ``) ?? `未`
}

/** 最近删除里，还剩 3 天及以内要提醒 */
export function trashUrgency(daysLeft: number): 'urgent' | 'normal' {
  return daysLeft <= 3 ? `urgent` : `normal`
}
