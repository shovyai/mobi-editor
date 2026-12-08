import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

/*
 * outline 只留一道 hairline，hover 时加深描边并轻微上墨，而不是整块铺灰——
 * 铺灰是组件库的标志性手势，一眼就能认出来。朱砂只留给主按钮，全局唯一的高饱和。
 */
export const buttonVariants = cva(
  `inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-[background-color,border-color,color,transform] duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50`,
  {
    variants: {
      variant: {
        default: `bg-mobi-primary-fill text-mobi-on-primary hover:bg-mobi-primary-press active:translate-y-px motion-reduce:active:translate-y-0`,
        ink: `bg-mobi-ink text-mobi-on-ink hover:opacity-90 active:translate-y-px motion-reduce:active:translate-y-0`,
        destructive:
          `bg-destructive text-destructive-foreground hover:bg-destructive/88`,
        outline:
          `border border-mobi-line-strong bg-transparent hover:bg-mobi-press`,
        secondary:
          `bg-secondary text-secondary-foreground hover:bg-secondary/80`,
        ghost: `hover:bg-mobi-press`,
        link: `text-primary underline-offset-4 hover:underline`,
      },
      // 三档：sm 32 给面板内次要操作，md 40 是默认，lg 48 给手机主按钮和发布页「复制」。
      // 不再在按钮上另写 h-N；方形图标按钮用 icon（40）/ icon-sm（32）。
      size: {
        'sm': `h-8 rounded-md px-3`,
        'md': `h-10 rounded-md px-4`,
        'lg': `h-12 rounded-md px-5 text-base`,
        'icon': `h-10 w-10`,
        'icon-sm': `h-8 w-8`,
      },
    },
    defaultVariants: {
      variant: `default`,
      size: `md`,
    },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
