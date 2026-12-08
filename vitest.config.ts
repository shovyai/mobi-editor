import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      'vue': path.resolve(__dirname, `./apps/web/node_modules/vue`),
      '@': path.resolve(__dirname, `./apps/web/src`),
      '@codemirror/commands': path.resolve(__dirname, `./packages/shared/node_modules/@codemirror/commands`),
      '@codemirror/state': path.resolve(__dirname, `./node_modules/@codemirror/state`),
      '@codemirror/view': path.resolve(__dirname, `./node_modules/@codemirror/view`),
      '@mobi/shared': path.resolve(__dirname, `./packages/shared/src`),
      '@mobi/core': path.resolve(__dirname, `./packages/core/src`),
    },
    dedupe: [`@codemirror/state`, `@codemirror/view`],
  },
  test: {
    // 板块的 parse 走 DOMParser，需要一个 DOM
    environment: `jsdom`,
    include: [`tests/**/*.test.ts`],
    globals: true,
    // 主题 CSS 以 ?raw 引入，不放开的话 themeMap 在测试里全是空串，applyTheme 注入的就只剩变量层；
    // 动效令牌 assets/motion.css 同理（utils/motion-tokens.ts 用 ?raw 读它）
    css: { include: [/theme-css\/.*\.css/, /assets\/motion\.css/] },
  },
})
