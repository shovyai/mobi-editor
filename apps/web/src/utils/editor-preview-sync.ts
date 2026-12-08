import type { AppStep } from './route'

export function shouldSyncPreviewFromEditorUpdate(update: {
  selectionSet: boolean
  docChanged: boolean
}, step: AppStep = `layout`) {
  // 写页已有双向滚动比例同步，光标定位预览会经反向同步拉动正文。
  return step !== `write` && update.selectionSet && !update.docChanged
}
