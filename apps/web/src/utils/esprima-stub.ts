// js-yaml 3 只为 !!js/function 标签才 require('esprima')，front-matter 默认走 safeLoad，用不到。
// vite.config.ts 把 esprima 别名到这里，省掉首屏约 136 KB 的 vendor_esprima。
export function parse(_source: string, _options?: unknown): never {
  throw new Error(`esprima 没有打进前端包：不支持 YAML 的 !!js/function 标签`)
}

export default { parse }
