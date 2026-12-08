const animate = require(`tailwindcss-animate`)

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: [`class`],
  safelist: [`dark`],
  prefix: ``,
  experimental: {
    optimizeUniversalDefaults: true,
  },

  content: [
    `./src/**/*.{ts,tsx,vue}`,
    `../../packages/shared/src/**/*.{ts,tsx,vue}`,
  ],

  theme: {
    extend: {
      colors: {
        mobi: {
          [`bg`]: `var(--mobi-bg)`,
          [`surface`]: `var(--mobi-surface)`,
          [`surface-raised`]: `var(--mobi-surface-raised)`,
          [`surface-sunken`]: `var(--mobi-surface-sunken)`,
          [`desk`]: `var(--mobi-desk)`,
          [`field`]: `var(--mobi-field)`,
          [`paper`]: `var(--mobi-paper)`,
          [`text`]: `var(--mobi-text)`,
          [`t2`]: `var(--mobi-text-secondary)`,
          [`t3`]: `var(--mobi-text-tertiary)`,
          [`disabled`]: `var(--mobi-text-disabled)`,
          [`on-primary`]: `var(--mobi-text-on-primary)`,
          [`on-ink`]: `var(--mobi-text-on-ink)`,
          [`line`]: `var(--mobi-line)`,
          [`line-strong`]: `var(--mobi-line-strong)`,
          [`press`]: `var(--mobi-fill-press)`,
          [`selected`]: `var(--mobi-fill-selected)`,
          [`scrim`]: `var(--mobi-scrim)`,
          [`primary`]: `var(--mobi-primary)`,
          [`primary-fill`]: `var(--mobi-primary-fill)`,
          [`primary-text`]: `var(--mobi-primary-text)`,
          [`primary-press`]: `var(--mobi-primary-press)`,
          [`primary-soft`]: `var(--mobi-primary-soft)`,
          [`primary-selection`]: `var(--mobi-primary-selection)`,
          [`focus-ring`]: `var(--mobi-focus-ring)`,
          [`ink`]: `var(--mobi-ink-solid)`,
          [`ink-950`]: `var(--mobi-ink-950)`,
          [`brand-mark`]: `var(--mobi-brand-mark)`,
          [`danger`]: `var(--mobi-danger)`,
          [`danger-soft`]: `var(--mobi-danger-soft)`,
          [`caution`]: `var(--mobi-caution)`,
          [`caution-soft`]: `var(--mobi-caution-soft)`,
          [`ok`]: `var(--mobi-ok)`,
          [`ok-soft`]: `var(--mobi-ok-soft)`,
          [`ok-fill`]: `var(--mobi-ok-fill)`,
          [`info`]: `var(--mobi-info)`,
          [`info-soft`]: `var(--mobi-info-soft)`,
          [`gold`]: `var(--mobi-pro-gold)`,
          [`tint-mint`]: `var(--mobi-tint-mint)`,
          [`tint-mint-ink`]: `var(--mobi-tint-mint-ink)`,
          [`tint-butter`]: `var(--mobi-tint-butter)`,
          [`tint-butter-ink`]: `var(--mobi-tint-butter-ink)`,
          [`tint-peri`]: `var(--mobi-tint-peri)`,
          [`tint-peri-ink`]: `var(--mobi-tint-peri-ink)`,
          [`tint-blush`]: `var(--mobi-tint-blush)`,
          [`tint-blush-ink`]: `var(--mobi-tint-blush-ink)`,
          [`tint-sand`]: `var(--mobi-tint-sand)`,
          [`tint-sand-ink`]: `var(--mobi-tint-sand-ink)`,
        },
        border: `hsl(var(--border))`,
        input: `hsl(var(--input))`,
        ring: `hsl(var(--ring))`,
        background: `hsl(var(--background))`,
        foreground: `hsl(var(--foreground))`,
        primary: {
          DEFAULT: `hsl(var(--primary))`,
          foreground: `hsl(var(--primary-foreground))`,
        },
        secondary: {
          DEFAULT: `hsl(var(--secondary))`,
          foreground: `hsl(var(--secondary-foreground))`,
        },
        destructive: {
          DEFAULT: `hsl(var(--destructive))`,
          foreground: `hsl(var(--destructive-foreground))`,
        },
        muted: {
          DEFAULT: `hsl(var(--muted))`,
          foreground: `hsl(var(--muted-foreground))`,
        },
        accent: {
          DEFAULT: `hsl(var(--accent))`,
          foreground: `hsl(var(--accent-foreground))`,
        },
        popover: {
          DEFAULT: `hsl(var(--popover))`,
          foreground: `hsl(var(--popover-foreground))`,
        },
        card: {
          DEFAULT: `hsl(var(--card))`,
          foreground: `hsl(var(--card-foreground))`,
        },
      },
      /*
       * --radius 是 0.5rem（8px），所以：
       * rounded-md = 6px，rounded-lg = 8px，rounded-xl = 12px。
       * rounded-2xl / rounded-3xl 不覆盖，用 Tailwind 默认 16px / 24px。
       */
      borderRadius: {
        xl: `calc(var(--radius) + 4px)`,
        lg: `var(--radius)`,
        md: `calc(var(--radius) - 2px)`,
        sm: `calc(var(--radius) - 4px)`,
        // 新三档：浮起的面板 24 / 卡片 16 / 输入框与小按钮 12，主按钮和胶囊用 rounded-full
        panel: `var(--mobi-radius-panel)`,
        card: `var(--mobi-radius-card)`,
        ctl: `var(--mobi-radius-ctl)`,
      },
      fontFamily: {
        'serif-cn': [`var(--mobi-font-title)`],
      },
      /*
       * 界面字号七档（令牌在 tokens.css，rem）。覆盖 Tailwind 默认的 xs 到 3xl，
       * 所以 text-base 是 15px（md）。12px（text-xs）只给计数、快捷键、标注。
       */
      fontSize: {
        'xs': [`var(--mobi-fs-xs)`, { lineHeight: `1rem` }],
        'sm': [`var(--mobi-fs-sm)`, { lineHeight: `1.25rem` }],
        'base': [`var(--mobi-fs-md)`, { lineHeight: `1.5rem` }],
        'lg': [`var(--mobi-fs-lg)`, { lineHeight: `1.625rem` }],
        'xl': [`var(--mobi-fs-xl)`, { lineHeight: `1.75rem` }],
        '2xl': [`var(--mobi-fs-2xl)`, { lineHeight: `2.125rem` }],
        '3xl': [`var(--mobi-fs-3xl)`, { lineHeight: `2.75rem` }],
        'mobi-display': [`var(--mobi-fs-3xl)`, { lineHeight: `2.75rem` }],
        'mobi-page': [`var(--mobi-fs-2xl)`, { lineHeight: `2.125rem` }],
        'mobi-title': [`var(--mobi-fs-lg)`, { lineHeight: `1.5rem` }],
        'mobi-editor': [`var(--mobi-fs-md)`, { lineHeight: `1.875rem` }],
      },
      // duration-fast / ease-standard 等：指向 assets/motion.css，禁止再写 duration-150、ease-out（见 scripts/lint-ui-tokens.mjs）
      // DEFAULT 也指向令牌：tailwindcss-animate 的 animate-in / animate-out 取 transitionDuration.DEFAULT 当默认时长
      transitionDuration: {
        DEFAULT: `var(--mobi-dur-fast)`,
        instant: `var(--mobi-dur-instant)`,
        fast: `var(--mobi-dur-fast)`,
        base: `var(--mobi-dur-base)`,
        exit: `var(--mobi-dur-exit)`,
        emphasis: `var(--mobi-dur-emphasis)`,
      },
      transitionTimingFunction: {
        DEFAULT: `var(--mobi-ease-standard)`,
        standard: `var(--mobi-ease-standard)`,
        emphasis: `var(--mobi-ease-emphasis)`,
        exit: `var(--mobi-ease-exit)`,
        seal: `var(--mobi-ease-seal)`,
      },
      boxShadow: {
        'mobi-float': `var(--mobi-elev-3)`,
        'mobi-overlay': `var(--mobi-elev-4)`,
        'mobi-paper': `var(--mobi-elev-2)`,
        'mobi-ambient': `var(--mobi-elev-ambient)`,
        'mobi-soft': `var(--mobi-elev-soft)`,
      },
      keyframes: {
        'accordion-down': {
          from: { height: 0 },
          to: { height: `var(--reka-accordion-content-height)` },
        },
        'accordion-up': {
          from: { height: `var(--reka-accordion-content-height)` },
          to: { height: 0 },
        },
        'collapsible-down': {
          from: { height: 0 },
          to: { height: `var(--reka-collapsible-content-height)` },
        },
        'collapsible-up': {
          from: { height: `var(--reka-collapsible-content-height)` },
          to: { height: 0 },
        },
      },
      animation: {
        'accordion-down': `accordion-down 0.2s ease-out`,
        'accordion-up': `accordion-up 0.2s ease-out`,
        'collapsible-down': `collapsible-down 0.2s ease-in-out`,
        'collapsible-up': `collapsible-up 0.2s ease-in-out`,
      },
    },
  },
  plugins: [animate],
}
