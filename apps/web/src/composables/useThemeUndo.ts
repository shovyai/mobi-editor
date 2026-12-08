import type { ThemeName } from '@mobi/shared/configs'
import { createThemeUndo } from '@/utils/theme-undo'
import { useThemeChange } from './useThemeChange'

let instance: ReturnType<typeof createThemeUndo> | undefined

/** 排版页换主题的撤销提示：整个应用共用一份，要在 setup 里调用（里面用到 pinia） */
export function useThemeUndo() {
  if (!instance) {
    const { themeChanged } = useThemeChange()
    instance = createThemeUndo(from => themeChanged(from as ThemeName, `library`))
  }
  return instance
}
