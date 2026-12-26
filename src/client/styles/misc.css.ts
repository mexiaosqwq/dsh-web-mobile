// misc — split from src/client/mobile.css.ts (2026-08-16), order preserved.
// Self-contained: each section (composer / tablet / desktop) carries its own
// media query.

export const MISC_CSS = `@media (width < 768px) and (pointer: coarse) {
  /* ---------- hero composer on mobile ----------
     Tighten empty-state rhythm on phones without touching the Lexical
     0.1.2+ hero min-height floor (shrinking wrappers there clips the hint). */
  [data-phase="hero"] [data-composer-card] {
    gap: 8px !important;
    padding-top: 6px !important;
  }
  [data-phase="hero"] textarea:placeholder-shown {
    height: 28px !important;
  }
  [data-phase="hero"] [class*="_card"][data-mobile-nav-hero-empty] > [class*="_scroll"],
  [data-phase="hero"] [class*="_card"][data-mobile-nav-hero-empty] [class*="_grow"] {
    height: 28px !important;
  }
  [data-phase="hero"] [data-composer-card] > [class*="_row"] {
    padding-top: 2px !important;
  }
  [data-phase="hero"] [class*="_headline"] {
    line-height: 1.15 !important;
    margin-bottom: 0 !important;
  }
  [data-phase="hero"] [class*="_stack"] {
    gap: 0 !important;
  }

  /* ---------- mattskills status capsule: keep tail buttons reachable ----------
     Reclaim desktop padding/gaps so the skills button and fold chevron fit
     on portrait phones, with hidden horizontal scroll as fallback. */
  [data-slot="conversation.input.dock"] .dsws-capsule {
    gap: 1px 3px !important;
    padding: 3px 4px !important;
    overflow-x: auto !important;
    overflow-y: hidden !important;
    scrollbar-width: none !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule::-webkit-scrollbar {
    display: none !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-capsule-word {
    padding: 2px 4px !important;
    column-gap: 3px !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-seg {
    padding: 2px 4px !important;
    gap: 3px !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-split .dsws-split-part {
    padding: 2px 4px !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-timebtn {
    padding: 2px 4px !important;
  }
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-skillbtn,
  [data-slot="conversation.input.dock"] .dsws-capsule .dsws-fold-toggle {
    padding: 1px 2px !important;
  }

  /* Ask question composer: keep fieldInput at 16px on iOS only (avoids zoom). */
  html[data-mobile-nav-ios] [data-question-key] [class*="Mbwy4a_fieldInput"] {
    font-size: 16px !important;
  }

  /* @patch
     id: ios-webkit-focus-zoom-floor
     for: iOS WebKit / Safari 对小于 16px 文本输入域（含 Lexical contenteditable / input-mirror / input-backdrop）的聚焦自动放大行为
     why: 宿主聊天壳不失焦且部分输入框小于 16px，iOS Safari 聚焦后整页放大无法自动恢复；只能在 html[data-mobile-nav-ios] 门控下统一抬到 16px（select 与按钮型 input 除外）
     until: iOS WebKit 不再对小于 16px 输入框聚焦放大，或宿主所有文本输入域默认 >=16px——届时删本块
     test: tests/ios-zoom-guard.test.ts
  */
  /* Composer textarea / mirror / backdrop move together so caret stays aligned;
     contenteditable excludes false decorator nodes. */
  html[data-mobile-nav-ios] textarea,
  html[data-mobile-nav-ios] [contenteditable]:not([contenteditable="false"]),
  html[data-mobile-nav-ios] [data-input-mirror],
  html[data-mobile-nav-ios] [data-input-backdrop],
  html[data-mobile-nav-ios] input:not([type="button"]):not([type="checkbox"]):not([type="color"]):not([type="file"]):not([type="hidden"]):not([type="image"]):not([type="radio"]):not([type="range"]):not([type="reset"]):not([type="submit"]) {
    font-size: 16px !important;
  }

  /* @patch
     id: mobile-chrome-user-select-clamp
     for: 移动端 AppFrame 顶栏 / 抽屉 / 输入区外框的拖选越界（conversation.header / _sidebarCol / data-composer-card）
     why: 选区手柄拖过顶栏或输入区外框时，Android WebView 会把选区吸成全页选中；只能给非正文壳层禁用 user-select 并显式放行输入域
     until: 宿主为消息流之外的壳层元素自行关闭 user-select，或浏览器选区边界不再跨进顶栏 chrome——届时删本块
     test: tests/text-selection-scope.test.ts
  */
  /* B1: anchor header via [data-slot="conversation.header"] header (never bare
     header, which hits ask-question cards) and keep descendant form for wrapper div. */
  [data-mobile-nav="frame"] > [class*="_sidebarCol"],
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header,
  [data-mobile-nav="frame"] [data-composer-card],
  [data-mobile-nav="stats"],
  [data-mobile-nav="fab"],
  [data-mobile-nav="hit"] {
    -webkit-user-select: none !important;
    user-select: none !important;
  }
  [data-mobile-nav="frame"] [data-composer-input],
  [data-mobile-nav="frame"] [data-composer-card] textarea,
  [data-mobile-nav="frame"] > [class*="_sidebarCol"] [role="dialog"],
  [data-mobile-nav="frame"] > [class*="_sidebarCol"] input,
  [data-mobile-nav="frame"] > [class*="_sidebarCol"] textarea,
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header input {
    -webkit-user-select: text !important;
    user-select: text !important;
  }
}

/* ---------- desktop / non-touch: exact complement of MOBILE_QUERY ----------
   Keep in sync with platform/breakpoints.ts. Session-delete trio uses the
   pointer-only block below so wide touch tablets keep it. */
@media (width >= 768px), (pointer: fine), (pointer: none) {
  [data-mobile-nav="toggle"],
  [data-mobile-nav="files"],
  [data-mobile-nav="file-upload"],
  [data-mobile-nav="fab"],
  [data-mobile-nav="hit"],
  [data-mobile-nav="session-log"],
  [data-mobile-nav="session-log-wrap"],
  [data-mobile-nav="gesture-toggle"],
  [data-mobile-nav="gesture-toggle-wrap"],
  [data-mobile-nav="quick-settings"],
  [data-mobile-nav="quick-settings-wrap"],
  [data-mobile-nav="question-expand"],
  [data-mobile-nav="chat-jump"] {
    display: none !important;
  }
}

/* Session-delete trio: hide on mouse-driven or pointer-less windows at ANY width. */
@media (pointer: fine), (pointer: none) {
  [data-mobile-nav="session-delete"],
  [data-mobile-nav="delete-dialog-backdrop"],
  [data-mobile-nav="delete-dialog"] {
    display: none !important;
  }
}

/* Wide touch (>=768px + pointer: coarse): host keeps native layout, so keep
   session-row actions visible with 40x40 touch targets and compact sheet. */
@media (width >= 768px) and (pointer: coarse) {
  [class*="sessionRow"] {
    min-height: 44px !important;
  }
  [class*="sessionRow"] [class*="_rowActions"] {
    display: inline-flex !important;
    gap: 4px !important;
  }
  [class*="sessionRow"] [class*="_rowActions"] button,
  [class*="sessionRow"] [class*="_rowActions"] [role="button"] {
    width: 40px !important;
    height: 40px !important;
    min-width: 40px !important;
    min-height: 40px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 0 !important;
    border-radius: 10px;
  }

  /* @patch
     id: wide-touch-session-shortcuts
     for: dsh-client-ui-workspace 的会话行 _rowActions 与归档 / 置顶快捷按钮
     why: 宽屏触屏常显三颗 40px 按钮挤压标题；沿用手机档 #154 的精确标签收进 ⋯ 菜单（#255）
     until: 宿主自带触屏快捷按钮收起规则，或会话行提供独立的操作区布局契约，届时删本块
     test: tests/dsha-session-interaction.test.ts
  */
  [class*="sessionRow"] [class*="_rowActions"] :is([aria-label="归档会话"], [aria-label="取消归档"], [aria-label="置顶会话"], [aria-label="取消置顶"], [aria-label="Archive session"], [aria-label="Unarchive session"], [aria-label="Pin session"], [aria-label="Unpin session"]) {
    display: none !important;
  }

  /* Wide touch fits all tabs, so hide the overflow launcher here (kept on phones). */
  header [class*="viewsMore"],
  header [class*="viewsMoreAnchor"] {
    display: none !important;
  }

  /* Tablet settings sheet: top-anchored card; content column shrinks for scroll. */
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] {
    position: absolute !important;
    left: 8px !important;
    top: calc(env(safe-area-inset-top, 0px) + 12px) !important;
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    height: auto;
    max-height: calc(100dvh - 24px - env(safe-area-inset-top, 0px));
    flex-direction: column !important;
    border-radius: 14px !important;
  }
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] > :last-child {
    flex: 1 1 auto;
    min-height: 0;
  }
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] > :first-child {
    width: 100%;
    flex-direction: row !important;
    align-items: center;
    gap: 6px;
    padding: 10px 12px 8px;
  }
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] > :first-child > :first-child {
    display: none !important;
  }
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] > :first-child [class*="_navList"] {
    flex: 1 1 auto;
    min-width: 0;
    flex-direction: row !important;
    flex-wrap: wrap !important;
    overflow: visible !important;
    gap: 6px;
    margin-right: 42px;
  }
  [data-mobile-nav-modal][data-mobile-nav-settings-sheet] > :first-child [class*="_navCell"] {
    flex: 0 0 auto !important;
    white-space: nowrap !important;
    padding: 6px 8px !important;
    gap: 6px !important;
    font-size: 13px !important;
    justify-content: flex-start !important;
  }

  /* Tablet headerActions: keep preset first, center status chips with auto margins. */
  [class*="titleCluster"] [class*="headerActions"] {
    flex: 1 1 auto !important;
  }
  [class*="titleCluster"] [class*="headerActions"] [class*="SVAs4q_label"] {
    order: -1 !important;
  }
  [class*="titleCluster"] [class*="headerActions"] [class*="VoX2oq_root"] {
    margin-left: auto !important;
  }
  [class*="titleCluster"] [class*="headerActions"] > div > :last-child {
    margin-right: auto !important;
  }

  /* Restore quick-settings gear and composer file-upload on wide touch. */
  [data-mobile-nav="quick-settings-wrap"],
  [data-mobile-nav="quick-settings"] {
    display: inline-flex !important;
  }
  [data-composer-card] [data-mobile-nav="file-upload"] {
    flex: 0 0 auto !important;
    position: relative !important;
    width: 28px !important;
    min-width: 28px !important;
    height: 28px !important;
    padding: 0 !important;
    display: inline-grid !important;
    place-items: center;
    border: 0 !important;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  [data-composer-card] [data-mobile-nav="file-upload"]:active {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
  }
  [data-composer-card] [data-mobile-nav="file-upload"]::after {
    content: '';
    position: absolute;
    inset: -7px;
    border-radius: 999px;
  }
  [data-composer-card] [data-mobile-nav="file-upload"]:disabled {
    opacity: 0.38;
    cursor: default;
  }
  [data-composer-card]:not(:has(input[type=file])) [data-mobile-nav="file-upload"] {
    display: none !important;
  }
}

/* Keep PanelMoreMenu inside the 280px open drawer and drop backdrop blur on touch. */
@media (width < 768px) and (pointer: coarse) {
  body[data-mobile-nav-drawer-open] > [role="menu"][class*="moreMenu"] {
    left: 8px !important;
    right: auto !important;
    max-width: calc(min(88vw, 280px) - 16px) !important;
  }
  [data-mobile-nav="session-log-menu"] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
    background: var(--dsw-alias-bg-layer-2, #fff) !important;
  }
}

/* Drawer brand-row download menu, aligned with host MenuSurface tokens. */
[data-mobile-nav="session-log-menu"] {
  position: fixed;
  z-index: 1400;
  box-sizing: border-box;
  min-width: 200px;
  max-width: calc(100vw - 24px);
  padding: 4px;
  border: 0;
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-elevated, #fff));
  backdrop-filter: var(--dsw-menu-backdrop-filter, blur(20px));
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent, 0 3px 8px rgba(0, 0, 0, .04), 0 0 20px rgba(0, 0, 0, .05));
}
[data-mobile-nav="session-log-menu"] [role="menuitem"] {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary, #141414);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}
[data-mobile-nav="session-log-menu"] [role="menuitem"] svg {
  flex: none;
  color: var(--dsw-alias-label-secondary, inherit);
}
[data-mobile-nav="session-log-menu"] [role="menuitem"]:hover:not(:disabled),
[data-mobile-nav="session-log-menu"] [role="menuitem"]:active:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
}
[data-mobile-nav="session-log-menu"] [role="menuitem"]:disabled {
  opacity: .45;
}
`