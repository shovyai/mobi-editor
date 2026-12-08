<script setup lang="ts">
import { mirrorOutputHtml, scopeThemeCss } from '@/utils/preview-mirror'
import { resolveWechatPreviewFrame } from '@/utils/wechat-preview'

// 双屏预览里的手机屏：真实预览（#output，在右边的电脑窗口里）的只读副本。
// 内容随 #output 变，主题 CSS 随 #md-theme 变，所以换主题、改文字两边同时更新。
const SCOPE = `output-mirror`
// 模板里不能直接写 <style>，用动态组件把主题 CSS 放进来
const styleTag = `style`

const html = ref(``)
const css = ref(``)
// 手机屏的宽度可以拖：正文列跟着屏幕宽度走（屏幕比 360 窄就收窄，宽就放宽），像不同尺寸的手机
const frameStyle = { ...resolveWechatPreviewFrame({ device: `mobile`, compactViewport: false, layoutStage: true }), width: `100%` }

function sync() {
  const output = document.getElementById(`output`)
  html.value = output ? mirrorOutputHtml(output, SCOPE) : ``
  const theme = document.getElementById(`md-theme`)
  css.value = theme ? scopeThemeCss(theme.textContent ?? ``, SCOPE) : ``
}

// 合并连续的变化：打字时每个字符都会改 #output，30ms 内只抄一次。用 setTimeout 而不是 rAF，
// 后台标签页里 rAF 会被暂停，副本就停在旧主题上
let syncTimer = 0
function schedule() {
  if (syncTimer)
    return
  syncTimer = window.setTimeout(() => {
    syncTimer = 0
    sync()
  }, 30)
}

// 只看内容和样式本身的变化（childList / characterData）；悬停、选中这类 class 变化不抄过来
const observer = new MutationObserver(schedule)
let attachTimer = 0

function attach() {
  observer.disconnect()
  const wrapper = document.getElementById(`output-wrapper`)
  const theme = document.getElementById(`md-theme`)
  if (wrapper)
    observer.observe(wrapper, { childList: true, subtree: true, characterData: true })
  if (theme)
    observer.observe(theme, { childList: true, characterData: true, subtree: true })
  // 主题样式节点被整个换掉时（挂在 head 上）重新挂一次
  observer.observe(document.head, { childList: true })
  return Boolean(wrapper && theme)
}

onMounted(() => {
  sync()
  // 切到排版页时预览可能还没渲染出来：每 300ms 试一次，最多 6 秒
  let tries = 0
  const tick = () => {
    if (attach() || ++tries >= 20)
      return
    attachTimer = window.setTimeout(tick, 300)
  }
  tick()
  schedule()
})

onUnmounted(() => {
  observer.disconnect()
  window.clearTimeout(attachTimer)
  window.clearTimeout(syncTimer)
})
</script>

<template>
  <div class="preview-mirror" data-preview-mirror aria-hidden="true">
    <component :is="styleTag" v-if="css">
      {{ css }}
    </component>
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="preview-mirror__page" :style="frameStyle" v-html="html" />
  </div>
</template>

<style scoped>
.preview-mirror {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.preview-mirror__page {
  margin: 0 auto;
  /* 只读：点击、悬停都不响应。关在内容这一层而不是滚动层，滚轮和触摸才能落到滚动层上 */
  pointer-events: none;
}
</style>
