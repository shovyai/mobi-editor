import { withOutputLock } from './output-lock'

export interface ClipboardCaptureDeps {
  processClipboardContent: (primaryColor: string) => Promise<void>
  primaryColor: string
  readPayload: (output: HTMLElement) => string
  restoreHtml: string
}

export async function captureClipboardHtml(deps: ClipboardCaptureDeps) {
  return withOutputLock(async () => {
    try {
      await deps.processClipboardContent(deps.primaryColor)
      const output = document.getElementById(`output`)
      if (!output)
        throw new Error(`未找到预览区域`)
      return deps.readPayload(output)
    }
    finally {
      const output = document.getElementById(`output`)
      if (output)
        output.innerHTML = deps.restoreHtml
    }
  })
}
