# effects/ · 效果模块背景

改动 `src/client/effects/` 下任意文件时本文件会自动进入上下文；改别的目录时它不出现。
每个模块的背景与根因写在**该文件自己的文档块**里（45/47 有，位置在 imports 之后的导出上方），
这里补的是跨模块共享的形状约束与源码里没写下的细节。

## 分层与依赖

依赖方向 `index.tsx → effects → platform → core`。`effects/` 不许为基础设施 import 另一个
effect；`components/` 只用 `platform/` + `core/`。`tests/architecture.test.ts` 强制（运行时环、
层方向、`core/` DOM 纯净、行预算、模块级状态、entry inline 查询），台账只许缩不许涨。

## 跨模块形状约束（踩过的坑，改前必读）

- **`viewport-meta.ts` 禁止改成 installer**：它导出三个**返回 disposer 的普通函数**
  （`preserveViewportMeta()` / `syncStableViewportHeight()` / `applyIosMarker()`），由
  phone-chrome 里**唯一那个** status-bar effect 按顺序武装并逐位合成清理。改成各自
  `installMobileEffect` 会让外层每次重新武装都往 ctx 上再注册三个收不到的子 effect
  （实测孤例，非本仓范式）。
- **武装顺序是行为**：viewport meta → iOS 标记 → 稳定视口高度。meta 所有权会改视口，而稳定
  视口高度读 `window.innerHeight`，所以「先认领 meta、最后读高度」才是原行为。
- **`panel-exit.ts` 退场是先动画后提交**：挂 `data-mobile-panel-leaving` → CSS
  `dsh-web-mobile-panel-out`（220ms）→ `animationend` 之后才 `selectPanel()`。先提交会让宿主
  在同一次 commit 卸载面板，动画落在 0×0 空槽上。
- **`panel-exit.ts` 的 history 条目必须「提前备」**：这个 WebView 会丢掉与同文档遍历同一任务
  里发出的 `pushState`（popstate 内 / 紧随 rAF / 再晚一拍的 setTimeout 都实测丢过）。所以面板
  根页一条、每下一层子页再预推一条、每个打开的宿主弹层 / 菜单 / 抽屉（含插件自己的 delete / file-picker dialog）也各预推一条；
  `popstate` 只消费已有条目、绝不补。条目按统一计数（`armed` / `target` / `pending`）账，不按层类分别计数：
  抽屉关闭同时面板打开只转移已有条目，避免一 push 一 pop 竞争。宿主弹层统一派发 Escape 走它们自己的关闭路径
  （`useModalLayer` / 菜单 / 抽屉 Escape 守卫），`drawer-close` 让位给打开中的菜单，一次返回不会连关抽屉。
- **`composer-file-picker.ts` 定位必须重锚定**：点回形针会让软键盘收起、布局整体下移一个键盘
  高，只在打开时算一次坐标的 `position:fixed` 浮层会停在会话中部。视口一变（`resize` /
  `orientationchange` / `visualViewport` 的 `resize`+`scroll`）就要重算。

## 模块索引

背景与根因见各文件自己的文档块；此处只记一句话定位与易踩点。

- `phone-chrome.ts` — status bar/theme-color + frame-marker 任务 + 首帧收起侧栏（viewport/iOS 高度→`viewport-meta.ts`，reconciler 实例与任务注册→`reconciler-adapter.ts` / `index.tsx`）。
- `reconciler-adapter.ts` — **那一个全树 `MutationObserver`**（记录→脏键→`core.note()`）+
  任务注册面 `addReconcilerTask` + 本插件全部 reconciler 任务。改全树观察逻辑找这里，
  **不是** phone-chrome.ts。
- `drawer-close.ts` — 抽屉关闭三条监听路（Escape / 遮罩与导航目标的捕获 click / DSHA
  `dsha-session-open`）与共用的那一个 `toggleDrawer`（晚提交关闭）。打开分支（头部开关 / FAB）与手势
  arm 共用 `platform/drawer-open.ts`：先失焦文本输入（点按还等键盘收起），翻状态前调 `drawerOpening()`
  让 drawer-layer 同任务翻暗层标记（2026-11-05 drawer-jank R2/R3；2026-11-08 起暗层画在
  frame 的 `::after` 上，开屏不再插元素）。新开抽屉入口必须走它。
- `drawer-session-log.ts` — 抽屉品牌行右端的会话日志导出图标（issue #225，替代页脚胶囊）：往
  `[class*="sidebarCol"] [class*="logoRow"]` 注入 `data-mobile-nav="session-log"` 按钮，
  `scopes:['*']` 处理宿主重建，`dispose` 退订 + 移除；无当前会话置灰。
- `drawer-quick-settings.ts` — 抽屉页脚账户行右端的一键设置齿轮（2026-10-20）：宿主把设置入口并进账户
  launcher（`settings.launcher` 槽）后要两步才能开设置，齿轮往 `[class*="sidebarCol"] [class*="triggerRow"]`
  注入 `data-mobile-nav="quick-settings"`，点击复刻用户路径（点 launcher → 下一帧点菜单第一项）；
  连接条在场时由 CSS 守卫让位（该行只有 260px，见 spec）。2026-10-21 起同一 task 还给账户菜单节点打
  `data-mobile-nav-quick-menu` 让 CSS 收起菜单里的设置项（齿轮让位时摘标记，见 spec §2）。
- `header-metrics.ts` — 顶栏高度 → CSS 变量 `--mobile-nav-header-h`（`scopes:['*']`）。
- `gesture-toggle.ts` — 抽屉品牌行的手势总开关（issue #297）：往同一个 logo 行注入
  `data-mobile-nav="gesture-toggle"`（同样套 span 包装，理由同 session-log），偏好存
  localStorage `dsh-web-mobile:gestures`（只有字面 `'off'` 才算关，读不到/写不进一律当开）。
  `sidebar-swipe.ts` 的 `beginStroke` **首行**读它，关掉后点击 FAB / 顶栏 toggle 仍能开抽屉。
- `image-lightbox-zoom.ts` — 宿主原图灯箱（body 直挂 `div[role=dialog][aria-modal=true]`，stage 直接孩子是 img）
  自己的缩放层：只给 img 写 `translate3d + scale` 的 transform，pointer/gesturestart/touchmove 全部只挂灯箱
  节点（挂 document 会打红 cdp-zoom-probe A5 与 #45 契约）；缩放数学在 `core/image-zoom-core.ts`。
  灯箱的铺满覆盖与 `touch-action:none` 在 `styles/layout.css.ts` 的 `image-lightbox-fullbleed` 补丁块。
- `selection-chrome.ts` — 非折叠选区期间给 `<html>` 挂 `data-mobile-nav-selecting`，CSS 借此
  把顶栏移出命中测试。
- `drawer-markers.ts` — 合并左侧 `data-mobile-nav-drawer-open` 与右侧 `data-mobile-nav-right-open` 标记（**保留两个独立 `MutationObserver`，左侧严禁 `childList`**）。
- `sidebar-swipe.ts` — 抽屉手势（纯数学已拆至 `core/swipe-core.ts`，让位原语在 `platform/gesture-guard.ts`）。左开=8px 锁轴提前提交（80vw）；关=晚提交；右侧 Files 面板为 `80vw` 推卡右抽屉（`center` `-80vw` 推移 + `hit` 遮罩 `z:11` + `.28s easeOutCubic` 对称拖拽/动画）。参数与状态机契约见 `docs/specs/2026-08-27-sidebar-swipe-gestures.md`。
- `drawer-motion.ts` — 手机档推移抽屉。逐帧样式只写实际移动的盒子。左栏晚提交用
  `data-mobile-drawer-closing` 保持退场位置，直到宿主折叠标记落地或超时清理。开合进度不得走 frame 级继承变量。
- `drawer-prewarm.ts` — 首次空闲预热左右抽屉各一次（spec `docs/superpowers/specs/2026-11-28-drawer-prewarm-design.md`）：
  左走 `ctx.layout.toggleSidebar()`、右走注入的 `filesToggle`（与手势层同一个宿主入口），开→关一轮让宿主
  提前挂载子树；任意 `pointerdown/keydown/touchstart/wheel`（捕获期）或弹层/断点变化立刻放弃并复位。
  **不是功能**：任何一步失败静默跳过；不要为它加常驻监听或 `setInterval`。
- `composer-keyboard-guard.ts` — iOS composer 控件防重弹软键盘守卫（保持独立文件，与 `focus-gesture-guard.ts` 互补）。
- `composer-clearance.ts` — 键盘压矮的横屏（issue #245）：量「可见带 / 顶栏底 / 座位高」，座位被
  插件的 top-z 顶栏盖住时给 frame 打 `data-mobile-nav-composer-tight`，CSS 让座位压过顶栏并收起
  dock 行。纯核 `core/composer-clearance.ts`；不是键盘抬升（座位本来就贴底，被盖的是它的上半截）。
- `question-fullscreen.ts` — 提问卡（ask_user_question）的手动全屏回答（2026-10-25 owner 三报障的
  ②「键盘弹起后打字看不见字」）：往卡头 `Mbwy4a_headerActions` 注入
  `data-mobile-nav="question-expand"`，点击在 frame 上切 `data-mobile-nav-question-full`；CSS 用
  「`--dsha-mobile-visible-vh` − `--mobile-nav-header-h` − 实测 reserve」撑满「顶栏底 → composer
  顶」，缺值回落宿主 `min(60vh,520px)`。同一 effect 在 focusin/视口变化时把回答框滚回卡片 body
  （只写 `body.scrollTop`；可见盒取 body 盒 ∩ 视觉视口，不用 `scrollIntoView`）。纯核 `core/question-fullscreen.ts`；横滑收敛
  与列宽在同节 CSS 的 `ask-question-card-phone` @patch 块。
- `chat-jump.ts` — 会话侧边四键。以 `[data-conversation-scroll]` 为锚，按实际手动滚动显隐；用户行步进用
  `core/chat-jump.ts`，历史用 `SessionFace.loadOlder()`，回尾走宿主的 `button[class*="_toBottom"]`（四键
  可用时由 CSS 补丁 park 掉那颗原生圆钮）。历史一页的「请求完成 ≠ 树已 prepend」由配套的
  `chat-jump-history.ts` 守住：等 MutationObserver 看到真的插入（或用 eventSource 证明首条提问已在树上）
  才让调用方滚视口。
- `composer-plus-toggle.ts` — 「再点关闭」修补：宿主把菜单开成 `<Menu anchor={null} portal>`，触发器在 Menu 子树外，
  于是「外部 pointerdown 关闭」把自己的第二击也吃掉。
- `stats-line.ts` — 标记官方状态行；上下文环与 TPS 读数留在 React 原位，只叠占位槽（#104）。`scopes: ['*','characterData']` 不可删。
- `session-menu.ts` — `TOUCH_QUERY` 全宽度注入「删除会话」；保持观察 `document.body` 以捕获 portal `[role="menu"]`（含两步挂载）。
- `plugin-header-intro.ts` — 插件管理页滚动页首：简介跟着标题一起上移后，摘掉宿主给已
  不可见简介设的 inert（否则那行里的 info 按钮点不到）。同一形状在 layout.css.ts 的
  `plugin-page-head-intro-follows-title` 里，带 tabs 的页首不碰。
- `file-share.ts` / `attachment-mention.ts` / `plugin-card-tap.ts` / `session-row-fiber.ts` / `drawer-layer.ts`
  — 兼容与定位类，背景见各文件自己的文档块。
- `composer-paste-guard.ts` — 手机档多行粘贴只剩首行（2026-10 报障）：输入法上屏后的
  `beforeinput`/`insertText` 落进 Lexical 的 CONTROLLED_TEXT_INSERTION_COMMAND，只写第一段；真 `paste`
  事件走 PASTE_COMMAND 不吞段。本效果在捕获期把「可信 insertText + 多行 + 落在 composer 编辑面」改派成
  携带同一文本的合成 `paste`。上游讨论 #8823。
- `focus-gesture-guard.ts` — 触屏：只有手指点中文本输入面才允许 `focus()`（2026-11-05 owner
  「随便一个返回就唤起输入法」）。在移动档包 `HTMLElement/HTMLInputElement/HTMLTextAreaElement`
  的 `focus`：最近 1.2s 内真实手势落在该元素（或其祖先/后代）才放行，否则吞掉；非文本目标
  （菜单、对话框、按钮）一律不拦。与 composer-keyboard-guard 的 iOS 影子叠乘时先命中者返回。
- `composer-enter-newline.ts` — 触屏软键盘回车 = 换行（2026-11-05 owner）：宿主 KEY_ENTER_COMMAND 的
  CRITICAL 处理器把无修饰回车当发送，手机没有 Shift。本效果按 type 找回命令单例，以 addFront 优先级在宿主之前
  注册，普通回车改派 INSERT_LINE_BREAK_COMMAND；Ctrl/Cmd/Alt/Shift、组字中、候选菜单打开时放行给宿主。

## 源码未覆盖的补充背景

- **`composer-keyboard-guard.ts`** — 上游 PR **#48**（`keepFocus` 在 `mousedown` 聚焦编辑器）。
- **`focus-gesture-guard.ts`** — v4 已直接并入原快捷键模态框首次自动聚焦拦截 + `dialog.focus({ preventScroll: true })` + 双 `WeakSet` 逻辑（保留手动搜索）。

## 新增模块时

背景写进**该文件自己的文档块**（≥3 行，放 imports 之后、导出上方）或本文件，**不要写进根 `AGENTS.md`**——那边预算恒定、
装不下线性增长项。本文件是披露层（改 `src/client/effects/` 下任意文件时自动进入上下文），但它**同样会线性增长**
——能钉进源码的就钉进源码，这里只收源码装不下的。
