import { ref } from 'vue'

const SKIP_KEY = `mobi_skip_wechat_push`

function readSkip() {
  try {
    return localStorage.getItem(SKIP_KEY) === `1`
  }
  catch {
    return false
  }
}

// 发布页和账号抽屉都要读写这个偏好，放在模块级，两边看到的是同一个值。
const skipConnect = ref(readSkip())

function setSkipConnect(value: boolean) {
  skipConnect.value = value
  try {
    if (value)
      localStorage.setItem(SKIP_KEY, `1`)
    else
      localStorage.removeItem(SKIP_KEY)
  }
  catch {
    // 浏览器拒绝写入时，只在这次打开里生效。
  }
}

export function usePublishPrefs() {
  return { skipConnect, setSkipConnect }
}
