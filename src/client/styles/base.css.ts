// base — split from src/client/mobile.css.ts (2026-08-16), order preserved.
// Do not reorder: styles/index.ts concatenates in this exact order.

export const BASE_CSS = `
/* ---------- base control styles (rendered at any width, hidden where unused) ---------- */

[data-mobile-nav="toggle"],
[data-mobile-nav="files"] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  position: relative;
  -webkit-tap-highlight-color: transparent;
}
/* Gate :hover behind (hover: hover) so touch browsers do not stick a grey hover fill after tap. */
@media (hover: hover) {
  [data-mobile-nav="toggle"]:hover,
  [data-mobile-nav="files"]:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
}
[data-mobile-nav="toggle"]:active,
[data-mobile-nav="files"]:active {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="toggle"]::after,
[data-mobile-nav="files"]::after {
  content: '';
  position: absolute;
  inset: -8px;
}
[data-mobile-nav="toggle"]:focus-visible,
[data-mobile-nav="files"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 1px;
}

/* Drawer brand-row session-log icon (issue #225): wrapper keeps the button
   out of logoRow's direct-button set so third-party layers do not adopt it. */
[data-mobile-nav="session-log-wrap"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
}
[data-mobile-nav="session-log"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  position: relative;
  -webkit-tap-highlight-color: transparent;
}
/* 44px high hit box; -6px left toward brand button, -4px right to tile the 8px gap with gesture-toggle. */
[data-mobile-nav="session-log"]::after {
  content: '';
  position: absolute;
  inset: -8px -4px -8px -6px;
}
@media (hover: hover) {
  [data-mobile-nav="session-log"]:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
}
[data-mobile-nav="session-log"]:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="session-log"][aria-expanded="true"]:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}

/* Drawer brand-row swipe-gesture toggle (issue #297). */
[data-mobile-nav="gesture-toggle-wrap"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
}
[data-mobile-nav="gesture-toggle"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  position: relative;
  -webkit-tap-highlight-color: transparent;
}
/* 4px toward session-log so the pair tiles the 8px gap cleanly. */
[data-mobile-nav="gesture-toggle"]::after {
  content: '';
  position: absolute;
  inset: -8px -4px;
}
@media (hover: hover) {
  [data-mobile-nav="gesture-toggle"]:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
}
[data-mobile-nav="gesture-toggle"]:active {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
/* ::after is taken by the hit box, so the slash lives on ::before. */
[data-mobile-nav="gesture-toggle"][data-state="off"] > svg {
  opacity: .45;
}
[data-mobile-nav="gesture-toggle"][data-state="off"]::before {
  content: '';
  position: absolute;
  left: 3px;
  right: 3px;
  top: 50%;
  height: 1.5px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(-45deg);
  pointer-events: none;
}

/* Drawer quick-settings gear (align right edge with account launcher content). */
[data-mobile-nav="quick-settings-wrap"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  margin-right: 6px;
  position: relative;
  z-index: 1;
}
[data-mobile-nav="quick-settings"] {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  position: relative;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="quick-settings"]::after {
  content: '';
  position: absolute;
  inset: -7px;
}
@media (hover: hover) {
  [data-mobile-nav="quick-settings"]:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
}
/* Explicit pointerdown pressed markers compensate for menu mount cancelling :active. */
[class*="sidebarCol"] [class*="triggerRow"][data-mobile-nav-row-pressed] > button,
[class*="sidebarCol"] [class*="triggerRow"][data-mobile-nav-row-pressed] > * > button:not([data-mobile-nav="quick-settings"]) {
  box-shadow: inset 0 0 0 100vmax var(--dsw-alias-interactive-bg-active, color-mix(in srgb, currentColor 8%, transparent));
}
[data-mobile-nav="quick-settings"]:active,
[data-mobile-nav="quick-settings"][data-mobile-nav-quick-pressed] {
  background: var(--dsw-alias-interactive-bg-active, rgba(0, 0, 0, .1));
  transform: scale(.94);
}
[data-mobile-nav="quick-settings"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 1px;
}

/* @patch
   id: drawer-quick-settings-chip-guard
   for: dsh-client-ui-primitives 的 ConnectionIndicator（connecting/disconnected 渲染 button[data-phase]，recovered 渲染 div[role="status"]）与账户 launcher 同处 settingsArea 的 triggerRow
   why: 该行只有 260px；连接条 flex:none（中文约 136px、英文约 190px），齿轮常驻会在英文下把账户按钮挤到约 26px、头像被裁
   until: 宿主给该行提供独立的次要动作位，或连接条不再占用行宽——届时删本块
   test: tests/drawer-quick-settings.test.ts
*/
[data-mobile-nav="frame"] [class*="sidebarCol"] [class*="triggerRow"]:has(> button[data-phase], > [role="status"]) [data-mobile-nav="quick-settings-wrap"] {
  display: none !important;
}

/* @patch
   id: drawer-quick-settings-menu-entry
   for: dsh-client-ui-settings-account 的 AccountMenu items 数组（settings / contact / signout|signin）与 dsh-client-ui-primitives 的 Menu 列表结构（role=menu > div[role=presentation] > div > button[role=menuitem]）
   why: 齿轮已是设置入口，账户菜单里的设置项成重复路径；html[data-mobile-nav-quick-pending] 在 pointerdown 当帧预先收起第一项，避免菜单弹出后才塌陷跳动
   until: 宿主给 settings.launcher 提供独立动作位，或账户菜单自己把设置项拆出去——届时删本块
   test: tests/drawer-quick-settings.test.ts
*/
html[data-mobile-nav-quick-pending] [role="menu"] > [role="presentation"] > :first-child > [role="menuitem"],
[data-mobile-nav-quick-menu] > [role="presentation"] > :first-child > [role="menuitem"] {
  display: none !important;
}

/* Keep the intermediate menu unpainted while the gear click chain selects item 0. */
[data-mobile-nav-quick] [role="menu"] {
  visibility: hidden !important;
}

[data-mobile-nav="delete-confirm-title"] {
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
  color: var(--dsw-alias-text-primary, rgb(15, 17, 21));
}
[data-mobile-nav="delete-confirm-desc"] {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary, inherit);
}
[data-mobile-nav="delete-confirm-actions"] {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 2px;
}
[data-mobile-nav="delete-confirm-actions"] > button {
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 18px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: inherit;
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="delete-confirm-yes"] {
  border-color: transparent !important;
  background: var(--dsw-alias-state-error-primary, #b91c1c) !important;
  color: #ffffff !important;
}
[data-mobile-nav="delete-confirm-actions"] > button:disabled {
  opacity: .55;
  cursor: default;
}
[data-mobile-nav="delete-error"] {
  width: 100%;
  font-size: 14px;
  line-height: 20px;
  color: var(--dsw-alias-state-error-primary, #b91c1c);
}

/* Delete confirm modal: desktop keeps frosted glass, coarse tiers override below. */
[data-mobile-nav="delete-dialog-backdrop"] {
  position: fixed;
  inset: 0;
  z-index: 55;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, .4);
  animation: dsh-web-mobile-fade .2s var(--ds-ease-in-out, ease-in-out);
}
[data-mobile-nav="delete-dialog"] {
  position: static;
  width: min(420px, calc(100vw - 32px));
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 16px;
  background: rgba(248, 249, 250, .58);
  -webkit-backdrop-filter: blur(40px) saturate(1.5);
  backdrop-filter: blur(40px) saturate(1.5);
  box-shadow: rgba(0, 0, 0, .04) 0 0 0 .5px, rgba(0, 0, 0, .04) 0 3px 8px 0, rgba(0, 0, 0, .05) 0 0 20px 0;
}
@media (prefers-reduced-motion: reduce) {
  [data-mobile-nav="delete-dialog-backdrop"],
  [data-mobile-nav="file-picker"] {
    animation: none !important;
  }
}

/* ---------- composer file picker (effects/composer-file-picker.ts) ----------
   Mounted on document.body (positioned by JS relative to anchor); z raised in
   the mobile popover band below so it clears the open drawer. */
[data-mobile-nav="file-picker-backdrop"] {
  position: fixed;
  inset: 0;
  z-index: 55;
  background: transparent;
}
[data-mobile-nav="file-picker"] {
  position: fixed;
  box-sizing: border-box;
  width: max-content;
  min-width: 0;
  max-width: min(78vw, 240px);
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 5px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2, #fff);
  box-shadow: rgba(0, 0, 0, .16) 0 8px 28px, rgba(0, 0, 0, .06) 0 0 0 .5px;
  animation: dsh-web-mobile-fade .12s var(--ds-ease-in-out, ease-in-out);
}
[data-mobile-nav="file-picker-option"] {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary, currentColor);
  font: inherit;
  font-size: 14px;
  line-height: 1.3;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="file-picker-icon"] {
  flex: none;
  display: inline-flex;
  color: var(--dsw-alias-label-secondary, currentColor);
}
[data-mobile-nav="file-picker-icon"] svg {
  width: 18px;
  height: 18px;
}
[data-mobile-nav="file-picker-option"]:active {
  background: var(--dsw-alias-interactive-bg-active, rgba(127, 127, 127, .12));
}

/* ---------- popover band above the open drawer (mobile only) ----------
   Drawer column sits at z 1300 and hit/dim at 1250; raise drawer-opened menus,
   settings overlay, body modal roots, overlayLayer, and plugin pickers to 1400+. */
@media (width < 768px) and (pointer: coarse) {
  body[data-mobile-nav-drawer-open] [role="menu"] {
    z-index: 1400 !important;
  }
  /* @patch
     id: settings-overlay-above-drawer
     for: dsh-client-ui-settings-general 0.3.0-rc.4 的 SettingsRoot（body 直挂 [role="presentation"] > [data-shortcut-modal="settings"]，z-index:1000）
     why: 0.3.0 把设置覆盖层移到 body 且仅设 z-index:1000，低于抽屉列 1300 与命中层 1250，抽屉开着打开设置会被抽屉盖住
     until: 宿主提供弹层层叠契约或把设置覆盖层放到抽屉带之上——届时删本块
     test: tests/overlay-layer-band.test.ts
  */
  body[data-mobile-nav-drawer-open]
    [role="presentation"]:has(> [data-shortcut-modal="settings"]) {
    z-index: 1400 !important;
  }
  /* Raise body modal portal root while the dim/band is active (includes close slack). */
  body[data-mobile-nav-modal-band]
    > [data-mobile-nav-modal-root] {
    z-index: 1400 !important;
  }
  [data-mobile-nav="delete-dialog-backdrop"] {
    z-index: 1400 !important;
  }
  [data-mobile-nav="file-picker-backdrop"] {
    z-index: 1400 !important;
  }
  [data-mobile-nav="delete-dialog"] {
    z-index: 1401 !important;
  }
  /* Raise AppFrame overlayLayer root (host z 20) above the 1300 drawer when open.
     Body-ported bands (menus 1100, dialog root 1000) keep their own raises above. */
  body[data-mobile-nav-drawer-open]
    [data-shell-overlay] {
    z-index: 1400 !important;
  }
  /* @patch
     id: right-panel-dock-layer-band
     for: dsh-client-ui-sidebar-right 的全屏侧栏面板（--dsh-dockkit-dock-layer: 40）
     why: 全屏右栏处于 z 40，高于原生 overlayLayer（20）与本插件 FAB（21），导致面板打开时 FAB 被挡、overlay 弹层被盖在面板之下
     until: 宿主统一 dockkit 与 overlayLayer/插槽层叠带，或为全屏面板暴露独立返回接缝——届时删本块
     test: tests/overlay-layer-band.test.ts
  */
  [data-mobile-nav="frame"][data-mobile-nav-right-open] > [data-mobile-nav="fab"] {
    z-index: 55 !important;
  }
  [data-mobile-nav="frame"][data-mobile-nav-right-open]
    > [data-shell-overlay] {
    z-index: 1400 !important;
  }
}

/* ---------- touch press feedback (mobile + hover: none only) ----------
   Suppress Android WebView's blue tap highlight and paint a zero-specificity
   inset tint on :active instead (exempting the header team/lineage chips). */
@media (width < 768px) and (pointer: coarse) {
  @media (hover: none) {
    html,
    body {
      -webkit-tap-highlight-color: transparent;
    }
    :where(button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"], [role="treeitem"], a[href]) {
      transition: box-shadow .12s var(--ds-ease-in-out, ease-in-out), transform .12s var(--ds-ease-in-out, ease-in-out);
    }
    :where(button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"], [role="treeitem"], a[href]):where(:active):where(:not(:disabled, [aria-disabled="true"], [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"])) {
      transition: none;
      box-shadow: inset 0 0 0 100vmax var(--dsw-alias-interactive-bg-active, color-mix(in srgb, currentColor 8%, transparent));
    }
    :where(button:has(> svg:only-child), button[aria-label]:not(:has(> span, > div))):where(:active):where(:not(:disabled, [aria-disabled="true"])) {
      transition: none;
      transform: scale(.96);
    }
    /* Team/lineage chips already show host active indicators; skip duplicate press tint. */
    [data-team-action] > button:active,
    [data-dsha-lineage-trigger]:active {
      box-shadow: none;
      transform: none;
    }
    @media (prefers-reduced-motion: reduce) {
      :where(button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"], [role="treeitem"], a[href]) {
        transition: none;
      }
      :where(button:has(> svg:only-child), button[aria-label]:not(:has(> span, > div))):where(:active) {
        transform: none;
      }
    }
  }
}

/* Floating fallback button (hero / blank phases without a session header). */
[data-mobile-nav="fab"] {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  left: 10px;
  z-index: 21;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .12));
  border-radius: 50%;
  background: var(--dsw-alias-button-floating-fill, #ffffff);
  color: var(--dsw-alias-label-primary, inherit);
  cursor: pointer;
  box-shadow: 0 2px 12px rgba(0, 0, 0, .18);
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="fab"]::after {
  content: '';
  position: absolute;
  inset: -3px;
}
@media (hover: hover) {
  [data-mobile-nav="fab"]:hover {
    background: var(--dsw-alias-button-floating-hover, rgba(0, 0, 0, .08));
  }
}
[data-mobile-nav="fab"]:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: 2px;
}

/* Conversation jump keys (#299): slim ghost pill hugging the right edge. */
[data-mobile-nav="chat-jump"] {
  position: absolute;
  right: calc(4px + env(safe-area-inset-right, 0px));
  z-index: 21;
  display: flex;
  flex-direction: column;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 9%, transparent));
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, Canvas) 90%, transparent);
  box-shadow: 0 1px 6px color-mix(in srgb, CanvasText 7%, transparent);
  transform: translate(var(--mobile-nav-chat-jump-shift, 2px), -50%);
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transition: opacity .24s var(--ds-ease-in-out, ease-in-out), transform .24s var(--ds-ease-in-out, ease-in-out);
}
[data-mobile-nav="chat-jump"][data-mobile-nav-available] {
  visibility: visible;
}
[data-mobile-nav="chat-jump"][data-mobile-nav-available][data-mobile-nav-shown="1"] {
  --mobile-nav-chat-jump-shift: 0px;
  opacity: .76;
  transition-duration: .18s;
}
[data-mobile-nav="chat-jump"][data-mobile-nav-available][data-mobile-nav-shown="1"]:has(> button:active, > button:focus-visible, > button[data-mobile-nav-loading="1"]) {
  opacity: 1;
}
[data-mobile-nav="chat-jump"][data-mobile-nav-available][data-mobile-nav-shown="1"] > button {
  pointer-events: auto;
}
html[data-mobile-nav-selecting] [data-mobile-nav="chat-jump"],
[data-mobile-nav="frame"][data-mobile-nav-question-full] [data-mobile-nav="chat-jump"] {
  opacity: 0 !important;
  pointer-events: none !important;
}
html[data-mobile-nav-selecting] [data-mobile-nav="chat-jump"] > button,
[data-mobile-nav="frame"][data-mobile-nav-question-full] [data-mobile-nav="chat-jump"] > button {
  pointer-events: none !important;
}
[data-mobile-nav="chat-jump"] > button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 30px;
  box-sizing: border-box;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform .12s ease, background-color .14s ease, color .14s ease;
}
/* Left-side hit expansion keeps visual pill slim without fighting edge back gesture. */
[data-mobile-nav="chat-jump"] > button::after {
  content: '';
  position: absolute;
  inset: 0 -2px 0 -12px;
}
[data-mobile-nav="chat-jump"] > button:nth-child(3) {
  margin-top: 4px;
}
[data-mobile-nav="chat-jump"] > button:nth-child(3)::before {
  content: '';
  position: absolute;
  top: -2px;
  left: 4px;
  right: 4px;
  height: 1px;
  background: var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 8%, transparent));
  pointer-events: none;
}
[data-mobile-nav="chat-jump"] > button:active:not(:disabled) {
  background: var(--dsw-alias-button-floating-hover, color-mix(in srgb, CanvasText 8%, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  transform: scale(.92);
}
@keyframes dsh-mobile-chat-jump-spin {
  to { transform: rotate(360deg); }
}
[data-mobile-nav="chat-jump"] > button[data-mobile-nav-loading="1"] {
  color: var(--dsw-alias-label-primary, inherit);
}
[data-mobile-nav="chat-jump"] > button[data-mobile-nav-loading="1"] > svg {
  opacity: 0;
}
[data-mobile-nav="chat-jump"] > button[data-mobile-nav-loading="1"]::before {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  border-top-color: transparent;
  box-sizing: border-box;
  animation: dsh-mobile-chat-jump-spin .72s linear infinite;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-mobile-nav="chat-jump"] {
    transform: translateY(-50%);
    transition-property: none;
  }
  [data-mobile-nav="chat-jump"] > button {
    transition-property: none;
  }
  [data-mobile-nav="chat-jump"] > button[data-mobile-nav-loading="1"]::before {
    animation: none;
  }
}
[data-mobile-nav="chat-jump"] > button > svg {
  position: relative;
  width: 14px;
  height: 14px;
}
[data-mobile-nav="chat-jump"] > button:disabled {
  color: color-mix(in srgb, var(--dsw-alias-label-secondary, currentColor) 32%, transparent);
  cursor: default;
}
[data-mobile-nav="chat-jump"] > button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #4f6ef7);
  outline-offset: -2px;
}

@media (width < 768px) and (pointer: coarse) {
  /* @patch
     id: chat-jump-native-tail-parking
     for: dsh-client-ui-chat 的独立回底圆钮 button[class*="_toBottom"]
     why: 四键可用时合并回底入口；descendant 组合器适应 hoc 槽/PixelWhale 的 display:contents 包裹
     until: 宿主提供可复用的回底入口或四键不再代理此动作。
     test: tests/chat-jump.test.ts
  */
  [data-conversation-content][data-mobile-nav-chat-jump-active] [data-conversation-scroll][data-mobile-nav-has-flow] button[class*="_toBottom"] {
    display: none !important;
  }
  /* P1-3: drop 40px live backdrop blur on touch delete modal; desktop keeps frosted glass. */
  [data-mobile-nav="delete-dialog"] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    background: var(--dsw-alias-bg-layer-2, #fff) !important;
  }
}

/* Wide-touch (>=768px) also gets the delete trio via TOUCH_QUERY, so mirror the solid fallback. */
@media (width >= 768px) and (pointer: coarse) {
  [data-mobile-nav="delete-dialog"] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    background: var(--dsw-alias-bg-layer-2, #fff) !important;
  }
}

/* Drawer dim painted on the frame's own ::after (avoids extra composited layer flash);
   z 1250 sits between host layers (<=1100) and our drawer column (1300). */
html [data-mobile-nav="frame"]::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1250;
  background: rgba(0, 0, 0, .45);
  opacity: 0;
  transition: opacity .28s var(--ds-ease-in-out, ease-in-out);
  pointer-events: none;
}
html [data-mobile-nav="frame"][data-mobile-nav-dim="1"]::after {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  html [data-mobile-nav="frame"]::after {
    transition: none;
  }
}
/* Hit target only: paints nothing; dim comes from frame ::after. */
[data-mobile-nav="hit"] {
  position: absolute;
  inset: 0;
  z-index: 1250;
  background: transparent;
  cursor: pointer;
  transition: none;
  -webkit-tap-highlight-color: transparent;
}
@keyframes dsh-web-mobile-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
/* Pure slide-in (no opacity arm, #124: prevents double-exposing drawer beneath). */
@keyframes dsh-web-mobile-sheet-in {
  from {
    transform: translateY(14px) scale(.98);
  }
  to {
    transform: none;
  }
}
`