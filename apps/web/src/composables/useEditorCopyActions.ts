import type { ClipboardReservation } from '@/utils/clipboard-reservation'
import type { CopyMode } from '@/utils/copy-formats'
import { fontFamilyOptions } from '@mobi/shared/configs'
import { useClipboard } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { nextTick } from 'vue'
import { armCopyNudge } from '@/composables/useCopyNudge'
import { noteFirstPublishWithSpaceImages } from '@/composables/useNoteFirstPublish'
import { isAssetLibraryEnabled } from '@/services/api/feature'
import { announcePreviewRestored } from '@/services/images/preview-marks'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useUIStore } from '@/stores/ui'
import { addPrefix, generatePureHTML, processClipboardContent } from '@/utils'
import { parseBlockEntries } from '@/utils/blocks/registry'
import { formatLostWechatImageHint, isLocalClipboardImageSrc, isMobiAssetLibraryUrl, isUnsafeClipboardImage } from '@/utils/clipboard-image-status'
import { reserveClipboardWrite } from '@/utils/clipboard-reservation'
import { describeCopyError } from '@/utils/copy-error'
import { decideImageCopyNotice } from '@/utils/copy-image-notice'
import { hasMpUploadConfig } from '@/utils/file'
import { safeRandomId } from '@/utils/safe-random-id'
import { store } from '@/utils/storage'
import { bucketCount, trackError, trackEvent } from '@/utils/telemetry'
import { toast } from '@/utils/toast'
import { createWeChatClipboardBlobs } from '@/utils/wechat-compat'

export type { CopyMode } from '@/utils/copy-formats'

interface UseEditorCopyActionsOptions {
  onStart?: () => void
  onEnd?: () => void
  /** 只在内容真正写进剪贴板之后调用；onEnd 成功失败都会走，不能拿来当「复制成功」 */
  onSuccess?: () => void
  /** 发布页用印章代替「已复制」的成功提示；失败和警告提示照常弹出 */
  quietSuccess?: boolean
  /** 失败时的原因（和 toast 同一句话）；发布页用它把原因就地显示在按钮下方 */
  onError?: (message: string) => void
}

// Copy entry points share the same preview DOM and clipboard.
let copying = false

export function useEditorCopyActions(options: UseEditorCopyActionsOptions = {}) {
  const editorStore = useEditorStore()
  const themeStore = useThemeStore()
  const renderStore = useRenderStore()
  const postStore = usePostStore()
  const exportStore = useExportStore()
  const uiStore = useUIStore()

  const { editor } = storeToRefs(editorStore)
  const { output } = storeToRefs(renderStore)
  const { primaryColor, theme, fontFamily, fontSize } = storeToRefs(themeStore)

  /**
   * 复制那一刻稿子长什么样：主题、有没有板块、几张图没转存、多长。不带正文。
   * 板块数用复制开始时的正文源数据。转换后的复制 DOM 不再保留板块预设标记。
   */
  async function describeCopyContext(root: HTMLElement, unsafeImages: number, sourceBlockCount: number) {
    const chars = editor.value?.state.doc.length ?? 0
    return {
      theme: theme.value,
      blocks: sourceBlockCount,
      images: root.querySelectorAll(`img`).length,
      unsafeImages,
      chars: bucketCount(chars),
      mpConfigured: await hasMpUploadConfig(),
    }
  }

  const copyMode = store.reactive<CopyMode>(addPrefix(`copyMode`), `txt`)

  const { copy: copyContent } = useClipboard({
    legacy: true,
  })

  const delay = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))
  const finish = () => options.onEnd?.()
  // 失败统一走这里：弹 toast（带「告诉我们」入口），同时把原因交给调用方
  function fail(message: string, toastOptions?: Parameters<typeof toast.error>[1]) {
    toast.error(message, toastOptions)
    options.onError?.(message)
  }
  const start = () => options.onStart?.()
  const normalizeErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))
  // 出错的那一刻是用户最愿意说话的时候：错误提示里直接给一个反馈入口，错误信息预填进去
  const reportAction = (kind: string, error: unknown) => ({
    label: `告诉我们`,
    onClick: () => uiStore.openFeedback({ source: `error`, types: [`copy_fail`], seed: `复制时出错（${kind}）：${normalizeErrorMessage(error)}` }),
  })
  // 复制中止时只报一个数字，用户根本不知道是哪张图卡住了。
  // 长图版式尤其容易踩：一张几 MB 的长海报会被公众号图床接口拒收，
  // 于是「滚动图复制不成功」，而提示语只说「仍是外链或本地地址」。
  const describeClipboardImage = (image: HTMLImageElement, index: number) => {
    const src = image.getAttribute(`src`)?.trim() || ``
    const isLocal = isLocalClipboardImageSrc(src)
    const scheme = !src ? `空地址` : src.startsWith(`data:`) ? `内嵌图片` : src.startsWith(`blob:`) ? `本地图片` : src.split(`/`)[2] || src.slice(0, 40)
    const width = image.naturalWidth
    const height = image.naturalHeight
    const shape = width && height ? `${width}×${height}` : `尺寸未知`
    const isLong = width > 0 && height / width >= 3

    return {
      src,
      isLocal,
      error: image.getAttribute(`data-mp-upload-error`) || ``,
      label: `第 ${index + 1} 张（${scheme}，${shape}${isLong ? `，长图` : ``}）`,
      isLong,
    }
  }

  const getUnsafeClipboardImages = (root: HTMLElement) => {
    return Array.from(root.querySelectorAll<HTMLImageElement>(`img`))
      .map(describeClipboardImage)
      .filter(item => isUnsafeClipboardImage(item.src, item.error))
  }

  function editorRefresh() {
    themeStore.updateCodeTheme()
    renderStore.render(renderStore.resolvePreviewContent(editorStore.getContent()))
    // 渲染结果没变时预览不会重绘，被复制流程改过的 DOM 靠 innerHTML 还原；还原后图片角标要补打
    announcePreviewRestored()
  }

  async function writeClipboardItems(items: ClipboardItem[]) {
    if (!navigator.clipboard?.write) {
      throw new Error(`Clipboard API not available.`)
    }

    await delay(0)
    await navigator.clipboard.write(items)
  }

  function fallbackCopyUsingExecCommand(htmlContent: string) {
    const selection = window.getSelection()

    if (!selection) {
      return false
    }

    const tempContainer = document.createElement(`div`)
    tempContainer.innerHTML = htmlContent
    tempContainer.style.position = `fixed`
    tempContainer.style.left = `-9999px`
    tempContainer.style.top = `0`
    tempContainer.style.opacity = `0`
    tempContainer.style.pointerEvents = `none`
    tempContainer.style.setProperty(`background-color`, `#ffffff`, `important`)
    tempContainer.style.setProperty(`color`, `#000000`, `important`)

    document.body.appendChild(tempContainer)

    const htmlElement = document.documentElement
    const wasDark = htmlElement.classList.contains(`dark`)
    let successful = false

    try {
      if (wasDark) {
        htmlElement.classList.remove(`dark`)
      }

      const range = document.createRange()
      range.selectNodeContents(tempContainer)
      selection.removeAllRanges()
      selection.addRange(range)

      successful = document.execCommand(`copy`)
    }
    catch {
      successful = false
    }
    finally {
      selection.removeAllRanges()
      tempContainer.remove()

      if (wasDark) {
        htmlElement.classList.add(`dark`)
      }
    }

    return successful
  }

  async function copy(mode: CopyMode = `txt`) {
    if (copying)
      return

    const attempt = safeRandomId().slice(0, 8)
    copying = true
    let reservation: ClipboardReservation | null = null
    let refreshPreview = false
    let reason = `copy_process`
    const copyStage = (stage: string, extra: Record<string, string | number | boolean> = {}) => trackEvent(`copy_stage`, { attempt, stage, mode, ...extra })

    try {
      copyMode.value = mode
      copyStage(`start`, {
        theme: theme.value,
        font: fontFamilyOptions.find(option => option.value === fontFamily?.value)?.label ?? `自定义`,
        fontSize: fontSize?.value ?? `unknown`,
      })

      if (mode === `md`) {
        reason = `clipboard_write`
        await copyContent(editor.value?.state.doc.toString() || ``)
        copyStage(`success`)
        toast.success(`已复制 Markdown 源码到剪贴板。`)
        trackEvent(`copy`, { mode: `md` })
        return
      }

      refreshPreview = true
      const sourceBlockCount = parseBlockEntries(editorStore.getContent()).length
      start()
      // 点击时先占住剪贴板，整理好富文本后再填入。
      reservation = mode === `txt` ? reserveClipboardWrite() : null
      await delay(350)
      await nextTick()

      copyStage(`processing`)
      await processClipboardContent(primaryColor.value)
      const fontInline = Boolean(document.querySelector<HTMLElement>(`#output section.container`)?.style.fontFamily)
      copyStage(`processed`, { fontInline })

      const clipboardDiv = document.getElementById(`output`)
      if (!clipboardDiv) {
        copyStage(`failed`, { reason: `copy_no_output` })
        trackError(`copy_no_output`)
        reservation?.cancel(new Error(`copy_no_output`))
        fail(`预览还没准备好。请切到预览，等正文显示后再复制；仍失败可通过“反馈”联系我们。`)
        return
      }

      let unsafeImageCount = 0
      let imageNotice: ReturnType<typeof decideImageCopyNotice> = null

      if (mode === `txt`) {
        const unsafeImages = getUnsafeClipboardImages(clipboardDiv)
        unsafeImageCount = unsafeImages.length
        // 未转存图（本地 data/blob 和外链非 mmbiz）仍复制，只警告张数，不用 toast.error 拦住。
        const localImages = unsafeImages.filter(item => item.isLocal)
        const remoteImages = unsafeImages.filter(item => !item.isLocal)

        imageNotice = decideImageCopyNotice(clipboardDiv.innerHTML, postStore.currentPostId)
        if (imageNotice?.level === `info`) {
          toast.info(imageNotice.message, { duration: imageNotice.duration })
        }
        else if (imageNotice?.level === `warning`) {
          toast.warning(imageNotice.message, { duration: imageNotice.duration })
        }
        else if (!isAssetLibraryEnabled() && unsafeImages.length > 0) {
          const hasConfig = await hasMpUploadConfig()
          const blocker = unsafeImages.find(item => item.error) || unsafeImages[0]
          const longHint = unsafeImages.some(item => item.isLong)
            ? `长图容易超过公众号图床的体积上限，可以先压缩或裁短。`
            : ``
          const lostHint = `${formatLostWechatImageHint(unsafeImages.length)}。`
          const mobiImages = remoteImages.filter(item => isMobiAssetLibraryUrl(item.src))

          if (localImages.length === 0 && mobiImages.length > 0 && mobiImages.length === remoteImages.length) {
            toast.warning(
              `图片在墨笔素材库，粘贴后公众号通常会自动转存；要最稳可转存到公众号素材库。已照常复制。`,
              { duration: 10000 },
            )
          }
          else if (localImages.length > 0 && remoteImages.length === 0) {
            toast.warning(
              `${lostHint}${localImages.length} 张还是本地地址（${blocker.label}）。已照常复制。真机后台本机图有时还能看见，发出去或换环境不一定稳。`,
              {
                duration: 10000,
                action: { label: `去配置图床`, onClick: () => uiStore.openUploadImgDialog(`mp`) },
              },
            )
          }
          else if (hasConfig) {
            toast.warning(
              `${lostHint}${unsafeImages.length} 张没能转成公众号地址，卡在${blocker.label}。${blocker.error ? `原因：${blocker.error}。` : ``}已按外链复制。微信不会保证自动转存：能热链的可能还在，防盗链的会丢。${longHint}`,
              { duration: 10000 },
            )
          }
          else {
            toast.warning(
              `还没选图床。${lostHint}这 ${unsafeImages.length} 张会以外链贴出去。不配图床也可以直接贴，要稳再去设置图床。${longHint}`,
              {
                duration: 12000,
                action: { label: `去配置图床`, onClick: () => uiStore.toggleShowUploadImgDialog(true) },
              },
            )
          }
        }
      }

      clipboardDiv.focus()
      window.getSelection()?.removeAllRanges()

      const temp = clipboardDiv.innerHTML
      const copyContext = await describeCopyContext(clipboardDiv, unsafeImageCount, sourceBlockCount)

      reason = `clipboard_write`
      copyStage(`clipboard_write`)
      if (mode === `txt`) {
        try {
          if (typeof ClipboardItem === `undefined`)
            throw new TypeError(`ClipboardItem is not supported in this browser.`)

          const payload = createWeChatClipboardBlobs(clipboardDiv)
          if (reservation) {
            reservation.fulfill(payload)
            await reservation.done
          }
          else {
            await writeClipboardItems([new ClipboardItem(payload)])
          }
        }
        catch (error) {
          reservation?.cancel(error)
          copyStage(`fallback`, { reason: `clipboard_api` })
          if (!fallbackCopyUsingExecCommand(temp))
            throw error
        }
      }
      else if (mode === `html`) {
        await copyContent(temp)
      }
      else if (mode === `html-without-style`) {
        await copyContent(await generatePureHTML(editor.value!.state.doc.toString()))
      }
      else if (mode === `html-and-style`) {
        await copyContent(exportStore.editorContent2HTML())
      }
      copyStage(`success`)

      if (!options.quietSuccess && (mode !== `txt` || !isAssetLibraryEnabled() || !imageNotice)) {
        toast.success(
          mode === `html`
            ? `已复制 HTML 源码，请进行下一步操作。`
            : `已复制渲染后的内容到剪贴板，可直接到公众号后台粘贴。`,
        )
      }
      trackEvent(`copy`, { mode, ...copyContext })
      if (mode === `txt`)
        armCopyNudge(theme.value)

      window.dispatchEvent(new CustomEvent(`copyToMp`, { detail: { content: output.value } }))
      noteFirstPublishWithSpaceImages()
      options.onSuccess?.()
    }
    catch (error) {
      reservation?.cancel(error)
      copyStage(`failed`, { reason })
      if (mode === `md`)
        throw error

      const kind = reason === `copy_process` ? `copy_process` : `copy_clipboard`
      const message = reason === `copy_process` ? `处理内容时出错了。` : `复制失败。`
      trackError(kind, error)
      fail(`${message}${describeCopyError(error)}`, { duration: 12000, action: reportAction(kind, error) })
    }
    finally {
      try {
        if (refreshPreview) {
          const clipboardDiv = document.getElementById(`output`)
          if (clipboardDiv)
            clipboardDiv.innerHTML = output.value
          window.getSelection()?.removeAllRanges()
          editorRefresh()
        }
      }
      finally {
        copying = false
        if (refreshPreview)
          finish()
      }
    }
  }

  return {
    copyMode,
    handleCopy: copy,
    copyToWeChat: () => copy(`txt`),
  }
}
