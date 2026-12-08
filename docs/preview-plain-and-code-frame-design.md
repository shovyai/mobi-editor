# 排版预览「普通」模式与代码块外框：设计

日期：2026-10-06
状态：设计已与所有者逐段确认，待审阅书面稿后写实现计划。

两件互不依赖的事，分两个实现周期、两次提交。先做 A。

## A. 排版页新增「普通」预览模式

### 目标
排版页现在只有「手机」（iPhone 外壳）和「电脑」（Mac 窗口）。新增第三种「普通」：没有任何设备外壳，按正常手机宽度显示预览，并作为新用户的默认值。手机和电脑两种模式不改。

### 设计
- `previewDevice` 取值从 `desktop | mobile` 扩为 `plain | mobile | desktop`（`apps/web/src/stores/ui.ts`）。默认值改为 `plain`。
  - 已经切换过并被存下来的用户保持原值。从没切换过的用户没有存值，会落到新默认值，这是预期行为。
  - 读到未知存值时回落到 `plain`。
- `DeviceFrame.vue` 新增 `plain` 分支：不画外壳，预览放在宽 390px 的居中列里，列外是页面底色。390 是当前 iPhone 的逻辑宽度。窄屏（`bare`）行为不变，仍然铺满。
- 预览头的切换由两个按钮变为三个，顺序「普通 / 手机 / 电脑」（`CodemirrorEditor.vue`）。底栏 `Footer.vue` 里原来在手机和电脑之间切换的按钮改为三者循环，提示文字跟着改。
- 导出长图（`stores/export.ts`）：`plain` 和 `mobile` 一样按手机宽度处理，`desktop` 保持 860。
- 写页的原文预览不受影响。

### 不做
- 不改手机、电脑两种外壳的样子。
- 不加 iMac 外壳（所有者决定电脑样式不动）。
- 不加可调宽度。

## B. 代码块外框（Mac / GitHub，颜色可选白色、黑色、跟随主题）

### 目标
样式面板里选一个全局的代码块外框，覆盖任何主题的代码块外观，主题其余部分不变。外框颜色可选白色、黑色或跟随主题。

### 设计
- 新增设置 `codeBlockFrame: theme | mac | github`，默认 `theme`（跟随主题，线上现有效果完全不变）。`codeBlockFrame` 进入渲染器选项；两个设置都进入样式面板的「是否需要重渲染」判断、预设和「恢复默认」。
- 外框颜色新增设置 `codeBlockTone: theme | light | dark`（样式面板里显示为「跟随主题 / 白色 / 黑色」），默认 `theme`。只在 `codeBlockFrame != theme` 时生效。
  - `theme`：代码底色和配色沿用现有机制，即当前高亮主题（`codeBlockTheme` 下拉）。
  - `light` / `dark`：按外框取一套高亮主题，**不改写 `codeBlockTheme`**，切回「跟随主题」时用户原来的选择还在。
    - GitHub 外框：白色 = `github`，黑色 = `github-dark`
    - Mac 外框：白色 = `atom-one-light`，黑色 = `atom-one-dark`
  - 实际生效的高亮主题 = `tone == theme ? codeBlockTheme : 外框对应的那一套`，由 `updateCodeTheme` 使用。
- 外框的底色和字色沿用现有机制：高亮主题通过 `#output .hljs.code__pre` 注入，用户在主题设计器里设置的代码底色继续优先。
- 外框负责边框、圆角、顶栏，覆盖主题自带的代码块边框、圆角和阴影。
  - Mac：圆角约 10px，顶栏左侧三色圆点，右侧语言名。
  - GitHub：圆角约 6px，1px 边框，顶栏只有语言名。
  - 顶栏和边框用半透明中性色（约 `rgba(128,128,128,.14)` 与 `.25`），在任何底色上都成立，所以渲染器只需要知道外框种类，不需要知道颜色。
  - 语言名仍受「显示代码语言」开关控制；Mac 的圆点不受该开关控制。
- 实现形态（公众号粘贴安全）：渲染器 `code` 方法在 `frame != theme` 时输出带内联样式的 `section` 和 `span`，不用伪元素、不用 SVG。圆点用 `inline-block` 小圆 `span`，语言名用 `float:right`，不依赖 flex。
- 内边距：代码区的 12px / 14px 内边距放在 `<code>` 里的块级 `section.code__body` 上，不放在 `<code>` 自己身上。复制到公众号时管线会把 `<code>` 转成 `display: contents`，没有盒子，加在它上面的内边距会丢。冷门语言后加载高亮时（`highlightCodeBlock`）同样包回这一层。
- 与行号共存：行号布局在 `<code>` 内部，顶栏在 `<code>` 外面、`<pre>` 里面，互不影响。
- 写页原文预览：`toPlainPreviewHtml`（`apps/web/src/utils/plain-preview.ts`）去掉外框顶栏，原文预览不显示外框。

### 测试要改的地方
`tests/code-block-header.test.ts` 里「不再输出 macOS 三色圆点」那条，原意是不要旧的写死 SVG 圆点。改为：`theme` 外框下没有圆点，`mac` 外框下有，且仍然不输出 `<ellipse`、`viewBox="0 0 450 130"` 这类旧 SVG。

## 实现中顺带修的两个既有问题

做外框时发现，两个都是原来就有的，不修的话外框在真实界面里看不到或看不清：

1. **样式面板的开关在进过排版页后失效。** `marked` 是全局单例，每次 `initRenderer` 都会把自己的渲染函数注册进去，最后注册的生效；主题缩略图（`theme-sample.ts`）会再建一个实例，之后主渲染器 `reset` 改的选项不再被用到。修法：所有实例共用同一份选项对象（`renderer-impl.ts` 的 `sharedOpts`）。
2. **行号布局里的文字颜色和字体被主题盖掉。** 主题的 `#output section` 会把 section 的颜色、字体、字号改成正文的，深色代码块里文字变近黑色、等宽字体也丢了。修法：行号布局的各层 section 明确 `color/font-family/font-size: inherit`。

## 风险与验证

| 风险 | 验证 |
|---|---|
| 顶栏和圆点粘贴到公众号后丢失或错位 | 复用现有 `wechat-copy-compat`、`theme-wechat-pastable` 等测试，并补一条带外框代码块的断言；真机粘贴由所有者最后确认 |
| 25 套主题的代码块 CSS 与外框冲突（边框、阴影、`!important`） | 至少在编辑黑白（硬阴影）、终端、深色主题各截图一次，浅深各一 |
| 公众号复制路径里的样式快照（`snapshotCodeBlockStyles`）漏掉新增的顶栏元素 | 扩展快照覆盖顶栏，测试钉住 |
| 预览模式默认值变化影响老用户 | 单元测试覆盖：有存值保持、无存值为 `plain`、未知存值回落 |

验证命令按项目规则：`pnpm test`、`pnpm lint`（0 error）、`pnpm type-check`、`VITE_APP_BASE_PATH=/ pnpm build:web`，再用浏览器实际看一遍。改功能按 TDD，先写失败的测试。

## 交付顺序
1. A：普通预览模式。独立提交。
2. B：代码块外框。独立提交。
3. 部署需要所有者逐次同意。
