import type { AppMessage, ConflictMessage, InitMessage, UpdateMessage } from '@mobi/shared/utils/obsidian-protocol'
import {
  createError,
  createReady,
  OBSIDIAN_HOST_ORIGIN,
  OBSIDIAN_PROTOCOL,
  parseHostMessage,
  peerProtocolOf,
  PROTOCOL_MISMATCH_CODE,
} from '@mobi/shared/utils/obsidian-protocol'

type MessageListener = (event: MessageEvent) => void

/** 只取桥接用到的 Window 成员，方便测试替身 */
export interface EmbedWindow {
  parent: { postMessage: (message: unknown, targetOrigin: string) => void }
  location: { search: string }
  addEventListener: (type: `message`, listener: MessageListener) => void
  removeEventListener: (type: `message`, listener: MessageListener) => void
}

/** 页面在 iframe 里，且地址带 host=obsidian 才进入嵌入模式；普通访问不受影响 */
export function isObsidianEmbed(win: EmbedWindow): boolean {
  if ((win.parent as unknown) === win)
    return false
  return new URLSearchParams(win.location.search).get(`host`) === `obsidian`
}

export interface ObsidianBridgeOptions {
  win: EmbedWindow
  appVersion: string
  onInit: (init: InitMessage) => void | Promise<void>
  onUpdate?: (update: UpdateMessage) => void | Promise<void>
  onConflict?: (conflict: ConflictMessage) => void
  /** 宿主使用的协议版本与本端不同；peer 是宿主的协议号 */
  onProtocolMismatch?: (peer: number) => void
}

export interface ObsidianBridge {
  /** 向宿主发消息，目标来源写死为宿主来源 */
  post: (message: AppMessage) => void
  stop: () => void
}

/** 启动握手：监听宿主的消息，并告诉宿主自己已就绪 */
export function startObsidianBridge(options: ObsidianBridgeOptions): ObsidianBridge {
  const { win } = options
  const listener: MessageListener = (event) => {
    // 只看来源，不看 event.source：标签页被拖到弹出窗口后，插件代码仍在主窗口里调用 postMessage，
    // 消息的 source 是主窗口而不是 iframe 的父窗口（实机验证过）。来源 app://obsidian.md 只有 Obsidian 自己的窗口发得出来。
    if (event.origin !== OBSIDIAN_HOST_ORIGIN)
      return
    const message = parseHostMessage(event.data)
    if (!message) {
      const peer = peerProtocolOf(event.data)
      if (peer !== null) {
        win.parent.postMessage(createError(PROTOCOL_MISMATCH_CODE, `墨笔使用协议 ${OBSIDIAN_PROTOCOL}，插件使用协议 ${peer}`), OBSIDIAN_HOST_ORIGIN)
        options.onProtocolMismatch?.(peer)
      }
      return
    }
    if (message.type === `update`) {
      new Promise<void>(resolve => resolve(options.onUpdate?.(message)))
        .catch((error: unknown) => {
          win.parent.postMessage(createError(`update_failed`, error instanceof Error ? error.message : String(error)), OBSIDIAN_HOST_ORIGIN)
        })
      return
    }
    if (message.type === `conflict`) {
      options.onConflict?.(message)
      return
    }
    // Promise 执行器同步运行 onInit；同步抛错和异步拒绝都会落到 catch
    new Promise<void>(resolve => resolve(options.onInit(message)))
      .catch((error: unknown) => {
        const text = error instanceof Error ? error.message : String(error)
        win.parent.postMessage(createError(`init_failed`, text), OBSIDIAN_HOST_ORIGIN)
      })
  }
  win.addEventListener(`message`, listener)
  win.parent.postMessage(createReady(options.appVersion), OBSIDIAN_HOST_ORIGIN)
  return {
    post: (message) => { win.parent.postMessage(message, OBSIDIAN_HOST_ORIGIN) },
    stop: () => win.removeEventListener(`message`, listener),
  }
}
