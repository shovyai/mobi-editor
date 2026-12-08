import type { Plugin } from 'vite'
import { themeCount } from '../../../scripts/lib/theme-count.mjs'

export function themeCountPlugin(): Plugin {
  const placeholder = `{{themeCount}}`
  return {
    name: `theme-count`,
    enforce: `post`,
    transformIndexHtml: {
      order: `post`,
      handler(html) {
        return html.split(placeholder).join(String(themeCount()))
      },
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === `asset` && output.fileName.endsWith(`.html`)) {
          const html = typeof output.source === `string` ? output.source : Buffer.from(output.source).toString(`utf8`)
          if (html.includes(placeholder))
            throw new Error(`${output.fileName} 残留 {{themeCount}} 占位符`)
        }
      }
    },
  }
}
