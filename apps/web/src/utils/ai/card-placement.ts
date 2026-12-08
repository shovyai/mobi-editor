/** 预览里原句卡片的位置计算。纯函数，不碰 DOM，坐标都是视口坐标（和 position: fixed 一致） */

export interface CardPlacementInput {
  /** 被悬停那一处第一行的顶部 / 底部、左边 */
  anchorTop: number
  anchorBottom: number
  anchorLeft: number
  /** 预览区（.preview-stage）的左右边缘 */
  stageLeft: number
  stageRight: number
  cardWidth: number
  cardHeight: number
  viewportWidth: number
  viewportHeight: number
}

export type CardSide = `right` | `left` | `above` | `below`

export interface CardPlacement {
  left: number
  top: number
  side: CardSide
}

/** 卡片和视口边缘、预览区边缘之间留的空 */
export const CARD_EDGE_GAP = 8
/** 卡片和被悬停文字之间（上方 / 下方）留的空 */
export const CARD_TEXT_GAP = 6

/**
 * 优先放在预览区右边缘之外，放不下放左边缘之外，两边都放不下才压在文字上方（上方也放不下就放下方）。
 * 左右两种：卡片顶部对齐被悬停处第一行的顶部，底边超出视口时上提，顶部不小于 CARD_EDGE_GAP。
 * `above` 的 top 是句子顶部：样式里用 translateY(-100% - 间隙) 把卡片抬到它上方，其它三种不需要 transform。
 */
export function placeRevisionCard(input: CardPlacementInput): CardPlacement {
  const { anchorTop, anchorBottom, anchorLeft, stageLeft, stageRight, cardWidth, cardHeight, viewportWidth, viewportHeight } = input
  const sideTop = Math.max(Math.min(anchorTop, viewportHeight - CARD_EDGE_GAP - cardHeight), CARD_EDGE_GAP)

  if (viewportWidth - stageRight >= cardWidth + CARD_EDGE_GAP * 2)
    return { left: stageRight + CARD_EDGE_GAP, top: sideTop, side: `right` }

  if (stageLeft >= cardWidth + CARD_EDGE_GAP * 2)
    return { left: stageLeft - CARD_EDGE_GAP - cardWidth, top: sideTop, side: `left` }

  // 两边都放不下（窄屏、预览占满）：句子上方，离顶部太近放下方。左边夹进视口，视口比卡片还窄时下限优先
  const left = Math.max(Math.min(anchorLeft, viewportWidth - cardWidth - CARD_EDGE_GAP), CARD_EDGE_GAP)
  if (anchorTop - CARD_TEXT_GAP - cardHeight >= CARD_EDGE_GAP)
    return { left, top: anchorTop, side: `above` }
  return { left, top: anchorBottom + CARD_TEXT_GAP, side: `below` }
}
