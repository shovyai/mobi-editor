<script setup lang="ts">
import type { ChangelogRelease } from '@/utils/app-update'
import { onMounted, ref } from 'vue'
import { getUpdateBaseline, markVersionSeen, pickReleasesToShow } from '@/utils/app-update'
import { loadReleases } from '@/utils/changelog-source'
import UpdateNoticeDialog from './UpdateNoticeDialog.vue'

/** 等启动画面淡出、界面稳定后再弹，免得和首屏抢注意力 */
const SHOW_DELAY_MS = 1200

const currentVersion = typeof __APP_VERSION__ !== `undefined` ? __APP_VERSION__ : `dev`
const lastSeen = getUpdateBaseline(currentVersion)

const visible = ref(false)
const releases = ref<ChangelogRelease[]>([])

const description = lastSeen ? `上次打开是 v${lastSeen}，这段时间改了这些：` : `这一版改了这些：`

function close() {
  visible.value = false
  markVersionSeen(currentVersion)
}

onMounted(async () => {
  // 第一次来的人启动时已经记下当前版本，用户没变过版本时也不用再加载更新日志
  if (lastSeen === currentVersion || !/^\d+\.\d+\.\d+$/.test(currentVersion))
    return
  try {
    const picked = pickReleasesToShow(await loadReleases(), lastSeen, currentVersion)
    if (!picked.length) {
      // 这个版本没有可展示的更新内容，记下来免得每次打开都白白下载一遍
      markVersionSeen(currentVersion)
      return
    }
    releases.value = picked
    window.setTimeout(() => {
      visible.value = true
    }, SHOW_DELAY_MS)
  }
  catch {
    // 更新提示是锦上添花，加载失败不打扰用户，下次打开再试
  }
})
</script>

<template>
  <UpdateNoticeDialog
    :visible="visible"
    :releases="releases"
    :title="`墨笔已更新到 v${currentVersion}`"
    :description="description"
    @close="close"
  />
</template>
