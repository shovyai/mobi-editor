<script setup lang="ts">
import { themeOptions } from '@mobi/shared/configs'
import { AlertTriangle, Check, ChevronDown, Loader2, Send } from 'lucide-vue-next'
import { buildPublishChecks, checkDots, maskAppid, publishSummary } from '@/components/publish/publish-checks'
import SealStamp from '@/components/publish/SealStamp.vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { MobiIcon, WechatCopyIcon } from '@/components/ui/icon'
import { useEditorCopyActions } from '@/composables/useEditorCopyActions'
import { usePublishImageTransfer } from '@/composables/usePublishImageTransfer'
import { usePublishPrefs } from '@/composables/usePublishPrefs'
import { isExportFormatRetired } from '@/config/retired-features'
import { accountCaption } from '@/services/wechat-draft/accounts'
import { listAccounts } from '@/services/wechat-draft/api'
import { shouldShowWechatDraftButton } from '@/services/wechat-draft/visibility'
import { useEditorStore } from '@/stores/editor'
import { useExportStore } from '@/stores/export'
import { usePostStore } from '@/stores/post'
import { useRenderStore } from '@/stores/render'
import { useThemeStore } from '@/stores/theme'
import { useWechatDraftStore } from '@/stores/wechatDraft'
import { preloadJuice } from '@/utils'
import { createCopyButton } from '@/utils/copy-button-state'
import { visibleSecondaryCopyFormats } from '@/utils/copy-formats'

const postStore = usePostStore()
const renderStore = useRenderStore()
const themeStore = useThemeStore()
const editorStore = useEditorStore()
const exportStore = useExportStore()
const draftStore = useWechatDraftStore()
const lastPushedAt = ref<string | null>(null)
const { output } = storeToRefs(renderStore)
const { currentPost } = storeToRefs(postStore)
const { pushAccount, phase } = storeToRefs(draftStore)

const { skipConnect: skipped, setSkipConnect } = usePublishPrefs()
const copySeal = ref(false)
const pushSeal = ref(false)
let copyTimer = 0
let pushTimer = 0

const pushEnabled = shouldShowWechatDraftButton()
const themeLabel = computed(() => themeOptions.find(item => item.value === themeStore.theme)?.label ?? ``)
// 图片检查读编辑区的转存队列；进页面时补扫一遍（自定义图床的用户图是在这里入队的）
const { summary: transferSummary, scanNow: scanImages, fixImages } = usePublishImageTransfer()
const checks = computed(() => buildPublishChecks({
  title: currentPost.value?.title ?? ``,
  html: output.value,
  themeLabel: themeLabel.value,
  transferSummary: transferSummary.value,
  canEditDigest: pushEnabled,
  selectedCover: draftStore.coverUrl,
}))
const lastPushedLabel = computed(() => {
  if (!lastPushedAt.value)
    return ``
  const date = new Date(lastPushedAt.value)
  if (Number.isNaN(date.getTime()))
    return ``
  const time = `${String(date.getHours()).padStart(2, `0`)}:${String(date.getMinutes()).padStart(2, `0`)}`
  return `上次推送：${date.getMonth() + 1}月${date.getDate()}日 ${time} · `
})
const problemCount = computed(() => checks.value.filter(item => !item.ok).length)
const okCount = computed(() => checks.value.length - problemCount.value)
const summary = computed(() => publishSummary(okCount.value, problemCount.value))
const dots = computed(() => checkDots(checks.value))

// 导出：三列小卡片，角标的色块一种格式一个颜色
// 复制只留公众号、导出只留 Markdown：其余入口退场（config/retired-features.ts），实现都还在
const copyFormats = computed(visibleSecondaryCopyFormats)
const allExportItems = [
  { id: `md`, label: `Markdown`, meta: `.md · 备份用`, badge: `MD`, tint: `sand`, run: () => exportStore.exportEditorContent2MD(editorStore.getContent()) },
  { id: `html`, label: `网页`, meta: `.html`, badge: `</>`, tint: `peri`, run: () => exportStore.exportEditorContent2HTML() },
  { id: `pure-html`, label: `网页（无样式）`, meta: `.html`, badge: `H`, tint: `butter`, run: () => exportStore.exportEditorContent2PureHTML(editorStore.getContent()) },
  { id: `pdf`, label: `PDF 文档`, meta: `.pdf`, badge: `PDF`, tint: `mint`, run: () => exportStore.exportEditorContent2PDF() },
  { id: `image`, label: `长图`, meta: `.png · 发朋友圈`, badge: `PNG`, tint: `blush`, run: () => exportStore.downloadAsCardImage() },
] as const
const exportItems = computed(() => allExportItems.filter(item => !isExportFormatRetired(item.id)))
const connected = computed(() => Boolean(pushAccount.value))
// 推送表单展开时，复制和导出挪到左边清单下面，别被长长的表单顶到页面最下面
const composing = computed(() => pushEnabled && !skipped.value && draftStore.composerOpen)
const copyIsPrimary = computed(() => !pushEnabled || skipped.value)

// 复制按钮的状态：按下立刻「整理中」，写进剪贴板成功才「已复制」，失败回到「复制」并把原因显示在按钮下方
const copyButton = createCopyButton()
const copyStatus = computed(() => ({ idle: ``, busy: `正在整理`, done: `已复制` })[copyButton.phase.value])
const { copyToWeChat, handleCopy } = useEditorCopyActions({
  quietSuccess: true,
  onStart: () => copyButton.start(),
  onError: message => copyButton.fail(message),
  onEnd: () => copyButton.end(),
  // 印章只在复制成功后盖：失败时盖「已复制」会和报错提示互相矛盾
  onSuccess: () => {
    copyButton.succeed()
    copySeal.value = true
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copySeal.value = false
    }, 1800)
  },
})

watch(phase, (value) => {
  if (value !== `done`)
    return
  pushSeal.value = true
  window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => {
    pushSeal.value = false
  }, 1800)
})

function onCopyClick() {
  // 先同步占住按钮：整理要等 350ms 才开始，这段时间按钮已经是「整理中」，也不会被连点
  if (!copyButton.start())
    return
  void copyToWeChat()
}

function skipConnect() {
  setSkipConnect(true)
  draftStore.accountOpen = false
}

function connect() {
  setSkipConnect(false)
  draftStore.pushAfterSave = true
  draftStore.accountOpen = true
}

function push() {
  if (!connected.value) {
    draftStore.pushAfterSave = true
    draftStore.accountOpen = true
    return
  }
  draftStore.composerOpen = true
}

function runCheckAction(action: `fix-images` | `edit-digest`) {
  if (action === `edit-digest`) {
    if (connected.value)
      draftStore.composerOpen = true
    else
      push()
    return
  }
  fixImages()
}

async function loadLastPushed() {
  const appid = pushAccount.value?.appid
  if (!appid)
    return
  try {
    const { accounts } = await listAccounts()
    lastPushedAt.value = accounts.find(row => row.appid === appid)?.lastPushedAt ?? null
  }
  catch {
    lastPushedAt.value = null
  }
}

watch(() => [pushAccount.value?.appid, phase.value], () => void loadLastPushed())

onMounted(() => {
  // 进发布页就是要复制了：确保复制用的 juice 已经在加载或加载完
  void preloadJuice().catch(() => {})
  draftStore.reloadDevice()
  scanImages()
  void loadLastPushed()
})

onUnmounted(() => {
  copyButton.dispose()
  window.clearTimeout(copyTimer)
  window.clearTimeout(pushTimer)
})
</script>

<template>
  <div class="publish-page min-h-0 flex-1 overflow-y-auto bg-mobi-desk px-4 py-6 md:px-8 md:pt-16" :class="{ 'is-composing': composing }">
    <section class="publish-card pg-check">
      <p class="publish-kicker">
        发布前检查
      </p>
      <h1 class="mt-3 font-serif-cn text-mobi-display text-mobi-text">
        差一步就能发了
      </h1>
      <p class="publish-sub t15">
        <span class="check-dots" aria-hidden="true">
          <i v-for="(state, index) in dots" :key="index" :class="{ 'is-warn': state === 'warn' }" />
        </span>
        {{ summary }}
      </p>
      <ul class="check-list">
        <li v-for="item in checks" :key="item.id" class="check-row">
          <span class="check-row__chip" :class="item.ok ? 'is-ok' : 'is-warn'">
            <MobiIcon v-if="!item.ok" :icon="AlertTriangle" :size="16" />
            <MobiIcon v-else :icon="Check" :size="16" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="check-row__title">{{ item.title }}</span>
            <span class="check-row__detail">{{ item.detail }}</span>
          </span>
          <img v-if="item.thumb" :src="item.thumb" alt="封面预览" class="check-row__thumb">
          <Button v-if="item.action === 'fix-images'" type="button" variant="outline" size="sm" class="check-row__action shrink-0" @click="runCheckAction('fix-images')">
            去处理
          </Button>
          <button v-else-if="item.action === 'edit-digest'" type="button" class="check-row__edit" @click="runCheckAction('edit-digest')">
            改
          </button>
        </li>
      </ul>
    </section>
    <section class="contents">
      <article v-if="pushEnabled && !skipped" class="publish-card pg-push">
        <SealStamp v-if="pushSeal" label="已推送" />
        <h2 class="publish-card__title">
          推送到草稿箱
        </h2>
        <p class="publish-card__desc">
          直接进公众号后台的草稿箱，不用手动粘贴。
        </p>
        <div v-if="connected && pushAccount" class="account-row">
          <span class="size-8 shrink-0 rounded-full bg-mobi-line" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block t15 font-semibold text-mobi-text">{{ accountCaption(pushAccount) }}</span>
            <span class="block font-mono t13 text-mobi-t2">{{ maskAppid(pushAccount.appid) }}</span>
          </span>
          <span class="inline-flex items-center gap-1 t15 text-mobi-ok">
            <MobiIcon :icon="Check" /> 已连接
          </span>
          <button type="button" class="t15 text-mobi-text underline underline-offset-4" @click="draftStore.accountOpen = true">
            管理
          </button>
        </div>
        <p v-else class="account-row account-row--empty">
          第一次需要填 AppID 和密钥，大约一分钟，之后就是一个按钮。
        </p>
        <Button v-if="!draftStore.composerOpen" type="button" size="lg" class="mt-4 w-full text-mobi-title" @click="push">
          <MobiIcon :icon="Send" :size="20" class="mr-2" />
          {{ connected ? `推送到草稿箱` : `连接公众号并推送` }}
        </Button>
        <button v-else type="button" class="mt-3 text-sm text-mobi-t2 underline underline-offset-4" @click="draftStore.composerOpen = false">
          收起推送设置
        </button>
        <WechatDraftDialog v-model:open="draftStore.composerOpen" />
        <p v-if="connected && !draftStore.composerOpen" class="mt-3 text-center t13 text-mobi-t2">
          {{ lastPushedLabel }}推送后到公众号后台草稿箱查看
        </p>
        <button v-if="!connected" type="button" class="mt-3 t15 text-mobi-t2" @click="skipConnect">
          暂不连接
        </button>
      </article>
      <article v-else-if="pushEnabled" class="publish-card publish-card--quiet pg-push t15 text-mobi-t2">
        连接公众号后可以一键推送 · <button type="button" class="text-mobi-text" @click="connect">
          连接
        </button>
      </article>
      <article class="publish-card pg-copy">
        <SealStamp v-if="copySeal" label="已复制" />
        <div class="copy-art" aria-hidden="true">
          <div class="copy-art__page copy-art__page--a">
            <i class="is-title" /><i /><i /><i class="is-short" /><i /><i />
          </div>
          <div class="copy-art__page copy-art__page--b">
            <i class="is-title" /><i /><i /><i class="is-short" /><i /><i /><i class="is-short" />
          </div>
        </div>
        <div class="copy-body">
          <h2 class="copy-title">
            复制到公众号
          </h2>
          <p class="publish-card__desc">
            复制后，到公众号后台的编辑器里粘贴。样式会跟着过去。
          </p>
          <div class="copy-row">
            <span class="copy-action">
              <Button
                type="button"
                :variant="copyIsPrimary ? 'default' : 'ink'"
                size="lg"
                class="copy-btn shrink-0 text-base"
                :data-phase="copyButton.phase.value"
                :disabled="copyButton.phase.value !== 'idle'"
                :aria-busy="copyButton.phase.value === 'busy'"
                @click="onCopyClick"
              >
                <span class="copy-btn__label copy-btn__label--idle">
                  <MobiIcon :icon="WechatCopyIcon" :size="20" /> 复制
                </span>
                <span class="copy-btn__label copy-btn__label--busy">
                  <MobiIcon :icon="Loader2" :size="16" class="animate-spin" /> 整理中
                </span>
                <span class="copy-btn__label copy-btn__label--done">
                  <MobiIcon :icon="Check" :size="20" class="copy-btn__check" /> 已复制
                </span>
              </Button>
              <span class="sr-only" role="status" aria-live="polite">{{ copyStatus }}</span>
            </span>
            <DropdownMenu v-if="copyFormats.length > 0">
              <DropdownMenuTrigger as-child>
                <button type="button" class="more-copy">
                  复制成其他格式 <MobiIcon :icon="ChevronDown" :size="14" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" class="w-44">
                <DropdownMenuItem v-for="item in copyFormats" :key="item.mode" @select="handleCopy(item.mode)">
                  {{ item.label }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p v-if="copyButton.reason.value" class="copy-reason" role="alert">
            {{ copyButton.reason.value }}
          </p>
        </div>
      </article>
      <article class="publish-card pg-export">
        <h2 class="export-title">
          导出<span>备份或发到别处</span>
        </h2>
        <div class="export-grid">
          <button v-for="item in exportItems" :key="item.id" type="button" class="export-card" @click="item.run()">
            <span class="export-card__badge" :data-tint="item.tint" aria-hidden="true">{{ item.badge }}</span>
            <span class="export-card__label">{{ item.label }}</span>
            <span class="export-card__meta">{{ item.meta }}</span>
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.publish-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto;
  row-gap: 16px;
  align-items: start;
}

.pg-check {
  min-width: 0;
}

/* 检查清单面板：内边距比别的面板大，顶上是页面标题 */
.publish-card.pg-check {
  padding: 32px 36px 24px;
}

/*
 * 手机上清单排在前面，复制卡片被挤到第一屏之外，核心动作要滑很久才找得到。
 * 让复制卡片吸在屏幕底部。grid 子项的 sticky 只在自己那一格里生效，所以窄屏换成 flex 纵向排列。
 */
@media (max-width: 767px) {
  .publish-page {
    display: flex;
    flex-direction: column;
    /* 页面自带的底部内边距会把吸底的卡片抬高，下面的内容会从缝里露出来：去掉，间距改由最后一张卡片给 */
    padding-bottom: 0;
  }

  .pg-export {
    margin-bottom: 24px;
  }

  .publish-card.pg-check {
    padding: 24px 20px 20px;
  }

  /* 吸底条里不放装饰图，免得太高 */
  .copy-art {
    display: none;
  }

  .copy-body {
    padding: 20px 20px 0;
  }

  /* 复制按钮整宽（设计稿 48 高）：宽度由面板定，idle / busy / done 三种状态不跳 */
  .copy-row {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }

  .copy-action {
    width: 100%;
    align-items: stretch;
  }

  .copy-btn {
    width: 100%;
    min-width: 0;
  }

  .more-copy {
    align-self: center;
    min-height: 44px;
  }

  /* 带上 .publish-page：.publish-card 在文件后面声明了 position: relative，同等优先级会盖掉这里的 sticky */
  .publish-page .pg-copy {
    position: sticky;
    bottom: 0;
    z-index: 5;
    padding-bottom: calc(24px + env(safe-area-inset-bottom));
    padding-top: 0;
    border-radius: var(--mobi-radius-panel) var(--mobi-radius-panel) 0 0;
    background: var(--mobi-surface-raised);
    box-shadow: var(--mobi-elev-3);
  }
}

@media (min-width: 768px) {
  .publish-page {
    grid-template-columns: minmax(0, 700px) minmax(380px, 460px);
    grid-template-rows: auto auto 1fr;
    justify-content: center;
    column-gap: 16px;
  }

  .pg-check {
    grid-column: 1;
    grid-row: 1 / span 3;
    margin-bottom: 0;
  }

  .pg-push,
  .pg-copy,
  .pg-export {
    grid-column: 2;
  }

  /* 推送表单展开：表单很长，独占右列；复制和导出跟在左边清单后面 */
  .publish-page.is-composing {
    grid-template-rows: auto auto auto 1fr;
  }

  .is-composing .pg-check {
    grid-row: 1;
  }

  .is-composing .pg-push {
    grid-column: 2;
    grid-row: 1 / span 4;
  }

  .is-composing .pg-copy,
  .is-composing .pg-export {
    grid-column: 1;
  }
}

/* 宽屏：多出来的宽度分给清单和右列，不留白 */
@media (min-width: 1920px) {
  .publish-page {
    grid-template-columns: minmax(0, 760px) minmax(420px, 500px);
  }
}

.t15 {
  font-size: var(--mobi-fs-md);
}

.t13 {
  font-size: var(--mobi-fs-sm);
}

.publish-kicker {
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  letter-spacing: 0.12em;
}

.publish-sub {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  color: var(--mobi-text-secondary);
}

/* 清单顶部的一排小条：一项一条，绿是没问题，琥珀是建议看一眼 */
.check-dots {
  display: inline-flex;
  gap: 4px;
}

.check-dots i {
  width: 18px;
  height: 6px;
  border-radius: 3px;
  background: var(--mobi-ok);
  opacity: 0.6;
}

.check-dots i.is-warn {
  background: var(--mobi-caution);
  opacity: 0.9;
}

.check-list {
  display: grid;
  gap: 8px;
  margin-top: 28px;
}

/* 每一项一张卡片：图标 | 文字 | 操作 */
.check-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
}

.check-row__chip {
  display: inline-flex;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: var(--mobi-radius-ctl);
}

.check-row__chip.is-ok {
  background: var(--mobi-ok-soft);
  color: var(--mobi-ok);
}

.check-row__chip.is-warn {
  background: var(--mobi-caution-soft);
  color: var(--mobi-caution);
}

.check-row__title {
  display: block;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-md);
  font-weight: 600;
  line-height: 22px;
}

.check-row__detail {
  display: block;
  margin-top: 2px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  line-height: 20px;
}

/* 操作按钮：32px 的胶囊，浮在卡片上 */
.check-row__action {
  border: 0;
  border-radius: var(--mobi-radius-full);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-soft);
  font-weight: 600;
}

.check-row__thumb {
  width: 64px;
  height: 44px;
  flex: 0 0 auto;
  border-radius: 10px;
  object-fit: cover;
  background: var(--mobi-desk);
}

.check-row__edit {
  flex: 0 0 auto;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  cursor: pointer;
}

.publish-card {
  position: relative;
  padding: 24px;
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface);
  box-shadow: var(--mobi-elev-ambient);
}

.publish-card--quiet {
  padding: 16px 24px;
}

.publish-card__title {
  color: var(--mobi-text);
  font-size: var(--mobi-fs-lg);
  font-weight: 600;
  line-height: 24px;
}

.publish-card__desc {
  margin-top: 8px;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 22px;
}

.account-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 20px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--mobi-desk);
}

.account-row--empty {
  display: block;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-md);
  line-height: 22px;
}

.copy-action {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: flex-start;
}

/* 复制区：上面是浅绯色块托两页叠放的稿纸（装饰），下面是标题、说明和按钮 */
.publish-card.pg-copy {
  padding: 0;
}

.copy-art {
  position: relative;
  height: 180px;
  margin: 12px 12px 0;
  overflow: hidden;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-tint-blush);
}

.copy-art__page {
  position: absolute;
  width: 140px;
  height: 196px;
  padding: 16px 14px;
  border-radius: 12px;
  background: var(--mobi-paper);
  box-shadow: 0 10px 30px rgba(36, 33, 30, 0.14);
}

.copy-art__page--a {
  top: 28px;
  left: 50%;
  opacity: 0.9;
  transform: translateX(-90%) rotate(-6deg);
}

.copy-art__page--b {
  top: 20px;
  left: 50%;
  transform: translateX(-20%) rotate(3deg);
}

.copy-art__page i {
  display: block;
  height: 6px;
  margin-bottom: 7px;
  border-radius: 3px;
  background: var(--mobi-line);
}

.copy-art__page i.is-title {
  width: 80%;
  height: 10px;
  margin-bottom: 12px;
  background: var(--mobi-primary);
}

.copy-art__page i.is-short {
  width: 60%;
}

.copy-body {
  position: relative;
  display: grid;
  gap: 8px;
  padding: 18px 22px 22px;
}

.copy-title {
  color: var(--mobi-text);
  font-family: var(--mobi-font-title);
  font-size: var(--mobi-fs-xl);
  line-height: 1.4;
}

.copy-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 14px;
  margin-top: 8px;
}

/* 导出：标题一行 + 三列小卡片 */
.export-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--mobi-text);
  font-size: var(--mobi-fs-lg);
  font-weight: 600;
  line-height: 24px;
}

.export-title span {
  color: var(--mobi-text-tertiary);
  font-size: var(--mobi-fs-xs);
  font-weight: 400;
}

.export-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 16px;
}

.export-card {
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 12px;
  border: 0;
  border-radius: var(--mobi-radius-card);
  background: var(--mobi-surface-sunken);
  color: var(--mobi-text);
  text-align: left;
  cursor: pointer;
  transition: transform var(--mobi-dur-fast) var(--mobi-ease-standard), box-shadow var(--mobi-dur-base) var(--mobi-ease-standard);
}

.export-card:hover {
  transform: translateY(-1px);
  box-shadow: var(--mobi-elev-soft);
}

.export-card__badge {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 10px;
  font-family: var(--mobi-font-mono);
  font-size: var(--mobi-fs-xs);
  font-weight: 700;
}

.export-card__badge[data-tint='sand'] {
  background: var(--mobi-tint-sand);
  color: var(--mobi-tint-sand-ink);
}

.export-card__badge[data-tint='peri'] {
  background: var(--mobi-tint-peri);
  color: var(--mobi-tint-peri-ink);
}

.export-card__badge[data-tint='butter'] {
  background: var(--mobi-tint-butter);
  color: var(--mobi-tint-butter-ink);
}

.export-card__badge[data-tint='mint'] {
  background: var(--mobi-tint-mint);
  color: var(--mobi-tint-mint-ink);
}

.export-card__badge[data-tint='blush'] {
  background: var(--mobi-tint-blush);
  color: var(--mobi-tint-blush-ink);
}

.export-card__label {
  overflow: hidden;
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.export-card__meta {
  color: var(--mobi-text-tertiary);
  font-family: var(--mobi-font-mono);
  font-size: var(--mobi-fs-xs);
}

/* 三个标签叠在同一格里，按钮的宽度由 min-width 定死，状态切换时不跳 */
.copy-btn {
  position: relative;
  display: inline-grid;
  min-width: 188px;
  place-items: center;
  padding: 0 24px;
  overflow: hidden;
  border-radius: var(--mobi-radius-full);
  transition: background-color var(--mobi-dur-fast) var(--mobi-ease-standard), transform var(--mobi-dur-instant) var(--mobi-ease-standard);
}

/* 整理中和已复制期间按钮是禁用的（防连点），但不能变淡：这两个状态本身就是要看清的反馈 */
.copy-btn:disabled {
  opacity: 1;
}

.copy-btn__label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  grid-area: 1 / 1;
  opacity: 0;
  pointer-events: none;
  transform: translateY(10px);
  transition: opacity var(--mobi-dur-fast) var(--mobi-ease-standard), transform var(--mobi-dur-base) var(--mobi-ease-standard);
}

/* 当前标签落在中间，已经过去的标签往上走，还没到的在下面等 */
.copy-btn[data-phase='idle'] .copy-btn__label--idle,
.copy-btn[data-phase='busy'] .copy-btn__label--busy,
.copy-btn[data-phase='done'] .copy-btn__label--done {
  opacity: 1;
  transform: none;
}

.copy-btn[data-phase='busy'] .copy-btn__label--idle,
.copy-btn[data-phase='done'] .copy-btn__label--idle,
.copy-btn[data-phase='done'] .copy-btn__label--busy {
  transform: translateY(-10px);
}

.copy-btn[data-phase='done'] {
  background: var(--mobi-ok-fill);
  color: var(--mobi-text-on-primary);
}

/* 对勾：整条路径先藏起来，进入已复制态时一笔描出 */
.copy-btn__check :deep(path) {
  stroke-dasharray: 24;
  stroke-dashoffset: 24;
}

.copy-btn[data-phase='done'] .copy-btn__check :deep(path) {
  animation: copy-check-draw var(--mobi-dur-emphasis) var(--mobi-ease-standard) var(--mobi-dur-instant) forwards;
}

@keyframes copy-check-draw {
  to {
    stroke-dashoffset: 0;
  }
}

.copy-reason {
  margin-top: 4px;
  color: var(--mobi-danger);
  font-size: var(--mobi-fs-sm);
  line-height: 1.5;
}

.more-copy {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-sm);
  cursor: pointer;
}

.more-copy:hover {
  color: var(--mobi-text);
}

.more-copy:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}

.check-row__edit:hover {
  color: var(--mobi-text);
}

.export-card:focus-visible,
.check-row__edit:focus-visible {
  outline: 2px solid var(--mobi-primary);
  outline-offset: 2px;
}
</style>
