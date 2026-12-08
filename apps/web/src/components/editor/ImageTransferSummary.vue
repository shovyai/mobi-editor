<script setup lang="ts">
import { useImageTransferStore } from '@/stores/imageTransfer'

const emit = defineEmits<{ jump: [url: string] }>()
const store = useImageTransferStore()

function jumpToFirst() {
  const first = store.failedUrls[0]
  if (first)
    emit(`jump`, first)
}
</script>

<template>
  <div class="image-transfer-summary" data-image-transfer-summary>
    <!-- 状态区一直在文档里，里面的内容出现时读屏才会播报；转存中的进度每存好一张就变一次，不放进来 -->
    <div role="status">
      <button v-if="store.summary.failed" type="button" class="image-transfer-summary__failed" @click="jumpToFirst">
        {{ store.summary.failed }} 张图没存好，点这里处理
      </button>
    </div>
    <span v-if="!store.summary.failed && store.summary.pending" class="image-transfer-summary__pending">
      正在存 {{ store.summary.pending }} 张图到图片空间
    </span>
  </div>
</template>

<style scoped>
.image-transfer-summary__failed,
.image-transfer-summary__pending {
  display: block;
  margin-top: var(--mobi-space-2);
  font-size: var(--mobi-fs-xs);
}

.image-transfer-summary__failed {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mobi-danger);
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
}

.image-transfer-summary__pending {
  color: var(--mobi-text-tertiary);
}
</style>
