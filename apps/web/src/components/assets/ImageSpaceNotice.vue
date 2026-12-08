<script setup lang="ts">
import { dismissSpaceNotice, spaceNoticeVisible } from '@/services/api/image-space'
</script>

<template>
  <div v-if="spaceNoticeVisible" class="image-space-notice" role="note" data-image-space-notice>
    <span>图片会存到墨笔图片空间（阿里云杭州），用于预览、复制和推送。地址公开但随机，拿到地址的人都能看到。</span>
    <button type="button" @click="dismissSpaceNotice">
      知道了
    </button>
  </div>
</template>

<style scoped>
.image-space-notice {
  display: flex;
  flex: none;
  gap: var(--mobi-space-3);
  align-items: center;
  padding: var(--mobi-space-2) var(--mobi-space-3);
  font-size: var(--mobi-fs-xs);
  color: var(--mobi-text-secondary);
  background: var(--mobi-surface-sunken);
}

.image-space-notice button {
  flex: none;
  text-decoration: underline;
}
</style>
