import type { AppMessage, ConflictMessage, ConflictReason, InitMessage, UpdateMessage } from '@mobi/shared/utils/obsidian-protocol'
import { createAck, createChange, createPull } from '@mobi/shared/utils/obsidian-protocol'

export const CHANGE_DEBOUNCE_MS = 1500
/** 笔记在 Obsidian 里有未保存改动时的重试间隔，最多三次 */
export const DIRTY_RETRY_DELAYS_MS = [3000, 6000, 12000]

export interface SyncClientDeps {
  post: (message: AppMessage) => void
  getContent: () => string
  /** 用笔记的新内容替换当前稿子的正文（调用方负责把旧内容记进历史） */
  setContent: (markdown: string) => void
  notifyConflict: (reason: ConflictReason, choose: (choice: `note` | `mobi`) => void) => void
  notifyInfo: (text: string) => void
}

export class ObsidianSyncClient {
  private assets = new Map<string, string>()
  private docId = ``
  private baseline = ``
  /** 最近一次 change 发出前的基线；change 被拒绝时回滚到它，让这些改动继续算「未同步」 */
  private baselineBeforeSend = ``
  private revision = 0
  private active = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private dirtyRetries = 0

  constructor(private readonly deps: SyncClientDeps) {}

  get enabled() {
    return this.active
  }

  /** 登记图片，返回展开后的正文；init.writeBack 为 true 才启用同步 */
  begin(init: InitMessage): string {
    this.assets = new Map(Object.entries(init.assets))
    this.docId = init.docId
    this.baseline = init.markdown
    this.revision = 0
    this.active = init.writeBack
    this.dirtyRetries = 0
    this.clearTimer()
    return this.expand(init.markdown)
  }

  private expand(markdown: string): string {
    let result = markdown
    for (const [token, uri] of this.assets)
      result = result.split(token).join(uri)
    return result
  }

  private compact(markdown: string): string {
    let result = markdown
    for (const [token, uri] of this.assets)
      result = result.split(uri).join(token)
    return result
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  /** 当前稿子的正文变了（由调用方在 watch 里触发） */
  onContentChanged() {
    if (!this.active)
      return
    this.clearTimer()
    if (this.compact(this.deps.getContent()) === this.baseline)
      return
    this.timer = setTimeout(() => {
      this.timer = null
      this.sendChange(false)
    }, CHANGE_DEBOUNCE_MS)
  }

  private sendChange(force: boolean) {
    const markdown = this.compact(this.deps.getContent())
    this.revision++
    this.deps.post(createChange({ docId: this.docId, revision: this.revision, markdown, force }))
    // 乐观地认为写回成功；被拒绝时 onConflict 会回滚到发送前的基线
    this.baselineBeforeSend = this.baseline
    this.baseline = markdown
  }

  applyUpdate(update: UpdateMessage) {
    if (!this.active || update.docId !== this.docId)
      return
    for (const [token, uri] of Object.entries(update.assets))
      this.assets.set(token, uri)
    const hasUnsyncedEdits = this.compact(this.deps.getContent()) !== this.baseline
    if (!update.force && hasUnsyncedEdits) {
      this.deps.notifyConflict(`note_changed`, choice => this.resolve(choice))
      return
    }
    this.clearTimer()
    this.dirtyRetries = 0
    this.deps.setContent(this.expand(update.markdown))
    this.baseline = update.markdown
    this.deps.post(createAck(this.docId))
  }

  onConflict(conflict: ConflictMessage) {
    if (!this.active || conflict.docId !== this.docId)
      return
    if (conflict.reason === `note_dirty` || conflict.reason === `note_changed`)
      this.baseline = this.baselineBeforeSend
    if (conflict.reason === `note_dirty`) {
      const delay = DIRTY_RETRY_DELAYS_MS[this.dirtyRetries]
      if (delay === undefined)
        return
      this.dirtyRetries++
      this.clearTimer()
      this.timer = setTimeout(() => {
        this.timer = null
        this.sendChange(false)
      }, delay)
      return
    }
    if (conflict.reason === `note_changed`) {
      this.deps.notifyConflict(`note_changed`, choice => this.resolve(choice))
      return
    }
    this.active = false
    this.clearTimer()
    this.deps.notifyInfo(conflict.reason === `note_missing`
      ? `笔记已被删除或改名，墨笔里的内容保留，不再写回`
      : `这篇笔记现在不能写回，墨笔里的内容保留，不再写回`)
  }

  private resolve(choice: `note` | `mobi`) {
    this.clearTimer()
    this.dirtyRetries = 0
    if (choice === `note`)
      this.deps.post(createPull(this.docId))
    else
      this.sendChange(true)
  }

  stop() {
    this.active = false
    this.clearTimer()
  }
}
