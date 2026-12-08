import type { InjectionKey } from 'vue'
import { inject, provide } from 'vue'

/**
 * 平铺菜单：手机上「⋯」是底部面板，文件 / 编辑 / 设置 / 帮助四组直接铺开，不用级联子菜单。
 * 面板里 provide 一份上下文，menubar 的包装组件（MenubarItem、MenubarSub…）看到它就渲染成平铺的行；
 * 桌面的菜单栏没有这份上下文，仍然用 reka-ui 的菜单部件。
 */
export interface FlatMenuContext {
  /** 点了某一项之后关闭面板 */
  close: () => void
}

export const FLAT_MENU_KEY: InjectionKey<FlatMenuContext> = Symbol(`flat-menu`)

export function provideFlatMenu(context: FlatMenuContext) {
  provide(FLAT_MENU_KEY, context)
}

export function useFlatMenu(): FlatMenuContext | null {
  return inject(FLAT_MENU_KEY, null)
}
