<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import LegalPage from '@/components/LegalPage.vue'
import FeatureSettingsDialog from '@/components/settings/FeatureSettingsDialog.vue'
import UpdateNoticeHost from '@/components/shell/UpdateNoticeHost.vue'
import { Toaster } from '@/components/ui/sonner'
import { legalEnabled } from '@/config/legal'
import { useObsidianEmbed } from '@/embed/use-obsidian-embed'
import { useUIStore } from '@/stores/ui'
import { isAppStep, parseHash, stepToHash } from '@/utils/route'
import { applyTelemetrySwitchFromUrl, trackAppOpen, trackEvent } from '@/utils/telemetry'
import CodemirrorEditor from '@/views/CodemirrorEditor.vue'

const hash = ref(window.location.hash)
const legalKind = computed(() => {
  if (!legalEnabled)
    return null
  const parsed = parseHash(hash.value)
  return parsed === `privacy` || parsed === `terms` ? parsed : null
})

useObsidianEmbed()

const uiStore = useUIStore()
const { isDark, isMobile, step } = storeToRefs(uiStore)

function applyHashToStep() {
  hash.value = window.location.hash
  const parsed = parseHash(hash.value)
  if (isAppStep(parsed) && step.value !== parsed)
    step.value = parsed
}

function syncStepToHash(nextStep: typeof step.value) {
  const current = parseHash(window.location.hash)
  if (legalEnabled && (current === `privacy` || current === `terms`))
    return
  const nextHash = stepToHash(nextStep)
  if (window.location.hash === nextHash)
    return
  if (!window.location.hash && nextStep === `write`)
    return
  const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`
  window.history.replaceState(window.history.state, ``, nextUrl)
}

let telemetryReady = false
watch(step, (nextStep, previous) => {
  syncStepToHash(nextStep)
  if (telemetryReady)
    trackEvent(`workflow_step`, { step: nextStep, from: previous })
})

onMounted(() => {
  applyHashToStep()
  window.addEventListener(`hashchange`, applyHashToStep)
  const params = new URLSearchParams(window.location.search)

  // 内部设备用 ?telemetry=off 把这台机器从统计里摘掉；要先于 app_open 处理
  const telemetrySwitch = applyTelemetrySwitchFromUrl(window.location.search)
  if (telemetrySwitch) {
    toast.success(telemetrySwitch === `off` ? `这台设备不再参与匿名统计` : `这台设备恢复参与匿名统计`)
    params.delete(`telemetry`)
  }

  trackAppOpen({ dark: isDark.value, mobile: isMobile.value })
  telemetryReady = true
  if (!legalKind.value)
    trackEvent(`workflow_step`, { step: step.value, from: `entry` })

  // 若 URL 带有 open 参数（Markdown 链接），打开导入对话框并自动导入
  const openUrl = params.get(`open`)
  if (openUrl && URL.canParse(openUrl) && /^https?:\/\//i.test(openUrl)) {
    uiStore.importMdOpenUrl = openUrl
    uiStore.isShowImportMdDialog = true
    params.delete(`open`)
  }
  if (openUrl || telemetrySwitch) {
    const newSearch = params.toString()
    const newUrl = window.location.pathname + (newSearch ? `?${newSearch}` : ``) + window.location.hash
    window.history.replaceState({}, ``, newUrl)
  }
})

onUnmounted(() => {
  window.removeEventListener(`hashchange`, applyHashToStep)
})
</script>

<template>
  <LegalPage v-if="legalKind" :kind="legalKind" />
  <template v-else>
    <CodemirrorEditor />
    <UpdateNoticeHost />
  </template>

  <!-- 顶栏高 56px（手机顶栏 52px）：气泡下移到顶栏之下，不盖住「写 / 排版 / 发布」 -->
  <Toaster
    rich-colors
    position="top-center"
    offset="64px"
    mobile-offset="60px"
    :theme="isDark ? 'dark' : 'light'"
  />
  <FeatureSettingsDialog v-model:open="uiStore.isShowFeatureSettingsDialog" :mobile="uiStore.isMobile" />
</template>

<style lang="less">
html,
body,
#app {
  width: 100%;
  height: 100%;
  min-height: 100%;
  margin: 0;
  padding: 0;
  overflow-x: hidden;
}

@supports (height: 100dvh) {
  html,
  body,
  #app {
    height: 100dvh;
    min-height: 100dvh;
  }
}

// 抵消下拉菜单开启时带来的样式
body {
  pointer-events: initial !important;
}

[data-sonner-toaster][data-y-position='top'] {
  top: 64px !important;
}

::-webkit-scrollbar {
  width: 6px;
  height: 6px;
  background-color: transparent;
}

::-webkit-scrollbar-track {
  border-radius: 6px;
  background-color: transparent;
}

::-webkit-scrollbar-thumb {
  border-radius: 6px;
  background-color: #dadada;
}

.dark ::-webkit-scrollbar-thumb {
  background-color: #424242;
}

/* CSS-hints */
.CodeMirror-hints {
  position: absolute;
  z-index: 10;
  overflow-y: auto;
  margin: 0;
  padding: 2px;
  border-radius: 4px;
  max-height: 20em;
  min-width: 200px;
  font-size: var(--mobi-fs-sm);
  font-family: monospace;

  color: #333333;
  background-color: #ffffff;
  box-shadow: 0 4px 8px 0 rgba(0, 0, 0, 0.12), 0 2px 4px 0 rgba(0, 0, 0, 0.08);
}

.CodeMirror-hint {
  margin-top: 10px;
  padding: 4px 6px;
  border-radius: 2px;
  white-space: pre;
  color: #000000;
  cursor: pointer;

  &:first-of-type {
    margin-top: 0;
  }
  &:hover {
    background: #f0f0f0;
  }
}
.search-match {
  background-color: #ffeb3b; /* 所有匹配项颜色 */
}
.current-match {
  background-color: #ff5722; /* 当前匹配项更鲜艳的颜色 */
}
</style>
