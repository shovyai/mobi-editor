import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), `../..`)

// 读取主题配置的 AST，避免执行主题 CSS 模块，也避免维护第二份主题数量。
export function themeCount(file = resolve(root, `packages/shared/src/configs/theme.ts`)) {
  const tree = ts.createSourceFile(file, readFileSync(file, `utf8`), ts.ScriptTarget.Latest, true)
  let count = 0
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === `themeCategoryOptions`) {
      for (const category of node.initializer.elements) {
        const themes = category.properties.find(property => property.name?.getText(tree) === `themes`)
        count += themes.initializer.elements.length
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  if (!count)
    throw new Error(`无法从 themeCategoryOptions 读取主题数量`)
  return count
}
