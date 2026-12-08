<script setup lang="ts">
defineProps<{
  label: string
}>()
</script>

<template>
  <div class="seal" aria-hidden="true">
    <span>{{ label }}</span>
    <small>墨笔 · M.D</small>
  </div>
</template>

<style scoped>
.seal {
  position: absolute;
  /* 挂在卡片的右上角外沿，像盖在纸边上的章：不压住里面的「复制」按钮 */
  top: -46px;
  right: -16px;
  display: flex;
  width: 84px;
  height: 84px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 3px solid var(--mobi-primary-text);
  border-radius: 4px;
  color: var(--mobi-primary-text);
  background: transparent;
  font-family: var(--mobi-font-serif);
  transform: rotate(-9deg);
  animation: mobi-seal var(--mobi-dur-base) var(--mobi-ease-seal);
}

.seal span {
  font-size: var(--mobi-fs-md);
  line-height: 1.2;
}

.seal small {
  margin-top: 2px;
  font-size: var(--mobi-fs-xs);
}

.seal::after {
  content: "";
  position: absolute;
  inset: 3px;
  border: 1px solid var(--mobi-primary-text);
}

/* 窄屏卡片贴着屏幕边，向右探出去会被裁掉：收回到卡片内侧，仍在按钮上方 */
@media (max-width: 767px) {
  .seal {
    right: 4px;
  }
}

@keyframes mobi-seal {
  from { opacity: 0; transform: rotate(-9deg) scale(1.15); }
  to { opacity: 0.92; transform: rotate(-9deg) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .seal {
    animation: mobi-seal-fade var(--mobi-dur-base) linear;
  }
}

@keyframes mobi-seal-fade {
  from { opacity: 0; }
  to { opacity: 0.92; }
}
</style>
