<script setup lang="ts">
import { getCurrentInstance, onBeforeUnmount, onMounted, ref } from 'vue'
import { playDeviceEnter, prefersReducedMotion } from '@/utils/motion'
import { resolveDeviceMotion } from '@/utils/panel-motion'
import { fitPhoneFrame } from '@/utils/phone-frame'

// 预览外面的设备边框：手机是 iPhone 的样子，电脑是 Mac 窗口，普通没有外壳。
// 边框只是装饰，里面滚动的仍是预览本身。
const props = withDefaults(defineProps<{
  device: 'plain' | 'mobile' | 'desktop'
  /** 电脑窗口标题栏里显示的文字 */
  title?: string
  /** 窄屏工作区里不画边框，预览直接铺满 */
  bare?: boolean
}>(), { title: ``, bare: false })

const instance = getCurrentInstance()

// 手机外壳是 iPhone 15 Pro Max 的比例：按容器能给的空间等比缩放，不撑满容器、不改长宽比
const phoneStyle = ref<Record<string, string> | undefined>()
let observer: ResizeObserver | undefined

function fitPhone(parent: HTMLElement) {
  const { width, height } = fitPhoneFrame(parent.clientWidth, parent.clientHeight)
  phoneStyle.value = {
    width: `${width}px`,
    height: `${height}px`,
    maxWidth: `none`,
    flex: `none`,
  }
}

function observeParent() {
  observer?.disconnect()
  const parent = (instance?.proxy?.$el as Element | undefined)?.parentElement
  if (props.device !== `mobile` || props.bare || !parent || typeof ResizeObserver === `undefined`) {
    phoneStyle.value = undefined
    return
  }
  observer = new ResizeObserver(() => fitPhone(parent))
  observer.observe(parent)
  fitPhone(parent)
}

onMounted(observeParent)
onBeforeUnmount(() => observer?.disconnect())

// 换设备时外框整个换掉（v-if 分支）：给新外框一次落定入场，不然是硬切
watch(() => props.device, (to, from) => {
  const motion = resolveDeviceMotion(from, to, { reducedMotion: prefersReducedMotion() })
  if (!motion || props.bare)
    return
  nextTick(() => playDeviceEnter(instance?.proxy?.$el as Element | undefined, motion))
})
watch(() => [props.device, props.bare], () => nextTick(observeParent))
</script>

<template>
  <div v-if="bare" class="device-bare">
    <slot />
  </div>
  <div v-else-if="device === 'plain'" class="device-plain" data-device="plain">
    <slot />
  </div>
  <div v-else-if="device === 'mobile'" class="device-phone" data-device="iphone" :style="phoneStyle">
    <div class="device-phone__island" aria-hidden="true" />
    <div class="device-phone__screen">
      <div class="device-phone__status" aria-hidden="true">
        <span>9:41</span>
        <span class="device-phone__battery" />
      </div>
      <slot />
    </div>
    <div class="device-phone__home" aria-hidden="true" />
  </div>
  <div v-else class="device-mac" data-device="mac">
    <div class="device-mac__bar" aria-hidden="true">
      <span class="device-mac__dots"><i /><i /><i /></span>
      <span class="device-mac__title">{{ title }}</span>
    </div>
    <div class="device-mac__screen">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.device-bare,
.device-plain,
.device-phone,
.device-mac {
  min-width: 0;
  flex: 1 1 auto;
  height: 100%;
}

/* 普通：没有外壳，预览本身就是一列正常宽度的页面，两侧是工作区底色 */
.device-plain {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--mobi-line);
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-surface-sunken);
}

.device-plain > :deep(.preview-wrapper) {
  min-height: 0;
  flex: 1;
}

.device-plain :deep(.preview) {
  min-height: 100%;
  background: var(--mobi-paper);
  box-shadow: var(--mobi-paper-rim);
}

.device-phone {
  position: relative;
  display: flex;
  width: 100%;
  /* 没量出容器之前的兜底；量出来后由脚本按 iPhone 15 Pro Max 的比例给宽高（utils/phone-frame.ts） */
  max-width: 450px;
  flex: 0 1 450px;
  flex-direction: column;
  margin: 0 auto;
  padding: 10px;
  border-radius: 48px;
  background: var(--mobi-ink-solid);
  box-shadow: var(--mobi-elev-2), var(--mobi-paper-rim);
}

.device-phone__island {
  position: absolute;
  z-index: 3;
  top: 20px;
  left: 50%;
  width: 92px;
  height: 26px;
  transform: translateX(-50%);
  border-radius: 13px;
  background: var(--mobi-ink-solid);
}

.device-phone__screen {
  position: relative;
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  border-radius: 38px;
  background: var(--mobi-page, var(--mobi-paper));
}

.device-phone__status {
  display: flex;
  height: 48px;
  flex: 0 0 48px;
  align-items: center;
  justify-content: space-between;
  padding: 6px 30px 0;
  color: var(--mobi-page-ink, rgb(36 33 30));
  font-size: var(--mobi-fs-sm);
  font-weight: 600;
}

.device-phone__battery {
  width: 24px;
  height: 12px;
  border: 1.5px solid var(--mobi-page-ink, rgb(36 33 30));
  border-radius: 4px;
  background: linear-gradient(90deg, var(--mobi-page-ink, rgb(36 33 30)) 70%, transparent 70%);
}

.device-phone__home {
  position: absolute;
  z-index: 3;
  bottom: 18px;
  left: 50%;
  width: 118px;
  height: 4px;
  transform: translateX(-50%);
  border-radius: 2px;
  background: var(--mobi-page-ink, rgb(36 33 30));
}

.device-mac {
  display: flex;
  flex-direction: column;
  /* 电脑窗口不拉到整块面板那么宽：正文列只有 677，窗口再宽就是两边一大片空白，不像真实的电脑窗口 */
  max-width: 880px;
  margin-inline: auto;
  overflow: hidden;
  border: 1px solid var(--mobi-line-strong);
  border-radius: var(--mobi-radius-panel);
  background: var(--mobi-page, var(--mobi-paper));
  box-shadow: var(--mobi-elev-2), var(--mobi-paper-rim);
}

.device-mac__bar {
  position: relative;
  display: flex;
  height: 36px;
  flex: 0 0 36px;
  align-items: center;
  padding: 0 14px;
  border-bottom: 1px solid var(--mobi-line);
  background: var(--mobi-surface-sunken);
}

.device-mac__dots {
  display: inline-flex;
  gap: 8px;
}

.device-mac__dots i {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: rgb(255 95 87);
}

.device-mac__dots i:nth-child(2) {
  background: rgb(254 188 46);
}

.device-mac__dots i:nth-child(3) {
  background: rgb(40 200 64);
}

.device-mac__title {
  position: absolute;
  right: 72px;
  left: 72px;
  overflow: hidden;
  color: var(--mobi-text-secondary);
  font-size: var(--mobi-fs-xs);
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-mac__screen {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.device-mac__screen > :deep(*),
.device-phone__screen > :deep(.preview-wrapper),
.device-plain > :deep(*),
.device-bare > :deep(*) {
  min-height: 0;
  flex: 1;
}
</style>
