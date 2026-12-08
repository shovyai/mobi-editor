export interface RevisionCardData {
  original: string
  onRevert: () => void
}

/** 原句卡片：编辑器悬停 tooltip 用。原句一律按纯文字放，不解析 HTML */
export function buildRevisionCard(data: RevisionCardData): HTMLElement {
  const root = document.createElement(`div`)
  root.className = `ai-revision-card`
  root.dataset.aiRevisionCard = ``
  const label = document.createElement(`p`)
  label.className = `ai-revision-card__label`
  label.textContent = `原文`
  const text = document.createElement(`p`)
  text.className = `ai-revision-card__text`
  text.textContent = data.original
  const button = document.createElement(`button`)
  button.type = `button`
  button.className = `ai-revision-card__revert`
  button.textContent = `还原这一句`
  // 不抢编辑器焦点
  button.addEventListener(`mousedown`, event => event.preventDefault())
  button.addEventListener(`click`, (event) => {
    event.preventDefault()
    data.onRevert()
  })
  root.append(label, text, button)
  return root
}
