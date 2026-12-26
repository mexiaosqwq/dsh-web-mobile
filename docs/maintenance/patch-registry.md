# 补丁登记表（patch registry）

每个补丁必须在源码里用 @patch 块自报 for / why / until / test 四要素。

<!-- BEGIN:generated -->

共 34 条。此表由 `node scripts/patch-registry-check.mjs --write` 生成，
手改无效 —— 检查器会把不一致判为 fatal。

| id | 位置 | 适配对象（for） | 到期条件（until） | 测试（test） |
| --- | --- | --- | --- | --- |
| `agent-preset-bottom-sheet` | src/client/styles/compat.css.ts:244 | dsh-client-ui-agent-preset 0.3.0-rc.4 的模式选择菜单（[role="menu"] 内含 _5cW4aa_item） | 宿主为预设菜单提供窄屏底部弹层形态或紧凑最大高度——届时删本块 | `tests/agent-preset-menu-anchor.test.ts` |
| `ask-question-card-phone` | src/client/styles/layout.css.ts:1524 | dsh-client-ui-user-questions 的 QuestionComposer.module.css（哈希前缀 Mbwy4a_：_frame / _card / _body / _header / _headerActions / _title 等）与其宿主 composerSeat | 宿主把 Mbwy4a_body 的 overflow-x 钉成 hidden/clip 并给五族文本补换行、或卡片自带「展开」形态与键盘感知定高 —— 届时整节删除 | `tests/question-fullscreen.test.ts` |
| `chat-jump-native-tail-parking` | src/client/styles/base.css.ts:610 | dsh-client-ui-chat 的独立回底圆钮 button[class*="_toBottom"] | 宿主提供可复用的回底入口或四键不再代理此动作。 | `tests/chat-jump.test.ts` |
| `composer-seat-above-header` | src/client/styles/layout.css.ts:1140 | dsh-client-ui-conversation 0.2.1 的 composer 座位（[class*="_composerSeat"]，position:sticky; bottom:0）+ 本插件顶栏规则（header.wSkVaW_header 的 z-index:10 与不透明底） | 宿主把 composer 做成独立浮层（座位自带高于顶栏的层叠层）或提供座位/顶栏之间的层叠契约 —— 届时整块删除 | `tests/composer-clearance.test.ts` |
| `drawer-own-dialog-not-a-modal` | src/client/platform/frame.ts:77 | dsh-client-ui-sidebar 0.2.2-rc.1 的 SidebarRoot（抽屉态、展开时在 _sidebarCol 内渲染 role=dialog + aria-modal=true + data-shortcut-modal=sidebar） | 宿主不再把抽屉渲染成 aria-modal 对话框，或给「外来模态」提供独立标记（届时可退回单次查询） | `tests/sidebar-swipe.test.ts` |
| `drawer-quick-settings-chip-guard` | src/client/styles/base.css.ts:191 | dsh-client-ui-primitives 的 ConnectionIndicator（connecting/disconnected 渲染 button[data-phase]，recovered 渲染 div[role="status"]）与账户 launcher 同处 settingsArea 的 triggerRow | 宿主给该行提供独立的次要动作位，或连接条不再占用行宽——届时删本块 | `tests/drawer-quick-settings.test.ts` |
| `drawer-quick-settings-menu-entry` | src/client/styles/base.css.ts:202 | dsh-client-ui-settings-account 的 AccountMenu items 数组（settings / contact / signout|signin）与 dsh-client-ui-primitives 的 Menu 列表结构（role=menu > div[role=presentation] > div > button[role=menuitem]） | 宿主给 settings.launcher 提供独立动作位，或账户菜单自己把设置项拆出去——届时删本块 | `tests/drawer-quick-settings.test.ts` |
| `fullscreen-panel-sheet` | src/client/styles/layout.css.ts:107 | dsh-client-ui-sidebar-right 0.2.x 的 [data-sidebar-right-panel="fullscreen"]（0.2.0 起面板本体不再自带 z-index） | 上游把 z-index 还给面板本体，或给全屏面板一个不依赖 z 的层叠接缝——届时本块删除 | `tests/fullscreen-panel-sheet.test.ts` |
| `header-session-panel-seat` | src/client/styles/layout.css.ts:844 | dsh-client-ui-session-panel 的 SessionPanelToggle（conversation.session.header.utilities 槽里的 [data-session-panel-toggle]，0.2.3-alpha.1 起） | 宿主给 Session panel 提供手机档的独立座位，或把 utilities 槽拆出单一动作位——届时删本块 | `tests/a2-header-gating.test.ts` |
| `hero-forge-worktree-row` | src/client/styles/layout.css.ts:455 | @deepseek-ai/dsh-experimental-client-ui-forge 的 WorktreeToggle（heroOptions 槽内的 [data-forge-worktree]） | forge 自己给出窄屏横排形态，或宿主把 heroOptions 挪出 heroWorkspaceRow，届时删本块 | `tests/css-rules.test.ts` |
| `home-whale-canvas-filter-mobile` | src/client/styles/compat.css.ts:437 | dsh-client-ui-brand-official 0.3.0-rc.4 的 home-whale 全屏背景画布（PixelWhale.module.css 的 canvas.q08b7a_canvas，filter: grayscale(1)） | 上游给该画布提供无滤镜的移动端形态，或不再对 canvas 应用 filter —— 届时删本块 | `tests/css-rules.test.ts` |
| `image-lightbox-fullbleed` | src/client/styles/layout.css.ts:1255 | dsh-client-ui-primitives ImageLightbox（role=dialog + aria-modal=true，stage 末孩子是关闭按钮） | 宿主给灯箱提供独立的 data-* 标记或自带移动端铺满形态，届时删本块 | `tests/css-rules.test.ts` |
| `ios-webkit-focus-zoom-floor` | src/client/styles/misc.css.ts:68 | iOS WebKit / Safari 对小于 16px 文本输入域（含 Lexical contenteditable / input-mirror / input-backdrop）的聚焦自动放大行为 | iOS WebKit 不再对小于 16px 输入框聚焦放大，或宿主所有文本输入域默认 >=16px——届时删本块 | `tests/ios-zoom-guard.test.ts` |
| `md-table-wide-mobile-scroll` | src/client/styles/compat.css.ts:358 | dsh-client-ui-chat 的 .md-table-wide Markdown 宽表格容器 | 宿主自带窄屏宽表横向滚动与单元格下限——届时删本块 | `tests/md-table-wide-range.test.ts` |
| `mobile-chrome-user-select-clamp` | src/client/styles/misc.css.ts:85 | 移动端 AppFrame 顶栏 / 抽屉 / 输入区外框的拖选越界（conversation.header / _sidebarCol / data-composer-card） | 宿主为消息流之外的壳层元素自行关闭 user-select，或浏览器选区边界不再跨进顶栏 chrome——届时删本块 | `tests/text-selection-scope.test.ts` |
| `plugin-manager-card-tap-z` | src/client/styles/layout.css.ts:1361 | dsh-client-ui-plugin-manager 的包卡片 / 行式条目 / item 卡（_cardOpen::after / _rowOpen::after） | 宿主给卡片覆盖层补齐高于描述盒子的 z-index，或整卡本身就是可点控件——届时删本块 | `tests/css-rules.test.ts` |
| `plugin-page-head-intro-follows-title` | src/client/styles/layout.css.ts:1389 | dsh-client-ui-plugin-manager 的滚动联动页首（[data-plugin-bar][data-natural] 内的 title / intro / toolbar，0.3.0-rc.4） | 宿主把 title 与 intro 作为同一组移动（或提供不滚动的页首形态）——届时整块删除 | `tests/css-rules.test.ts` |
| `plugin-panel-subpage-back` | src/client/effects/panel-exit.ts:106 | 0.1.6-alpha.2 宿主的插件管理页子页：列表「更多」头的 button class 含 _moreBack，三种详情根（data-plugin-detail / data-plugin-item-detail / data-plugin-row-detail）里的 crumb button class 含 _crumb | 宿主把面板子页的返回暴露成 ctx.layout / panel 服务上的公开动作，或子页自己进 history | `tests/panel-exit-animation.test.ts` |
| `preset-invisible-capsule` | src/client/styles/layout.css.ts:1063 | 宿主 SVAs4q_label 智能体预设 chip 的外包裹层 | 宿主给预设 chip 自身加上左右内边距（本外壳与 margin 一并删） | `tests/a2-header-gating.test.ts` |
| `question-card-single-scroll` | src/client/styles/layout.css.ts:1582 | dsh-client-ui-user-questions 的 QuestionComposer（Mbwy4a_card > header + body + footer； | 宿主让 header 参与滚动或自己给长问题限高 | `tests/question-fullscreen.test.ts` |
| `right-panel-dock-layer-band` | src/client/styles/base.css.ts:392 | dsh-client-ui-sidebar-right 的全屏侧栏面板（--dsh-dockkit-dock-layer: 40） | 宿主统一 dockkit 与 overlayLayer/插槽层叠带，或为全屏面板暴露独立返回接缝——届时删本块 | `tests/overlay-layer-band.test.ts` |
| `session-inspector-disclosure-size` | src/client/styles/compat.css.ts:384 | @deepseek-ai/dsh-experimental-session-inspector 0.2.1-rc.2（CSS 模块哈希前缀 GTtnTq） | 宿主把 GTtnTq_disclosure 提到 ≥24px，或换成可缩放图标并自带内边距 | `tests/css-rules.test.ts` |
| `session-inspector-sticky-flicker` | src/client/styles/compat.css.ts:408 | @deepseek-ai/dsh-experimental-session-inspector 0.2.1-rc.2（GTtnTq_table / GTtnTq_sticky） | 宿主把表格改成 border-collapse:separate，或不再用 sticky <tr> 表达祖先上下文 | `tests/css-rules.test.ts` |
| `settings-overlay-above-drawer` | src/client/styles/base.css.ts:361 | dsh-client-ui-settings-general 0.3.0-rc.4 的 SettingsRoot（body 直挂 [role="presentation"] > [data-shortcut-modal="settings"]，z-index:1000） | 宿主提供弹层层叠契约或把设置覆盖层放到抽屉带之上——届时删本块 | `tests/overlay-layer-band.test.ts` |
| `shell-grid-drawer-mask` | src/client/styles/layout.css.ts:32 | dsh-client-ui-layout 0.2.2-rc.1 的 AppFrame（三列显式 grid-area + 原生 drawerMask 作为首个子元素） | 宿主给移动壳提供独立的列轨道/标记，或不再在 frame 里插入首个子元素遮罩 | `tests/css-rules.test.ts` |
| `statistics-table-mobile-width` | src/client/styles/compat.css.ts:425 | @deepseek-ai/dsh-experimental-client-ui-stats 0.2.2-rc.1（OiOZ0a_table，11 列固定百分比） | 宿主统计表自带窄屏最小宽度或响应式列布局，届时删除本块 | `tests/css-rules.test.ts` |
| `text-shimmer-decoration-off` | src/client/styles/layout.css.ts:1690 | dsh-client-ui-primitives 0.3.0-rc.4 的 TextShimmer 活动态装饰层（[data-shimmer] 内的 [class*="_decoration"]） | 宿主遮罩在当前 GeckoView 正常渲染且实测无重影（或宿主提供移动端降级）——届时删本块 | `tests/css-rules.test.ts` |
| `third-party-model-seat-reanchor` | src/client/styles/layout.css.ts:655 | @hytime/dsh-thinking-effort（data-seat-root / data-seat-panel / data-seat-model-menu） | @hytime/dsh-thinking-effort 自带窄屏/横屏/软键盘视口适配且不再写内联 left——届时删本块 | `tests/third-party-model-seat.test.ts` |
| `wallpaper-drawer-fill` | src/client/styles/layout.css.ts:62 | deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-specific-sidebar-fill 置为 transparent） | 上游提供不透明的面板填充接缝，或不再把 --dsw-specific-sidebar-fill 置空——届时本块删除 | `tests/wallpaper-surface-fill.test.ts` |
| `wallpaper-header-fill` | src/client/styles/layout.css.ts:762 | deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-alias-bg-base 置为 transparent） | 上游提供不透明的面板填充接缝，或不再把 --dsw-alias-bg-base 置空——届时本块删除 | `tests/wallpaper-surface-fill.test.ts` |
| `wallpaper-panel-fill` | src/client/styles/layout.css.ts:118 | deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-alias-bg-base 置为 transparent）+ 0.2.x 全屏右侧栏面板 | 上游给全屏面板提供不透明的填充接缝，或不再把 --dsw-alias-bg-base 置空——届时本块删除 | `tests/wallpaper-surface-fill.test.ts` |
| `wide-touch-session-shortcuts` | src/client/styles/misc.css.ts:167 | dsh-client-ui-workspace 的会话行 _rowActions 与归档 / 置顶快捷按钮 | 宿主自带触屏快捷按钮收起规则，或会话行提供独立的操作区布局契约，届时删本块 | `tests/dsha-session-interaction.test.ts` |
| `xdpool-credit-label-and-composer-placeholder` | src/client/styles/layout.css.ts:703 | dsh-xdpool 注入 composer trailing 的 CreditDot 积分文字标签、本会话归属提示两行小字，与宿主 composer 的空输入占位提示 | xdpool 的 CreditDot 在窄屏自带收起态（或宿主把这些文字移进可收缩车道）——届时删本块 | `tests/third-party-model-seat.test.ts` |
| `zen-remote-header-yield` | src/client/styles/layout.css.ts:1668 | dsh-zen-remote 2.2.5 的手机档 header reflow（headerActions 里注入 [data-mobile-nav="header-back"]，titleRow 改成 92px/1fr/92px 三栏，titleCluster 靠 display:contents 变成直系 grid 项） | dsh-zen-remote 不再重排 header，或它改为不依赖 display:contents 的稳定槽位，届时删本块 | `tests/a2-header-gating.test.ts` |

`why`（为何不能用正规写法）逐条写在源码的 @patch 块里 —— 它必须贴着代码，
因为读代码的人不会先来翻这张表。

<!-- END:generated -->

<!-- BEGIN:inventory -->

### 存量盘点（未自报的历史补丁）

下表由 `--write` 生成。**它不是待办清单，也不是许可** —— 是"这堆东西有多大"的机械读数：
存量补丁不可能一次清完（会动到刚在真机验收过的几何），但**可以不再无声增长**。
按代际分批收编时，看的就是这几列数字有没有往下走。

| 模块 | `!important` | 哈希子串选择器 | `:has(` |
| --- | --- | --- | --- |
| `src/client/styles/layout.css.ts` | 453 | 288 | 17 |
| `src/client/styles/compat.css.ts` | 165 | 22 | 0 |
| `src/client/styles/misc.css.ts` | 80 | 36 | 1 |
| `src/client/styles/base.css.ts` | 26 | 8 | 7 |
| `src/client/effects/stats-line.ts` | 1 | 8 | 0 |
| `src/client/debug.ts` | 0 | 5 | 0 |
| `src/client/effects/chat-jump.ts` | 0 | 1 | 0 |
| `src/client/effects/composer-clearance.ts` | 0 | 3 | 1 |
| `src/client/effects/composer-plus-toggle.ts` | 0 | 1 | 0 |
| `src/client/effects/drawer-close.ts` | 0 | 10 | 0 |
| `src/client/effects/drawer-jank-bypass.ts` | 0 | 5 | 5 |
| `src/client/effects/drawer-layer.ts` | 0 | 1 | 3 |
| `src/client/effects/drawer-motion.ts` | 0 | 1 | 0 |
| `src/client/effects/drawer-prewarm.ts` | 0 | 1 | 0 |
| `src/client/effects/drawer-quick-settings.ts` | 0 | 2 | 0 |
| `src/client/effects/drawer-session-log.ts` | 0 | 4 | 0 |
| `src/client/effects/focus-gesture-guard.ts` | 0 | 1 | 0 |
| `src/client/effects/gesture-toggle.ts` | 0 | 3 | 0 |
| `src/client/effects/has-gate-markers.ts` | 0 | 18 | 4 |
| `src/client/effects/header-metrics.ts` | 0 | 0 | 1 |
| `src/client/effects/panel-exit.ts` | 0 | 11 | 1 |
| `src/client/effects/phone-chrome.ts` | 0 | 4 | 0 |
| `src/client/effects/plugin-card-tap.ts` | 0 | 2 | 0 |
| `src/client/effects/plugin-header-intro.ts` | 0 | 0 | 1 |
| `src/client/effects/question-fullscreen.ts` | 0 | 8 | 0 |
| `src/client/effects/session-menu.ts` | 0 | 6 | 0 |
| `src/client/effects/sidebar-swipe.ts` | 0 | 1 | 0 |
| `src/client/platform/composer-anchor.ts` | 0 | 1 | 0 |
| `src/client/platform/frame.ts` | 0 | 1 | 0 |
| **合计** | **725** | **452** | **41** |

<!-- END:inventory -->
