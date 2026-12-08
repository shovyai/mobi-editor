export function editorErrorMessage(action: string, error: unknown) {
  const name = error instanceof Error ? error.name : ``
  if (name === `NotAllowedError` || name === `SecurityError`)
    return `${action}未完成：浏览器没有授权。请重新选择文件或文件夹，并允许访问。`
  if (name === `NotFoundError`)
    return `${action}未完成：文件可能已移动或删除。请重新选择现有文件。`
  if (name === `QuotaExceededError`)
    return `${action}未完成：存储空间不足。请先导出稿子，再清理空间后重试。`
  return `${action}未完成。请检查文件是否可访问、网络是否连接，再重试；仍失败可通过“反馈”联系我们。`
}

export function logEditorError(action: string, error: unknown) {
  console.error(action, error)
}
