import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { initUpdateBaseline } from './utils/app-update'
import { setupComponents } from './utils/setup-components'

// 必须最先执行：把旧前缀的本地存储迁到新前缀，赶在任何 store 读取之前
import '@/utils/storageMigration'

import 'vue-sonner/style.css'
import '@/components/ui/sonner/sonner-overrides.css'

/* 每个页面公共css */
import '@/assets/index.css'
import '@/assets/less/theme.less'

setupComponents()

// 要赶在各个 store 写入设置之前：靠「有没有本应用的存储键」区分新用户和老用户
if (typeof __APP_VERSION__ !== `undefined`)
  initUpdateBaseline(__APP_VERSION__)

const app = createApp(App)

app.use(createPinia())

app.mount(`#app`)

// 标题字体的 @font-face 带着约 5500 个 unicode-range 码位（gzip 后约 17 KB），不放进首屏样式；
// 动态引入后 Vite 把它拆成独立的样式块，首帧之后才取。font-display: swap，晚到只会换字，不会挡住页面
import('@/assets/fonts.css')

// 爬虫正文只给原始 HTML 用；编辑器起来后立刻拿掉，避免启动画面淡出时闪一下
document.getElementById(`seo-crawl`)?.remove()

// 等首帧画完再淡出，否则会露出一瞬间的空白骨架
function dismissSplash() {
  const splash = document.getElementById(`app-splash`)
  if (!splash) {
    return
  }

  splash.classList.add(`is-leaving`)
  const remove = () => splash.remove()
  splash.addEventListener(`transitionend`, remove, { once: true })
  window.setTimeout(remove, 700)
}

requestAnimationFrame(() => requestAnimationFrame(dismissSplash))
window.setTimeout(dismissSplash, 1200)
