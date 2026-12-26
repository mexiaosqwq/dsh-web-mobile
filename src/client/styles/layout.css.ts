// layout — split from src/client/mobile.css.ts (2026-08-16), order preserved.
// Self-contained: the mobile media query opens and closes in this file.

export const LAYOUT_CSS = `/* ---------- mobile-only layout (narrow viewport AND touch-primary pointer) ---------- */

@media (width < 768px) and (pointer: coarse) {
  /* --- Phone chrome ---
     Keep pinch-zoom alongside vertical pan (omitting pan-x so the swipe layer
     receives horizontal drags without browser back-navigation); size the shell
     to --dsha-mobile-visible-vh and lock document scroll (paired with JS lock in
     effects/document-scroll-lock.ts). */
  html,
  body {
    touch-action: pan-y pinch-zoom !important;
    overscroll-behavior-x: none !important;
    height: 100% !important;
    overflow: hidden !important;
    overscroll-behavior: none !important;
    background: var(--dsw-alias-bg-base, #fff) !important;
  }
  /* Leading html beats equal-specificity third-party grid rules; border-box
     makes safe-area paddings eat into visible height instead of overflowing. */
  html [data-mobile-nav="frame"] {
    box-sizing: border-box !important;
    position: relative !important;
    height: var(--dsha-mobile-visible-vh, 100%) !important;
    grid-template-columns: minmax(0, 1fr) 0 0 !important;
    padding-top: var(--dsha-safe-area-inset-top, env(safe-area-inset-top, 0px)) !important;
    padding-bottom: env(safe-area-inset-bottom, 0px) !important;
  }

  /* @patch
     id: shell-grid-drawer-mask
     for: dsh-client-ui-layout 0.2.2-rc.1 的 AppFrame（三列显式 grid-area + 原生 drawerMask 作为首个子元素）
     why: 本插件把侧栏绝对定位、只留一条 1fr 轨道；主列继承宿主写死的 1/2 会落在 0 宽轨道上（真机整页白屏），
          原生遮罩还会抢走所有 '> :first-child' 抽屉锚点。
     until: 宿主给移动壳提供独立的列轨道/标记，或不再在 frame 里插入首个子元素遮罩
     test: tests/css-rules.test.ts
  */
  [data-mobile-nav="frame"] > [class*="_centerCol"] {
    grid-area: 1 / 1 / 2 / 2 !important;
  }
  [data-mobile-nav="frame"] > [class*="_drawerMask"] {
    display: none !important;
  }

  /* Sidebar column: absolute left drawer at z 1300 (above host 1100 and our
     backdrop 1250); !important beats AppFrame's inline width; pan-y pinch-zoom
     preserves swipe classification and pinch-to-zoom (#45). */
  [data-mobile-nav="frame"] > [class*="_sidebarCol"] {
    position: absolute !important;
    inset: 0 auto 0 0 !important;
    width: min(88vw, 280px) !important;
    z-index: 1300 !important;
    transition: transform .28s var(--ds-ease-in-out, ease-in-out);
    padding-top: env(safe-area-inset-top, 0px) !important;
    border-right: none !important;
    background: var(--dsw-specific-sidebar-fill, #f9fafb);
    touch-action: pan-y pinch-zoom !important;
  }

  /* @patch
     id: wallpaper-drawer-fill
     for: deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-specific-sidebar-fill 置为 transparent）
     why: 抽屉列的唯一底色就是该令牌，第三方插件把它清空后整列透出壁纸；宿主内表面同样透明，没有其它填充源
     until: 上游提供不透明的面板填充接缝，或不再把 --dsw-specific-sidebar-fill 置空——届时本块删除
     test: tests/wallpaper-surface-fill.test.ts
  */
  body[data-dsh-bg] [data-mobile-nav="frame"] > [class*="_sidebarCol"] {
    background: var(--dsw-static-neutral-bluish-50, #f9fafb);
  }
  body[data-ds-dark-theme][data-dsh-bg] [data-mobile-nav="frame"] > [class*="_sidebarCol"] {
    background: var(--dsw-static-neutral-bluish-900, #1b1b1c);
  }

  /* Collapsed slot: keep width identical to open state and visibility:visible
     to avoid propagating visibility flips across ~1.4k sidebar nodes. */
  [data-mobile-nav="frame"][data-sidebar-collapsed] > [data-mobile-nav="sidebar"] {
    width: var(--mobile-drawer-width, min(88vw, 280px)) !important;
    transform: translateX(-110%) !important;
    visibility: visible !important;
  }

  /* Open drawer must use transform:none (not translateX(0)) and auto will-change
     so fixed descendants never treat the drawer column as a containing block. */
  [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) > [data-mobile-nav="sidebar"] {
    transform: none !important;
    will-change: auto !important;
    contain: style !important;
  }

  /* Hide the host's duplicate drawer toggle in leading seats (leading html
     beats third-party rules; scoped to leading seats so session titles stay safe). */
  html [data-mobile-nav="frame"] [class*="hHd-Xa_toggle"]:is([aria-label*="sidebar" i], [aria-label*="侧边栏"]),
  html [data-mobile-nav="frame"] [data-conversation-header-leading] button[aria-label*="sidebar" i],
  html [data-mobile-nav="frame"] [data-conversation-header-leading] button[aria-label*="侧边栏"],
  html [data-mobile-nav="frame"] [data-shell-leading] button[aria-label*="sidebar" i],
  html [data-mobile-nav="frame"] [data-shell-leading] button[aria-label*="侧边栏"] {
    display: none !important;
  }

  /* Fullscreen right sidebar (Files panel): push below status bar; docked push mode excluded. */
  [data-sidebar-right-panel="fullscreen"] {
    padding-top: env(safe-area-inset-top, 0px) !important;
  }

  /* @patch
     id: fullscreen-panel-sheet
     for: dsh-client-ui-sidebar-right 0.2.x 的 [data-sidebar-right-panel="fullscreen"]（0.2.0 起面板本体不再自带 z-index）
     why: 面板 z auto 而活跃会话的输入卡座是 sticky z-index:7，面板自身表面被输入卡压住；恢复 0.1.5 的 z-index:10，面板重新是一整张 sheet
     until: 上游把 z-index 还给面板本体，或给全屏面板一个不依赖 z 的层叠接缝——届时本块删除
     test: tests/fullscreen-panel-sheet.test.ts
  */
  [data-sidebar-right-open][data-sidebar-right-panel="fullscreen"] {
    /* 11 clears session header (10) while staying under AppFrame overlayLayer (20). */
    z-index: 11 !important;
  }
  /* @patch
     id: wallpaper-panel-fill
     for: deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-alias-bg-base 置为 transparent）+ 0.2.x 全屏右侧栏面板
     why: 面板唯一的底色就是继承来的 --dsw-alias-bg-base（浅色 = neutral-bluish-00、深色 = neutral-bluish-950）；令牌被清空后全屏面板整片透出会话正文，无壁纸时内容层自绘该令牌故不需要常驻补色
     until: 上游给全屏面板提供不透明的填充接缝，或不再把 --dsw-alias-bg-base 置空——届时本块删除
     test: tests/wallpaper-surface-fill.test.ts
  */
  body[data-dsh-bg] [data-sidebar-right-open][data-sidebar-right-panel="fullscreen"] {
    background-color: var(--dsw-static-neutral-bluish-00, #fff);
  }
  body[data-ds-dark-theme][data-dsh-bg] [data-sidebar-right-open][data-sidebar-right-panel="fullscreen"] {
    background-color: var(--dsw-static-neutral-bluish-950, #151517);
  }

  /* Phone chrome keeps only collapse; hide split control and its wrapper tab stop. */
  @media (width < 768px) and (pointer: coarse) {
    [data-sidebar-right-panel] [data-dockkit-split-button],
    [data-sidebar-right-panel] span:has(> [data-dockkit-split-button]),
    [data-sidebar-right-panel] [data-sidebar-right-mode="push"] {
      display: none !important;
    }
  }

  /* Keep the query and width in sync with platform/breakpoints.ts. */
  @media (width < 768px) and (pointer: coarse) {
    [data-mobile-nav="frame"] {
      --mobile-drawer-width: 80vw;
      --mobile-drawer-duration: .28s;
      --mobile-drawer-side: 1;
      --mobile-drawer-ease: cubic-bezier(0.22, 0.61, 0.36, 1);
      --mobile-drawer-motion: var(--mobile-drawer-duration) var(--mobile-drawer-ease);
      --mobile-drawer-bg: var(--dsw-specific-sidebar-fill, #f9fafb);
      --mobile-drawer-radius: 28px;
      --mobile-drawer-inset-y: calc(var(--dsha-mobile-visible-vh, 100vh) * 0.025);
      --mobile-drawer-veil: rgba(255, 255, 255, .42);
      --mobile-drawer-edge: rgba(15, 23, 42, .05);
      --mobile-drawer-cast: rgba(15, 23, 42, .09);
      --mobile-drawer-cast-tight: rgba(15, 23, 42, .04);
      background: var(--dsw-specific-sidebar-fill, #f9fafb);
      overflow: clip;
    }
    body[data-ds-dark-theme] [data-mobile-nav="frame"] {
      --mobile-drawer-veil: rgba(12, 12, 14, .42);
      --mobile-drawer-edge: rgba(255, 255, 255, .08);
      --mobile-drawer-cast: rgba(0, 0, 0, .54);
      --mobile-drawer-cast-tight: rgba(0, 0, 0, .28);
    }
    body[data-dsh-bg] [data-mobile-nav="frame"] {
      --mobile-drawer-bg: var(--dsw-static-neutral-bluish-50, #f9fafb);
    }
    body[data-ds-dark-theme][data-dsh-bg] [data-mobile-nav="frame"] {
      --mobile-drawer-bg: var(--dsw-static-neutral-bluish-900, #1b1b1c);
    }
    /* Paint veil unconditionally on frame ::after (avoids grey flash on session swap);
       left drawer veil renders via zero-child hit overlay below. */
    html [data-mobile-nav="frame"]::after {
      background: var(--mobile-drawer-veil);
      opacity: 0;
      transition: opacity var(--mobile-drawer-motion);
    }
    html [data-mobile-nav="frame"][data-mobile-nav-dim="1"]::after,
    html [data-mobile-nav="frame"][data-mobile-drawer-closing]::after {
      opacity: 0;
    }
    [data-mobile-nav="frame"]:dir(rtl) { --mobile-drawer-side: -1; }

    /* Compositor-only transform on center (O(1) data-mobile-nav="center" avoids
       Blink invalidation; no opacity/filter/radius/clip/shadow on conversation). */
    [data-mobile-nav="frame"] > [data-mobile-nav="center"] {
      transform-origin: 0 50%;
      transition: transform var(--mobile-drawer-motion);
      will-change: auto;
      contain: style;
    }
    [data-mobile-nav="frame"]:dir(rtl) > [data-mobile-nav="center"] {
      transform-origin: 100% 50%;
    }
    [data-mobile-nav="frame"]:not([data-sidebar-collapsed], [data-mobile-drawer-closing]) > [data-mobile-nav="center"] {
      transform: translate3d(calc(var(--mobile-drawer-side) * var(--mobile-drawer-width)), 0, 0) scale(0.95);
      will-change: transform;
      backface-visibility: hidden;
      contain: layout style;
    }
    [data-mobile-nav="frame"][data-sidebar-collapsed][data-mobile-nav-right-open]:not([data-mobile-drawer-closing]) > [data-mobile-nav="center"] {
      transform: translate3d(calc(-1 * var(--mobile-drawer-side) * var(--mobile-drawer-width)), 0, 0);
      will-change: transform;
      backface-visibility: hidden;
      contain: layout style;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag] > [data-mobile-nav="center"],
    [data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="center"] {
      transform: translate3d(0px, 0, 0);
      will-change: transform;
      backface-visibility: hidden;
      contain: layout style;
    }

    /* Flat seamless left drawer (no radius, no box-shadow). */
    [data-mobile-nav="frame"] > [data-mobile-nav="sidebar"] {
      width: var(--mobile-drawer-width) !important;
      inset: 0 auto 0 0 !important;
      inset-inline: 0 auto !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      transition: transform var(--mobile-drawer-motion) !important;
      will-change: auto;
      contain: style;
    }
    /* Zero-child hit overlay carries 28px concave cutouts (::before) and veil + shadow (::after). */
    [data-mobile-nav="frame"] > [data-mobile-nav="hit"] {
      transform-origin: 0 50%;
      opacity: 0;
      transition: transform var(--mobile-drawer-motion), opacity var(--mobile-drawer-motion);
      will-change: auto;
      contain: style;
    }
    [data-mobile-nav="frame"]:dir(rtl) > [data-mobile-nav="hit"] {
      transform-origin: 100% 50%;
    }
    [data-mobile-nav="frame"][data-sidebar-collapsed] > [data-mobile-nav="hit"] {
      z-index: 11;
    }
    [data-mobile-nav="frame"]:not([data-sidebar-collapsed], [data-mobile-drawer-closing]) > [data-mobile-nav="hit"] {
      z-index: 1301;
      opacity: 1;
      transform: translate3d(calc(var(--mobile-drawer-side) * var(--mobile-drawer-width)), 0, 0) scale(0.95);
      will-change: transform, opacity;
      backface-visibility: hidden;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag="left"] > [data-mobile-nav="hit"],
    [data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="hit"] {
      z-index: 1301;
      opacity: 0;
      transform: translate3d(0px, 0, 0);
      will-change: transform, opacity;
      backface-visibility: hidden;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag="right"] > [data-mobile-nav="hit"] {
      z-index: 11;
      opacity: 0;
      will-change: opacity;
    }
    [data-mobile-nav="frame"] > [data-mobile-nav="hit"]::before {
      content: "";
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle var(--mobile-drawer-radius) at var(--mobile-drawer-radius) var(--mobile-drawer-radius), transparent calc(var(--mobile-drawer-radius) - 0.75px), var(--mobile-drawer-bg) var(--mobile-drawer-radius)) 0 0 / var(--mobile-drawer-radius) var(--mobile-drawer-radius) no-repeat,
        radial-gradient(circle var(--mobile-drawer-radius) at var(--mobile-drawer-radius) 0px, transparent calc(var(--mobile-drawer-radius) - 0.75px), var(--mobile-drawer-bg) var(--mobile-drawer-radius)) 0 100% / var(--mobile-drawer-radius) var(--mobile-drawer-radius) no-repeat;
      z-index: 1;
      visibility: hidden;
      pointer-events: none;
      transition: visibility 0s linear var(--mobile-drawer-duration);
    }
    [data-mobile-nav="frame"]:dir(rtl) > [data-mobile-nav="hit"]::before {
      background:
        radial-gradient(circle var(--mobile-drawer-radius) at 0px var(--mobile-drawer-radius), transparent calc(var(--mobile-drawer-radius) - 0.75px), var(--mobile-drawer-bg) var(--mobile-drawer-radius)) 100% 0 / var(--mobile-drawer-radius) var(--mobile-drawer-radius) no-repeat,
        radial-gradient(circle var(--mobile-drawer-radius) at 0px 0px, transparent calc(var(--mobile-drawer-radius) - 0.75px), var(--mobile-drawer-bg) var(--mobile-drawer-radius)) 100% 100% / var(--mobile-drawer-radius) var(--mobile-drawer-radius) no-repeat;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag="right"] > [data-mobile-nav="hit"]::before {
      visibility: hidden;
      transition: none;
    }
    [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) > [data-mobile-nav="hit"]::before,
    [data-mobile-nav="frame"][data-mobile-drawer-drag="left"] > [data-mobile-nav="hit"]::before,
    [data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="hit"]::before {
      visibility: visible;
      transition: none;
    }
    [data-mobile-nav="frame"] > [data-mobile-nav="hit"]::after {
      content: "";
      position: absolute;
      inset: 0;
      width: 100%;
      border-radius: 0;
      background: var(--mobile-drawer-veil);
      box-shadow: none;
      z-index: 2;
      visibility: hidden;
      pointer-events: none;
      transition: visibility 0s linear var(--mobile-drawer-duration);
    }
    [data-mobile-nav="frame"][data-sidebar-collapsed][data-mobile-nav-right-open]:not([data-mobile-drawer-closing]) > [data-mobile-nav="hit"]::after,
    [data-mobile-nav="frame"][data-mobile-drawer-drag="right"] > [data-mobile-nav="hit"]::after {
      visibility: visible;
      transition: none;
    }
    [data-mobile-nav="frame"]:not([data-sidebar-collapsed]) > [data-mobile-nav="hit"]::after,
    [data-mobile-nav="frame"][data-mobile-drawer-drag="left"] > [data-mobile-nav="hit"]::after,
    [data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="hit"]::after {
      inset: 0 auto 0 0;
      width: calc(100% + var(--mobile-drawer-radius));
      border-radius: var(--mobile-drawer-radius) 0 0 var(--mobile-drawer-radius);
      box-shadow:
        -10px 0 28px -2px var(--mobile-drawer-cast),
        -2px 0 8px var(--mobile-drawer-cast-tight),
        0 0 0 0.5px var(--mobile-drawer-edge);
      visibility: visible;
      transition: none;
    }
    [data-mobile-nav="frame"]:dir(rtl):not([data-sidebar-collapsed]) > [data-mobile-nav="hit"]::after,
    [data-mobile-nav="frame"]:dir(rtl)[data-mobile-drawer-drag="left"] > [data-mobile-nav="hit"]::after,
    [data-mobile-nav="frame"]:dir(rtl)[data-mobile-drawer-closing] > [data-mobile-nav="hit"]::after {
      inset: 0 0 0 auto;
      border-radius: 0 var(--mobile-drawer-radius) var(--mobile-drawer-radius) 0;
      box-shadow:
        10px 0 28px -2px var(--mobile-drawer-cast),
        2px 0 8px var(--mobile-drawer-cast-tight),
        0 0 0 0.5px var(--mobile-drawer-edge);
    }
    [data-mobile-nav="frame"][data-sidebar-collapsed] > [data-mobile-nav="sidebar"] {
      transform: translate3d(calc(-100% * var(--mobile-drawer-side)), 0, 0) !important;
      box-shadow: none !important;
      will-change: transform;
      backface-visibility: hidden;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag="left"] > [data-mobile-nav="sidebar"] {
      transform: translate3d(0%, 0, 0) !important;
      box-shadow: none !important;
      will-change: transform !important;
      backface-visibility: hidden;
    }
    [data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="sidebar"] {
      box-shadow: none !important;
      will-change: transform !important;
      backface-visibility: hidden;
    }

    /* Right files drawer: 80vw flat sheet pushed beside center with veil and easeOutCubic slide. */
    [data-mobile-nav="frame"] [data-sidebar-right-panel="fullscreen"] {
      width: var(--mobile-drawer-width) !important;
      inset-inline: auto 0 !important;
      z-index: auto !important;
      background-color: transparent !important;
      --dsh-dockkit-dock-layer: 12;
    }
    [data-mobile-nav="frame"] [data-sidebar-right-panel="fullscreen"] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
      transform: translate3d(calc(var(--mobile-drawer-width) * var(--mobile-drawer-side)), 0, 0) !important;
      transition: transform var(--mobile-drawer-motion), visibility 0s linear var(--mobile-drawer-duration) !important;
      will-change: transform;
      backface-visibility: hidden;
      contain: layout style;
    }
    [data-mobile-nav="frame"] [data-sidebar-right-panel="fullscreen"] :is([data-dockkit-host="dock"], [data-dockkit-empty]) {
      background-color: var(--mobile-drawer-surface, var(--dsw-alias-bg-base, #fff));
      touch-action: pan-y pinch-zoom;
    }
    body[data-dsh-bg] [data-mobile-nav="frame"] { --mobile-drawer-surface: var(--dsw-static-neutral-bluish-00, #fff); }
    body[data-ds-dark-theme][data-dsh-bg] [data-mobile-nav="frame"] { --mobile-drawer-surface: var(--dsw-static-neutral-bluish-950, #151517); }
    [data-mobile-nav="frame"]:where([data-sidebar-collapsed]:not([data-mobile-drawer-closing])) [data-sidebar-right-panel="fullscreen"]:where([data-sidebar-right-open]:not([hidden], [hidden] *)) :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
      transform: translate3d(0px, 0, 0) !important;
    }
    @starting-style {
      [data-mobile-nav="frame"]:where([data-sidebar-collapsed]:not([data-mobile-drawer-closing])) [data-sidebar-right-panel="fullscreen"]:where([data-sidebar-right-open][data-sidebar-right-opening]:not([hidden], [hidden] *)) :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
        transform: translate3d(calc(var(--mobile-drawer-width) * var(--mobile-drawer-side)), 0, 0) !important;
      }
    }
    [data-mobile-nav="frame"]:where([data-sidebar-collapsed]:not([data-mobile-drawer-closing])) [data-sidebar-right-panel="fullscreen"]:where([data-sidebar-right-open]:not([hidden], [hidden] *)) :is([data-dockkit-host="dock"], [data-dockkit-empty]),
    [data-mobile-nav="frame"][data-mobile-drawer-drag][data-sidebar-collapsed] [data-sidebar-right-panel="fullscreen"] :is([data-dockkit-host="dock"], [data-dockkit-empty]) {
      box-shadow: calc(-1 * var(--mobile-drawer-side) * 1px) 0 0 var(--mobile-drawer-edge);
    }
    [data-mobile-nav="frame"][data-mobile-drawer-drag][data-sidebar-collapsed] [data-sidebar-right-panel="fullscreen"] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]),
    [data-mobile-nav="frame"][data-sidebar-collapsed] [data-sidebar-right-panel="fullscreen"][data-sidebar-right-open] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
      visibility: visible !important;
      transition: transform var(--mobile-drawer-motion) !important;
    }
    [data-mobile-nav="frame"][data-sidebar-collapsed][data-mobile-nav-right-open]:not([data-mobile-drawer-closing]) > [data-mobile-nav="hit"] {
      z-index: 11;
      opacity: 1;
      pointer-events: auto !important;
      touch-action: pan-y pinch-zoom;
      will-change: opacity;
    }
    /* Idle prewarm cloak: pin CLOSED off-screen geometry so prewarm mounts invisibly. */
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] {
      --mobile-drawer-duration: 0s;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"]::after {
      opacity: 0 !important;
      visibility: hidden !important;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] > [class*="_centerCol"] {
      transition: none !important;
      transform: none !important;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] > [class*="_sidebarCol"] {
      transition: none !important;
      transform: translate3d(calc(-100% * var(--mobile-drawer-side)), 0, 0) !important;
      box-shadow: none !important;
      border-radius: 0 !important;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] > [data-mobile-nav="hit"] {
      transition: none !important;
      transform: none !important;
      opacity: 0 !important;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] > [data-mobile-nav="hit"]::before,
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] > [data-mobile-nav="hit"]::after {
      opacity: 0 !important;
      visibility: hidden !important;
    }
    html[data-mobile-drawer-prewarm] [data-mobile-nav="frame"] [data-sidebar-right-panel="fullscreen"] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]) {
      transition: none !important;
      transform: translate3d(calc(var(--mobile-drawer-width) * var(--mobile-drawer-side)), 0, 0) !important;
    }
    @media (prefers-reduced-motion: reduce) {
      [data-mobile-nav="frame"] { --mobile-drawer-duration: 0s; }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [data-mobile-nav="frame"] > [class*="_sidebarCol"] {
      transition: none !important;
    }
  }

  /* --- Conversation text on mobile --- */
  [data-phase] [class*="_scrollBody"] {
    scrollbar-gutter: auto !important;
    scrollbar-width: none;
  }
  [data-phase] [class*="_scrollBody"]::-webkit-scrollbar {
    display: none !important;
    width: 0;
    height: 0;
  }
  /* Selection-drag autoscroll ramp: extend scrollport under the header by
     --mobile-nav-header-h and drop header hit-testing during selection so drag
     extent stays inside message text instead of jumping to top. */
  [data-mobile-nav="frame"] [data-phase] [class*="_scrollBody"] {
    margin-top: calc(-1 * var(--mobile-nav-header-h, 0px)) !important;
    padding-top: var(--mobile-nav-header-h, 0px) !important;
  }
  html[data-mobile-nav-selecting] [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header {
    pointer-events: none !important;
  }
  [data-phase] [class*="_actions"] {
    overflow: hidden;
  }
  [data-phase] [class*="_actions"] [class*="_timeEnd"] {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap !important;
  }

  /* Suppress sticky ARIA tooltips on touch (never widen to [data-message-bubble]). */
  [data-phase] [role="tooltip"] {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }

  /* Follow host font-size axis (--dsw-font-markdown-base-font-size) with narrow gutters. */
  [data-phase]
    [data-mobile-nav-prose-scroll] {
    padding-left: 20px;
    padding-right: 20px;
    font-size: var(--dsw-font-markdown-base-font-size, var(--dsh-content-font-size, 14px)) !important;
  }
  [data-phase]
    [data-mobile-nav-prose-scroll] p,
  [data-phase]
    [data-mobile-nav-prose-scroll] li,
  [data-phase]
    [data-mobile-nav-prose-scroll] [
      class*="_text_"
    ] {
    font-size: inherit !important;
  }

  [data-phase] table {
    width: 100%;
    max-width: 100%;
  }
  [data-phase] th,
  [data-phase] td {
    max-width: none;
    min-width: 0;
  }

  [data-phase] [class*="_scroll"]:not([class*="_scrollBody"]) img {
    width: auto !important;
    max-width: 100% !important;
    height: auto !important;
    max-height: 220px !important;
    max-height: min(40dvh, 220px) !important;
  }

  [data-phase] [class*="_userStack"],
  [data-phase] [class*="_userStack"] [data-message-bubble] {
    box-sizing: border-box;
    width: fit-content;
    max-width: 100%;
  }

  /* @patch
     id: hero-forge-worktree-row
     for: @deepseek-ai/dsh-experimental-client-ui-forge 的 WorktreeToggle（heroOptions 槽内的 [data-forge-worktree]）
     why: 插件自带的 @media (width<=600px) 把根盒改成纵向两行 56px，同一条 nowrap 的 hero 行里把模式 chip 压窄并留下竖直空白
     until: forge 自己给出窄屏横排形态，或宿主把 heroOptions 挪出 heroWorkspaceRow，届时删本块
     test: tests/css-rules.test.ts
  */
  @media (width < 768px) and (pointer: coarse) {
    [class*="heroWorkspaceRow"][data-mobile-nav-has-worktree] {
      flex-wrap: wrap !important;
      row-gap: 4px !important;
    }
    [class*="heroWorkspaceRow"][data-mobile-nav-has-worktree] > [class*="heroOptions"] {
      flex: 0 0 100% !important;
      order: -1 !important;
      justify-content: flex-end !important;
      margin-left: 0 !important;
    }
    [class*="heroWorkspaceRow"][data-mobile-nav-has-worktree] [data-forge-worktree] {
      flex-direction: row !important;
      align-items: center !important;
      gap: 8px !important;
    }
  }

  /* --- Composer bottom row on mobile --- */
  [data-phase] [data-composer-card] > [class*="_row"] {
    box-sizing: border-box;
    container-type: inline-size;
    container-name: dsh-mobile-composer;
    flex-wrap: nowrap;
    gap: 3px;
    padding-left: 6px;
    padding-right: 6px;
    overflow: visible;
  }
  [data-phase] [data-composer-card] > [class*="_row"][data-mobile-nav-dual-primary] {
    flex-wrap: wrap;
  }
  /* Issue #140: separate adjacent stop/send pills in dual-primary form. */
  [data-phase] [data-composer-card] > [class*="_row"][data-mobile-nav-dual-primary] > [class*="_trailing"] > [class*="_primary"][data-mobile-nav-before-primary] {
    margin-right: 8px;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > :first-child {
    flex: 0 1 auto;
    min-width: 0;
    gap: 8px;
    overflow: visible;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] {
    flex: 1 1 auto;
    min-width: 0;
    gap: 3px;
    overflow: visible;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_tools"] > [class*="_modes"] {
    flex: 0 1 auto;
    min-width: 0;
    max-width: none;
    gap: 0;
    overflow: visible;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_tools"] > [class*="_modes"] > :not([class*="_trigger"]) {
    flex: 0 1 auto;
    min-width: 34px;
    max-width: max-content;
    overflow: visible;
  }
  /* Permission trigger (iWlSmW_): descendant anchor handles display:contents wrapper. */
  [data-mobile-nav="frame"] [data-phase] [class*="iWlSmW_trigger"] {
    padding: 0 !important;
    gap: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [class*="iWlSmW_triggerIcon"] svg {
    width: 16px !important;
    height: 16px !important;
  }

  /* Model selector: flexible and shrinkable, dropdown stays unclipped. */
  [data-phase] [data-composer-card] [class*="_root"][data-mobile-nav-menu-root] {
    flex: 0 1 auto;
    min-width: 0;
    overflow: visible;
  }
  @container dsh-mobile-composer (max-width: 359px) {
    [data-phase] [data-composer-card] [class*="_root"][data-mobile-nav-menu-root] {
      flex-basis: auto;
    }
  }
  [data-phase] [data-composer-card] [class*="_root"][data-mobile-nav-menu-root] > [class*="_trigger"] {
    display: flex !important;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
  }
  [data-phase] [data-composer-card] [class*="_root"][data-mobile-nav-menu-root] > [class*="_trigger"] > [class*="_triggerLabel"] {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap !important;
  }
  [data-phase] [data-composer-card] [class*="_root"][data-mobile-nav-plain-trigger-root] {
    flex: 0 0 auto;
  }

  /* Narrow effort pane only (role="menu" + direct-child menuitemradio keeps model catalog untouched). */
  @media (width < 768px) and (pointer: coarse) {
    [class*="_7KE1Ra_menu"][role="menu"]:has(> [role="menuitemradio"]) {
      width: min(208px, calc(100vw - 32px)) !important;
      min-width: 0 !important;
      max-width: calc(100vw - 32px) !important;
    }
  }

  [data-phase] [data-composer-card] > [class*="_row"] > :first-child > :not([class*="_add"]) {
    flex-shrink: 1;
    min-width: 0;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > :not([class*="_primary"]) {
    flex-shrink: 1;
    min-width: 0;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > :first-child > [class*="_add"] {
    flex: none;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_root"] {
    flex: none;
    min-width: 0;
  }
  /* Pin trailing right cluster via first flex child + flex-end fallback when menu is present. */
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"][data-mobile-nav-has-menu] {
    justify-content: flex-end;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"][data-mobile-nav-has-menu] > :first-child {
    margin-left: auto;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_root"][data-mobile-nav-dialog-root] {
    margin-right: 0px;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [class*="_root"][data-mobile-nav-menu-root] {
    margin-left: auto;
    margin-right: -4px;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_root"][data-mobile-nav-dialog-root] > [class*="_trigger"] {
    width: 28px;
    height: 34px;
    padding: 0;
  }

  /* Subagent composer (no model menu): ring reserve absorbs slack so ring stays beside send. */
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"]:not([data-mobile-nav-has-menu]) > [data-mobile-nav="stats-ring-reserve"] {
    margin-left: auto !important;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"]:not([data-mobile-nav-has-menu]) > [class*="_primary"] {
    margin-left: 0;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_primary"] {
    flex: none;
    margin-left: auto;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"]:not([data-mobile-nav-has-menu]) > [class*="_root"][data-mobile-nav-dialog-root] {
    margin-left: auto;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"]:is([data-mobile-nav-has-menu], [data-mobile-nav-has-dialog]) > [class*="_primary"] {
    margin-left: 0;
  }
  /* Issue #191: dual-primary form zeros both auto margins and pins right via flex-end. */
  [data-phase] [data-composer-card] > [class*="_row"][data-mobile-nav-dual-primary] > [class*="_trailing"] {
    justify-content: flex-end;
  }
  [data-phase] [data-composer-card] > [class*="_row"][data-mobile-nav-dual-primary] > [class*="_trailing"] > [class*="_primary"] {
    margin-left: 0;
  }
  /* Base primary size (phone tier below overrides to 30px). */
  [class*="_trailing"] > [class*="_primary"] {
    box-sizing: border-box !important;
    width: 28px !important;
    min-width: 28px !important;
    height: 28px !important;
    min-height: 28px !important;
    padding: 0 !important;
    border-radius: 50% !important;
  }
  [class*="_trailing"] > [class*="_primary"] svg {
    width: 16px !important;
    height: 16px !important;
  }

  /* ContextMeter hit area on dock row (issue #140). */
  [data-phase] [class*="_dock"] [class*="_trigger"][aria-haspopup="dialog"] {
    position: relative;
  }
  [data-phase] [class*="_dock"] [class*="_trigger"][aria-haspopup="dialog"]::after {
    content: '';
    position: absolute;
    inset: -4px;
  }

  /* @patch
     id: third-party-model-seat-reanchor
     for: @hytime/dsh-thinking-effort（data-seat-root / data-seat-panel / data-seat-model-menu）
     why: 第三方模型座位替换官方 pill 且写入内联 left，0.3.7 窄屏钳制叠上旧居中规则会让面板飞出屏幕；只能拉伸 root 并用卡片对齐 + 三段视口守卫接管定位
     until: @hytime/dsh-thinking-effort 自带窄屏/横屏/软键盘视口适配且不再写内联 left——届时删本块
     test: tests/third-party-model-seat.test.ts
  */
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [data-seat-root] {
    flex: 1 1 auto;
    justify-content: flex-end;
    position: static !important;
  }
  [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [data-seat-root] > [data-seat-panel] {
    left: 0 !important;
    right: 0 !important;
    max-width: min(100%, 420px) !important;
    transform: none !important;
    margin-left: auto !important;
    margin-right: auto !important;
  }
  @media (max-height: 700px) {
    [data-seat-model-menu] {
      max-height: min(220px, calc(50vh - 110px)) !important;
    }
  }
  @media (orientation: portrait) and (max-height: 505px) {
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [data-seat-root] > [data-seat-panel] {
      max-height: calc(50dvh - 45px) !important;
      overflow-y: auto !important;
      overscroll-behavior: contain !important;
    }
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [data-seat-root] > [data-seat-panel] > * {
      flex: 0 0 auto !important;
    }
  }
  @media (orientation: landscape) {
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [data-seat-root] > [data-seat-panel] {
      position: fixed !important;
      left: 16px !important;
      right: 16px !important;
      bottom: 12px !important;
      top: auto !important;
      transform: none !important;
      margin: 0 auto !important;
      max-width: min(100%, 420px) !important;
    }
  }

  /* @patch
     id: xdpool-credit-label-and-composer-placeholder
     for: dsh-xdpool 注入 composer trailing 的 CreditDot 积分文字标签、本会话归属提示两行小字，与宿主 composer 的空输入占位提示
     why: 积分文字（nowrap）与归属提示在窄屏撑宽输入行把模型选择条挤出屏幕；隐藏文字（保留 16x16 圆点按钮）与占位提示后卡片恢复单行高度
     until: xdpool 的 CreditDot 在窄屏自带收起态（或宿主把这些文字移进可收缩车道）——届时删本块
     test: tests/third-party-model-seat.test.ts
  */
  .dsm-xdpool-dotwrap .dsm-xdpool-dotlabel,
  .dsm-xdpool-dotwrap .dsm-xdpool-dotroute {
    display: none !important;
  }
  [data-phase] [data-composer-input] + [class*="_placeholder"] {
    visibility: hidden !important;
  }

  /* --- Composer file entry (0.1.6 host) --- */
  [data-composer-card] [data-mobile-nav="file-upload"] {
    flex: 0 0 auto !important;
    width: 28px !important;
    min-width: 28px !important;
    max-width: 28px !important;
    height: 28px !important;
    min-height: 28px !important;
    padding: 0 !important;
    position: relative !important;
    margin: 0 0 0 -8px !important;
    display: grid !important;
    place-items: center;
    border: 0 !important;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  [data-composer-card] [data-mobile-nav="file-upload"]:hover,
  [data-composer-card] [data-mobile-nav="file-upload"]:active,
  [data-composer-card] [data-mobile-nav="file-upload"]:focus-visible {
    background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, .06));
    box-shadow: none !important;
    outline: none !important;
    border-color: transparent !important;
  }
  [data-mobile-nav="frame"] [data-phase] header button,
  [data-mobile-nav="frame"] [data-phase] header [role="tab"],
  [data-mobile-nav="frame"] [data-phase] header [role="menuitem"],
  [data-mobile-nav="frame"] [data-phase] header [role="button"],
  [data-mobile-nav="frame"] [data-phase] header [tabindex],
  [data-composer-card] button,
  [data-composer-card] [role="button"],
  [data-composer-card] [tabindex] {
    -webkit-tap-highlight-color: transparent;
  }

  /* Dark session header joins --dsw-alias-bg-base to remove three-band contrast (#176). */
  body[data-ds-dark-theme] [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header,
  html[data-ds-dark-theme] [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header {
    background-color: var(--dsw-alias-bg-base, #151517) !important;
  }
  /* @patch
     id: wallpaper-header-fill
     for: deepseek-harness-background 0.6.x 的 body[data-dsh-bg]（壁纸启用时把 --dsw-alias-bg-base 置为 transparent）
     why: 深色顶栏以该令牌与页面同色，第三方插件把它清空后顶栏失去底色，滚动内容从标题行穿过
     until: 上游提供不透明的面板填充接缝，或不再把 --dsw-alias-bg-base 置空——届时本块删除
     test: tests/wallpaper-surface-fill.test.ts
  */
  body[data-ds-dark-theme][data-dsh-bg] [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header {
    background-color: var(--dsw-static-neutral-bluish-950, #151517) !important;
  }
  [data-mobile-nav="frame"] [data-phase] header button:active,
  [data-mobile-nav="frame"] [data-phase] header [role="tab"]:active {
    filter: brightness(.92);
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

  /* Restore composer card font-size to host axis (undo host 16px coarse floor; iOS
     16px lives on textarea/contenteditable in misc.css) and trim active slack. */
  [data-mobile-nav="frame"] [data-phase] [data-composer-card] {
    font-size: max(14px, var(--dsh-content-font-size, 14px)) !important;
  }
  [data-mobile-nav="frame"] [data-phase="active"] [data-composer-card] {
    padding-top: 2px !important;
    gap: 4px !important;
  }
  [data-mobile-nav="frame"] [data-phase="active"] [data-composer-card] [class*="_row"] {
    padding: 0 8px !important;
  }
  [data-mobile-nav="frame"] [data-phase="active"] [data-composer-card] [data-composer-input],
  [data-mobile-nav="frame"] [data-phase="active"] [data-composer-card] [class*="_scroll"] {
    min-height: 28px !important;
    padding-top: 2px !important;
  }
  /* --- Session header on mobile (host >= 0.2.2-rc.1) ---
     Anchor session header rules on [data-slot="conversation.header"] header so
     ask-question Mbwy4a_header is never swept in. */
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header {
    --dsh-frame-leading-clearance: 42px;
    padding-top: 0 !important;
    padding-left: 8px !important;
    padding-right: 8px !important;
    min-height: 0 !important;
    position: relative !important;
    background: var(--dsw-alias-bg-layer-1, #fff) !important;
    z-index: 10 !important;
  }
  [data-mobile-nav="frame"] [data-phase] header[class*="headerBlank"] {
    display: none;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header > [data-conversation-header-leading] {
    display: flex !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    box-sizing: border-box;
    width: auto !important;
    min-width: 0 !important;
    padding: 0 !important;
    gap: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-slot="conversation.header.leading"] {
    display: none !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleRow"] {
    box-sizing: border-box !important;
    padding-left: max(0px, calc(var(--dsh-frame-leading-clearance, 42px) - 20px)) !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleRow"] > [class*="_headerCorner"],
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerUtilities"] {
    display: none !important;
  }
  /* @patch
     id: header-session-panel-seat
     for: dsh-client-ui-session-panel 的 SessionPanelToggle（conversation.session.header.utilities 槽里的 [data-session-panel-toggle]，0.2.3-alpha.1 起）
     why: 该槽在本插件的手机档被上一条整条 display:none（当时只装会话日志导出等）；0.2.3-alpha 把 Session panel 入口加进同一个槽，整条藏＝子代理 / 共享任务 / 后台任务在手机上静默不可达（抽屉与行菜单都不覆盖这三类）。槽位树由宿主 React 拥有，本插件不能搬节点，只能靠 CSS 让这一个条目回到标题行里
     until: 宿主给 Session panel 提供手机档的独立座位，或把 utilities 槽拆出单一动作位——届时删本块
     test: tests/a2-header-gating.test.ts
  */
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerUtilities"]:has([data-session-panel-toggle]) {
    display: flex !important;
    margin-left: 8px !important;
    margin-right: 46px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerUtilities"] > :not([data-slot]):not([data-session-panel-toggle]),
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-slot="conversation.session.header.utilities"] > :not([data-session-panel-toggle]):not(:has([data-session-panel-toggle])) {
    display: none !important;
  }
  /* Keep position:relative on the toggle so inset:-8px ::after never falls back to header. */
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-session-panel-toggle] {
    position: relative !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-session-panel-toggle]::after {
    content: '' !important;
    position: absolute !important;
    inset: -8px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header[data-mobile-nav-has-session-panel] [class*="_titleCluster"] {
    margin-right: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-mobile-nav="toggle"] {
    position: absolute !important;
    left: 8px !important;
    top: auto !important;
    bottom: auto !important;
    z-index: 2 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-mobile-nav="files"] {
    position: absolute !important;
    right: 8px !important;
    left: auto !important;
    top: auto !important;
    bottom: auto !important;
    z-index: 2 !important;
    width: 36px !important;
    height: 36px !important;
    flex: 0 0 36px !important;
  }
  /* Clear 0.2.2 mask-image on titleCluster so corner buttons outside its box stay painted. */
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] {
    -webkit-mask-image: none !important;
    mask-image: none !important;
    display: flex !important;
    flex-wrap: nowrap !important;
    flex: 1 1 auto !important;
    width: auto !important;
    max-width: none !important;
    min-width: 0 !important;
    min-height: 40px !important;
    padding-right: 0 !important;
    margin-right: 46px !important;
    gap: 0 4px !important;
    justify-content: flex-start !important;
    align-items: center !important;
    overflow-x: auto !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] > [class*="_headerActions"] {
    position: static !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] :is(button, [role="button"]) {
    min-width: 0 !important;
    min-height: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] > [class*="_crumbs"] {
    flex: 1 1 auto !important;
    width: auto !important;
    min-width: 72px !important;
    max-width: none !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    min-height: 0 !important;
    padding-right: 0 !important;
    overflow: visible !important;
    text-overflow: ellipsis;
    white-space: nowrap !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_crumbs"] [class*="_crumbCurrent"] {
    flex: 0 1 auto !important;
    width: auto !important;
    min-width: 0 !important;
    max-width: 100px !important;
    overflow-x: auto !important;
    overflow-y: hidden !important;
    text-overflow: clip !important;
    white-space: nowrap !important;
    text-align: left !important;
    justify-content: flex-start !important;
    touch-action: pan-x !important;
    overscroll-behavior-x: contain !important;
    -webkit-overflow-scrolling: touch;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_crumbs"] [class*="_crumbSeg"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    justify-content: flex-start !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerActions"] {
    display: flex !important;
    align-items: center;
    box-sizing: border-box;
    flex: 0 0 auto !important;
    width: auto !important;
    min-width: 0;
    max-width: none !important;
    min-height: 36px !important;
    margin-left: auto !important;
    padding: 0 !important;
    border-top: 0 !important;
    justify-content: flex-end !important;
    gap: 4px !important;
    overflow-x: auto !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_label"]:has(> svg) {
    order: 1;
    flex: 0 1 auto;
    min-width: 0;
    max-width: min(38vw, 220px);
    display: block;
    position: relative;
    box-sizing: border-box;
    padding-left: 18px;
    padding-right: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_label"]:has(> svg) > svg {
    position: absolute !important;
    left: 0 !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-team-action][class*="_root"] {
    flex: 0 1 auto !important;
    min-width: 28px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [role="tablist"] {
    flex-wrap: nowrap;
    gap: 0 16px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    touch-action: pan-x;
    box-sizing: border-box !important;
    width: 100% !important;
    margin-top: 4px !important;
    padding-right: 8px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [role="tablist"] > button {
    flex-shrink: 0;
    white-space: nowrap;
    scroll-snap-align: start;
  }
  /* Shared row floor: unanchored header:has(> *) intentionally covers ask-question cards too. */
  [data-mobile-nav="frame"] [data-phase] header:has(> *) {
    min-height: 0 !important;
    grid-template-rows: minmax(36px, auto) minmax(32px, auto) !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [role="tab"] {
    min-height: 32px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header,
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header * {
    scrollbar-width: none !important;
    -ms-overflow-style: none !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header::-webkit-scrollbar,
  [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header *::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
  /* Phone-tier overrides (<=767px + coarse); html body beats App injected sheet. */
  @media (width < 768px) and (pointer: coarse) {
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header {
      grid-template-rows: auto auto !important;
      row-gap: 3.5px !important;
    }
    html [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleRow"] {
      height: auto !important;
      min-height: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] {
      margin-right: 34px !important;
      gap: 0 6px !important;
      min-height: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] > [class*="_headerActions"] {
      min-height: 0 !important;
    }
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_titleCluster"] {
      overflow: visible !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_crumbs"] [class*="_crumbCurrent"] {
      max-width: 100% !important;
      overflow-x: hidden !important;
      text-overflow: ellipsis !important;
      touch-action: pan-y pinch-zoom !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerActions"] {
      gap: 6px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-mobile-nav="files"] {
      right: 4px !important;
      width: 30px !important;
      height: 30px !important;
      flex: 0 0 30px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_headerUtilities"]:has([data-session-panel-toggle]) {
      margin-right: 34px !important;
    }
    /* @patch
       id: preset-invisible-capsule
       for: 宿主 SVAs4q_label 智能体预设 chip 的外包裹层
       why: 该 chip 的图标是 position:absolute 贴左缘，给本体加内边距会让文字与图标叠上；只能加一层绝对定位外壳
       until: 宿主给预设 chip 自身加上左右内边距（本外壳与 margin 一并删）
       test: tests/a2-header-gating.test.ts
    */
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="SVAs4q_label"] {
      position: relative !important;
      margin-right: 2px !important;
      flex: 0 1 auto !important;
      min-width: 0 !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      border-radius: 999px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="SVAs4q_label"]::before {
      content: '' !important;
      position: absolute !important;
      inset: -1px -5px !important;
      border-radius: 999px !important;
      background: transparent !important;
      pointer-events: none !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-team-action][class*="_root"] > button,
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="VoX2oq_trigger"] {
      padding-left: 2px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-team-action][class*="_root"] {
      left: 3px !important;
    }
    /* Keep tabs single-row and unclipped (host tab hit-area uses negative top margin). */
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_tabs"] {
      padding-left: 8px !important;
      margin-top: 0 !important;
      margin-bottom: 0 !important;
    }
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_tabs"] {
      overflow: visible !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
    }
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-conversation-tabs][role="tablist"] {
      height: auto !important;
      min-height: 0 !important;
      margin-top: 0 !important;
      overflow: visible !important;
      align-items: flex-end !important;
      flex: 1 1 auto !important;
      min-width: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="viewsMoreAnchor"] {
      flex: 0 0 auto !important;
    }
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-conversation-tabs][role="tablist"] > button[role="tab"],
    html body [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-conversation-tabs] > button[class*="_tab"]:not([class*="_tabs"]) {
      --dsh-tab-hit-inline: 0px;
      margin-left: 0 !important;
      margin-right: 0 !important;
      padding: 6px 0 3px !important;
    }
    html [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [class*="_tab"]:not([class*="_tabs"]) {
      padding-top: 0 !important;
      align-self: flex-end !important;
    }
    [data-mobile-nav="frame"] [data-phase] header:has(> *) {
      grid-template-rows: minmax(36px, auto) minmax(26px, auto) !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [role="tab"] {
      min-height: 26px !important;
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    [data-mobile-nav="frame"] [data-phase] header:has(> *) {
      grid-template-rows: minmax(36px, auto) minmax(24px, auto) !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [role="tab"] {
      min-height: 24px !important;
    }
  }
  /* @patch
     id: composer-seat-above-header
     for: dsh-client-ui-conversation 0.2.1 的 composer 座位（[class*="_composerSeat"]，position:sticky; bottom:0）+ 本插件顶栏规则（header.wSkVaW_header 的 z-index:10 与不透明底）
     why: 宿主没把「座位 vs 顶栏」的层叠关系暴露成槽位或变量，而插件又必须让顶栏盖住消息流（否则消息从标题行底下透出），键盘压矮的横屏里只能由插件给座位让位；触发条件是实测几何，CSS 媒体查询写不出设备无关的阈值，故层叠覆盖只在本效果置标记时生效
     until: 宿主把 composer 做成独立浮层（座位自带高于顶栏的层叠层）或提供座位/顶栏之间的层叠契约 —— 届时整块删除
     test: tests/composer-clearance.test.ts
  */
  [data-mobile-nav="frame"][data-mobile-nav-composer-tight] [class*="_composerSeat"] {
    z-index: 31 !important;
  }
  /* Yield dock row only in landscape; portrait keeps full composer height. */
  @media (orientation: landscape) {
    [data-mobile-nav="frame"][data-mobile-nav-composer-tight] [class*="_composerSeat"] [data-composer-dock] {
      display: none !important;
    }
  }
  /* Stats row: flex-start avoids left-side clipping under overflow; tighten gaps. */
  [data-mobile-nav="frame"] [data-phase] [data-mobile-nav="stats"] {
    justify-content: flex-start !important;
    gap: 6px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-mobile-nav="stats"] [class*="_sep"] {
    margin: 0 2px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-mobile-nav="stats"] [class*="_pill"] {
    padding-left: 6px !important;
    padding-right: 6px !important;
  }
  /* Unfolded context ring in dock row: keep bare ring right-aligned, hide percentage. */
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock][data-mobile-nav-has-stat] {
    gap: 8px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] > [data-mobile-nav="stats"] {
    flex: 1 1 auto !important;
    width: auto !important;
    gap: 12px !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] [data-composer-stat] {
    margin: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] [data-composer-stat] [class*="_pill"] {
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] > [data-mobile-nav-ring-host] {
    flex: 0 0 auto !important;
    margin-left: auto !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] > [data-mobile-nav-ring-host] button {
    padding: 0 !important;
    gap: 0 !important;
    position: relative !important;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] > [data-mobile-nav-ring-host] button::after {
    content: "";
    position: absolute;
    inset: -8px -6px;
  }
  [data-mobile-nav="frame"] [data-phase] [data-composer-dock] > [data-mobile-nav-ring-host] button > span {
    display: none !important;
  }
  /* Model selector chip (_7KE1Ra_): icon-only <=767px, wider budget on tablets. */
  @media (width < 768px) {
    [data-mobile-nav="frame"] [data-phase] [data-composer-card] > [class*="_row"] {
      --dsh-composer-model-text-display: none;
      --dsh-composer-model-icon-display: block;
    }
    [data-mobile-nav="frame"] [data-phase] [class*="_7KE1Ra_trigger"] {
      padding: 0 !important;
      gap: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] [class*="_7KE1Ra_chevron"] {
      margin-left: 0 !important;
    }
  }
  [data-mobile-nav="frame"] [data-phase] [class*="_7KE1Ra_trigger"] {
    max-width: min(360px, 60cqw) !important;
  }
  /* --- Settings dialog on mobile ---
     Keep fixes the host fullscreen form lacks (clear export max-width cap,
     safe-area padding, hairline nav scrollbar, hidden settings.action, 44px close hit). */
  @media (width < 768px) and (pointer: coarse) {
    [data-shortcut-modal="settings"] {
      max-width: none !important;
      box-sizing: border-box !important;
      padding-top: env(safe-area-inset-top, 0px) !important;
    }
    [data-shortcut-modal="settings"] [class*="_navList"] {
      scrollbar-width: thin !important;
      -webkit-overflow-scrolling: touch;
    }
    [data-shortcut-modal="settings"] [class*="_navList"]::-webkit-scrollbar {
      display: block !important;
      height: 2px !important;
    }
    [data-shortcut-modal="settings"] [class*="_navList"]::-webkit-scrollbar-thumb {
      background: var(--dsw-alias-border-l2, rgba(0, 0, 0, .22)) !important;
      border-radius: 1px !important;
    }
    [data-shortcut-modal="settings"] [class*="_navList"]::-webkit-scrollbar-track {
      background: transparent !important;
    }
  }
  [data-mobile-nav-modal-overlay="settings"] > [class*="_mask"] {
    animation: dsh-web-mobile-fade .18s var(--ds-ease-out, ease-in-out);
  }
  @media (prefers-reduced-motion: reduce) {
    [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet],
    [data-mobile-nav-modal-overlay="settings"] > [class*="_mask"] {
      animation: none !important;
    }
  }
  [aria-modal="true"][data-mobile-nav-plain-modal] {
    max-width: calc(100vw - 32px);
  }
  /* @patch
     id: image-lightbox-fullbleed
     for: dsh-client-ui-primitives ImageLightbox（role=dialog + aria-modal=true，stage 末孩子是关闭按钮）
     why: 宿主遮罩自身是 fixed inset:0，却被上方「非设置形状弹层」的 max-width 收窄规则与 misc.css 平板档 720px 居中规则命中，右侧漏画且不拦点击
     until: 宿主给灯箱提供独立的 data-* 标记或自带移动端铺满形态，届时删本块
     test: tests/css-rules.test.ts
  */
  /* Leading div lifts specificity above plain modal cap and misc tablet rules; single-level :has(). */
  div[role="dialog"][aria-modal="true"]:has(> :first-child > img) {
    left: 0 !important;
    right: 0 !important;
    width: auto !important;
    max-width: none !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    touch-action: none !important;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navList"] {
    flex: 1 1 auto;
    min-width: 0;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    overflow-x: auto !important;
    overflow-y: hidden !important;
    gap: 6px;
    margin-right: 42px;
    scrollbar-width: thin;
    -webkit-overflow-scrolling: touch;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navList"]::-webkit-scrollbar {
    height: 2px !important;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navList"]::-webkit-scrollbar-thumb {
    background: var(--dsw-alias-border-l2, rgba(0, 0, 0, .22)) !important;
    border-radius: 1px !important;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navList"]::-webkit-scrollbar-track {
    background: transparent !important;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navCell"] {
    flex: 0 0 auto !important;
    white-space: nowrap !important;
    padding: 6px 8px !important;
    gap: 6px !important;
    font-size: 13px !important;
    justify-content: flex-start !important;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :first-child [class*="_navCell"] svg {
    width: 14px !important;
    height: 14px !important;
    flex: none !important;
  }
  [data-shortcut-modal="settings"] [data-slot="settings.action"] {
    display: none !important;
  }
  [data-shortcut-modal="settings"] > [class*="_header"] > button:last-child {
    position: relative;
  }
  [data-shortcut-modal="settings"] > [class*="_header"] > button:last-child::after {
    content: "";
    position: absolute;
    inset: -8px;
    border-radius: 50%;
  }
  [data-mobile-nav-modal] [class*="_cubeRow"] {
    gap: 6px;
  }
  [data-mobile-nav-modal] [class*="_cubeRow"] > * {
    flex: 1 1 0;
    flex-direction: row !important;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 10px 8px;
    min-height: 0;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :last-child {
    flex: 1 1 auto;
    min-height: 0;
  }
  [data-shortcut-modal="settings"][data-mobile-nav-settings-sheet] > :last-child > :last-child {
    padding: 0 12px 24px;
  }
  /* Shortcuts modal: top-anchored sheet sized off --dsh-web-mobile-vh (no keyboard resize jump),
     no fade animation, and search row hidden on phones to prevent autofocus IME flash. */
  [data-shortcut-modal="shortcuts"] {
    position: absolute !important;
    left: 8px !important;
    top: calc(env(safe-area-inset-top, 0px) + 12px) !important;
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    max-height: min(760px, calc(var(--dsh-web-mobile-vh, 100dvh) - 24px - env(safe-area-inset-top, 0px))) !important;
    transition: max-height .2s var(--ds-ease-out, ease-in-out);
    transform: none !important;
    border-radius: 14px !important;
    animation: none !important;
  }
  @media (width < 768px) {
    [data-shortcut-modal="shortcuts"] [class*="_searchRow"] {
      display: none !important;
    }
  }
  [data-mobile-nav-modal-overlay="shortcuts"] > [class*="_mask"]::after {
    animation: none !important;
    background: transparent !important;
  }
  /* @patch
     id: plugin-manager-card-tap-z
     for: dsh-client-ui-plugin-manager 的包卡片 / 行式条目 / item 卡（_cardOpen::after / _rowOpen::after）
     why: 宿主描述盒子在 DOM 中排在按钮之后且覆盖层未设 z-index，导致卡片只有加黑标题可点；只能抬高 ::after 并把卡片内交互件再抬一档
     until: 宿主给卡片覆盖层补齐高于描述盒子的 z-index，或整卡本身就是可点控件——届时删本块
     test: tests/css-rules.test.ts
  */
  li[data-plugin-package],
  li[data-plugin-row],
  li[data-plugin-item] {
    position: relative !important;
  }
  li[data-plugin-package] button[class*="_cardOpen"]::after,
  li[data-plugin-row] button[class*="_rowOpen"]::after,
  li[data-plugin-item] button[class*="_cardOpen"]::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    z-index: 1;
  }
  li[data-plugin-package] :is(button:not([class*="_cardOpen"]), a, input),
  li[data-plugin-row] :is(button:not([class*="_rowOpen"]), a, input),
  li[data-plugin-item] :is(button:not([class*="_cardOpen"]), a, input) {
    position: relative;
    z-index: 2;
  }

  /* @patch
     id: plugin-page-head-intro-follows-title
     for: dsh-client-ui-plugin-manager 的滚动联动页首（[data-plugin-bar][data-natural] 内的 title / intro / toolbar，0.3.0-rc.4）
     why: 宿主 header-scroll.ts 单独上移 title、把 intro 用 inline clip-path 裁掉，手机上标题与简介分离；inline 位移/裁切只能用 !important 覆盖
     until: 宿主把 title 与 intro 作为同一组移动（或提供不滚动的页首形态）——届时整块删除
     test: tests/css-rules.test.ts
  */
  section[data-plugin-panel] [data-plugin-bar][data-natural]:not(:has([data-plugin-header-part="tabs"])) [data-plugin-header-part] {
    translate: 0 calc(min(0px, var(--plugin-header-paint-height, var(--plugin-header-rest-height, 0px)) - var(--plugin-header-rest-height, 0px))) !important;
  }
  section[data-plugin-panel] [data-plugin-bar][data-natural]:not(:has([data-plugin-header-part="tabs"])) [data-plugin-header-part="intro"] {
    clip-path: none !important;
  }

  /* ---------- sidebar panel enter / exit (see effects/panel-exit.ts) ----------
     Separate keyframes from dsh-web-mobile-fade because ghostEnd listens by name. */
  @keyframes dsh-web-mobile-panel-in {
    from { opacity: .55; transform: translateX(100%); }
  }
  @keyframes dsh-web-mobile-panel-reveal {
    from { opacity: 0; transform: translateX(-14px); }
  }
  [data-mobile-nav="frame"][data-mobile-panel-open] > [data-mobile-nav="center"] > * > * {
    animation: dsh-web-mobile-panel-in .28s cubic-bezier(0, 0, .2, 1) backwards;
  }
  [data-mobile-nav="frame"][data-mobile-panel-exit]:not([data-mobile-panel-open]) > [data-mobile-nav="center"] > * > * {
    animation: dsh-web-mobile-panel-reveal .18s cubic-bezier(0, 0, .2, 1) backwards;
  }
  [data-mobile-nav="panel-ghost"] {
    position: fixed;
    inset: 0;
    z-index: 1200;
    pointer-events: none;
    overflow: hidden;
    background: var(--dsw-alias-bg-layer-1, #fff);
    animation: dsh-web-mobile-panel-ghost-out .28s cubic-bezier(.4, 0, .2, 1) both;
  }
  [data-mobile-nav="panel-ghost"] > * {
    width: 100%;
    height: 100%;
  }
  @keyframes dsh-web-mobile-panel-ghost-out {
    to { opacity: .72; transform: translateX(100%); }
  }
  /* Skip off-screen layout/paint for conversation messages (skip running/shimmer blocks). */
  [data-mobile-nav="frame"] [class*="scrollBody"] [data-slot="conversation.chat.flow"] > :not([data-chat-running]):not(:has([data-shimmer])) {
    content-visibility: auto;
    contain-intrinsic-size: auto 320px;
  }
  /* Skip off-screen layout/paint for document preview code lines (20px uniform row). */
  [data-mobile-nav="frame"] [class*="_textDocument"] [class*="_line"] {
    content-visibility: auto;
    contain-intrinsic-size: auto 20px;
  }
  @media (prefers-reduced-motion: reduce) {
    [data-mobile-nav="frame"][data-mobile-panel-open] > [data-mobile-nav="center"] > * > *,
    [data-mobile-nav="panel-ghost"],
    [data-mobile-nav="frame"][data-mobile-panel-exit]:not([data-mobile-panel-open]) > [data-mobile-nav="center"] > * > * {
      animation: none !important;
    }
  }

  /* ---------- DSHA integration: preset chip layout (inert on standard host) ---------- */
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor {
    order: 1;
    width: max-content;
    flex: 0 1 auto;
    min-width: 0;
    max-width: min(40vw, 130px);
    margin-left: auto;
  }
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"] {
    display: inline-flex !important;
    align-items: center;
    gap: 4px;
    width: 100%;
    max-width: 100%;
    height: 36px !important;
    min-height: 36px !important;
    padding: 0 4px;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 12px;
  }
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"] > svg {
    position: static !important;
    transform: none !important;
    flex: 0 0 auto;
  }
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"] > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"] > svg:last-of-type {
    transition: transform .12s;
  }
  [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"][aria-expanded="true"] > svg:last-of-type {
    transform: rotate(180deg) !important;
  }
  @media (prefers-reduced-motion: reduce) {
    [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor [data-dsha-agent-preset="header"] > svg:last-of-type {
      transition: none !important;
    }
  }
  @media (width < 768px) and (pointer: coarse) {
    [data-mobile-nav="frame"] [data-phase] header .dsha-preset-header-anchor {
      left: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] header[data-mobile-nav-has-team] .dsha-preset-header-anchor [data-dsha-agent-preset="header"] > span {
      max-width: 4em;
    }
  }
  /* Keep drawer session row ⋯ actions visible on touch; fold archive/pin shortcuts (#154). */
  [data-mobile-nav="frame"] [class*="sessionRow"] [class*="_rowActions"] {
    display: inline-flex !important;
  }
  [data-mobile-nav="frame"] [class*="sessionRow"] [class*="_rowActions"] :is([aria-label="归档会话"], [aria-label="取消归档"], [aria-label="置顶会话"], [aria-label="取消置顶"], [aria-label="Archive session"], [aria-label="Unarchive session"], [aria-label="Pin session"], [aria-label="Unpin session"]) {
    display: none !important;
  }

  /* Ask-question card header buttons: 4px hit expansion inside 12px gap. */
  [class*="Mbwy4a_headerActions"] {
    gap: 12px !important;
  }
  [class*="Mbwy4a_iconButton"] {
    position: relative;
  }
  [class*="Mbwy4a_headerActions"] [class*="Mbwy4a_iconButton"]::after {
    content: '';
    position: absolute;
    inset: -4px;
  }
  /* @patch
     id: ask-question-card-phone
     for: dsh-client-ui-user-questions 的 QuestionComposer.module.css（哈希前缀 Mbwy4a_：_frame / _card / _body / _header / _headerActions / _title 等）与其宿主 composerSeat
     why: 宿主卡片把 overflow-x 计算成 auto 且只给自定义回答框补了换行；60vh 定高在 adjustResize 的 WebView 上随软键盘缩，回答框因此被滚出 body 可视区。插件不能在宿主包里改这两件事，只能在自己的手机档样式表里收横轴、补换行、按实测可见带重算高度
     until: 宿主把 Mbwy4a_body 的 overflow-x 钉成 hidden/clip 并给五族文本补换行、或卡片自带「展开」形态与键盘感知定高 —— 届时整节删除
     test: tests/question-fullscreen.test.ts
  */
  [data-mobile-nav="frame"] [class*="Mbwy4a_body"] {
    min-width: 0;
    overflow-x: hidden !important;
  }
  [data-mobile-nav="frame"] [class*="Mbwy4a_title"],
  [data-mobile-nav="frame"] [class*="Mbwy4a_detail"],
  [data-mobile-nav="frame"] [class*="Mbwy4a_reviewNote"] {
    overflow-wrap: anywhere;
  }
  [data-mobile-nav="frame"] [class*="Mbwy4a_optionLabel"],
  [data-mobile-nav="frame"] [class*="Mbwy4a_description"] {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (width < 768px) and (pointer: coarse) {
    [data-mobile-nav="frame"] [class*="Mbwy4a_frame"] {
      padding-left: var(--dsh-composer-side-clearance, 16px) !important;
      padding-right: var(--dsh-composer-side-clearance, 16px) !important;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_header"]:not([class*="Mbwy4a_headerActions"]) {
      position: relative;
      padding: 10px 8px 0 12px !important;
    }
    /* Float action row top-right so question body takes full card width; 20px gap + +-10px hit = 44px targets. */
    [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] {
      position: absolute;
      top: 10px;
      right: 6px;
      gap: 20px !important;
      z-index: 1;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] [class*="Mbwy4a_iconButton"] {
      position: relative;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] [class*="Mbwy4a_iconButton"]::after {
      content: '';
      position: absolute;
      inset: -10px;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_headingBlock"] {
      flex: 1 1 100%;
      min-width: 0;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_eyebrow"] {
      margin-right: 116px;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_title"] {
      padding-top: 2px;
      font-size: 15px;
      line-height: 23px;
    }
    /* @patch
       id: question-card-single-scroll
       for: dsh-client-ui-user-questions 的 QuestionComposer（Mbwy4a_card > header + body + footer；
            宿主 card overflow:hidden、header flex-shrink:0、body 是唯一滚动区）
       why: 宿主让问题正文（header 里的 h2）不参与滚动，长问题会把 body 压成一条缝；
            插件不能改它的 DOM，只能把滚动区从 body 换成整张卡
       until: 宿主让 header 参与滚动或自己给长问题限高
       test: tests/question-fullscreen.test.ts
    */
    [data-mobile-nav="frame"] [class*="Mbwy4a_card"]:not([class*="Mbwy4a_cardMinimized"]) {
      overflow-x: hidden !important;
      overflow-y: auto !important;
      overscroll-behavior: contain;
      touch-action: pan-y pinch-zoom;
      scrollbar-width: none;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_card"]::-webkit-scrollbar {
      display: none;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_card"]:not([class*="Mbwy4a_cardMinimized"]) > [class*="Mbwy4a_body"] {
      flex: 0 0 auto !important;
      overflow: visible !important;
      overscroll-behavior: auto !important;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_card"]:not([class*="Mbwy4a_cardMinimized"]) > [class*="Mbwy4a_footer"] {
      position: sticky;
      bottom: -10px;
      z-index: 1;
      background: var(--dsw-specific-input-major);
      padding-top: 8px !important;
      padding-bottom: 10px !important;
      margin-top: 4px !important;
      margin-bottom: -10px !important;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_options"] {
      padding-left: 8px;
      padding-right: 8px;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_detail"] p {
      margin: 0 0 8px;
    }
    [data-mobile-nav="frame"] [class*="Mbwy4a_detail"] p:last-child {
      margin-bottom: 0;
    }
  }
  [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] [data-mobile-nav="question-expand"] {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: 0 0;
    color: var(--dsw-alias-label-tertiary);
    cursor: pointer;
  }
  [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] [data-mobile-nav="question-expand"]::after {
    content: '';
    position: absolute;
    inset: -10px;
  }
  [data-mobile-nav="frame"] [class*="Mbwy4a_headerActions"] [data-mobile-nav="question-expand"] svg {
    width: 14px;
    height: 14px;
  }
  [data-mobile-nav="frame"] [data-mobile-nav="question-expand"] .dsh-web-mobile-question-collapse {
    display: none;
  }
  [data-mobile-nav="frame"][data-mobile-nav-question-full] [data-mobile-nav="question-expand"] .dsh-web-mobile-question-expand {
    display: none;
  }
  [data-mobile-nav="frame"][data-mobile-nav-question-full] [data-mobile-nav="question-expand"] .dsh-web-mobile-question-collapse {
    display: block;
  }
  [data-mobile-nav="frame"][data-mobile-nav-question-full] [class*="Mbwy4a_frame"] {
    --dsha-mobile-question-band: calc(
      var(--dsha-mobile-visible-vh) - var(--mobile-nav-header-h) - var(--dsha-mobile-question-reserve, 0px)
    );
  }
  [data-mobile-nav="frame"][data-mobile-nav-question-full] [class*="Mbwy4a_card"]:not([class*="Mbwy4a_cardMinimized"]) {
    height: var(--dsha-mobile-question-band, auto);
    max-height: var(--dsha-mobile-question-band, min(60vh, 520px));
  }
  /* @patch
     id: zen-remote-header-yield
     for: dsh-zen-remote 2.2.5 的手机档 header reflow（headerActions 里注入 [data-mobile-nav="header-back"]，titleRow 改成 92px/1fr/92px 三栏，titleCluster 靠 display:contents 变成直系 grid 项）
     why: 本插件 0.2.x 块对 _titleCluster 的 display:flex !important 会打败 zen-remote 的 display:contents，集群退化成一个 92px 的 grid 项，再减 34px 预留只剩 58px，注入的 44px 返回键被 overflow-x:auto 裁掉；改 titleRow 列模板会把 zen-remote 的三栏整体压平、返回键落到右上，不能治根
     until: dsh-zen-remote 不再重排 header，或它改为不依赖 display:contents 的稳定槽位，届时删本块
     test: tests/a2-header-gating.test.ts
  */
  @media (width < 768px) and (pointer: coarse) {
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header[data-mobile-nav-has-back] [class*="_titleRow"] {
      padding-left: 0 !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header[data-mobile-nav-has-back] [class*="_titleCluster"] {
      display: contents !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header[data-mobile-nav-has-back] [class*="_titleCluster"] > [class*="_headerActions"] {
      margin-left: 0 !important;
      justify-content: flex-start !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header[data-mobile-nav-has-back] [class*="_titleCluster"] > [class*="_crumbs"] {
      overflow: hidden !important;
    }
  }
  /* @patch
     id: text-shimmer-decoration-off
     for: dsh-client-ui-primitives 0.3.0-rc.4 的 TextShimmer 活动态装饰层（[data-shimmer] 内的 [class*="_decoration"]）
     why: GeckoView 147 上其 mask-image 遮罩没有裁住装饰副本，整行高光副本叠在正文上形成重影；装饰层是纯视觉、aria-hidden 且 inert，隐藏不影响正文与无障碍
     until: 宿主遮罩在当前 GeckoView 正常渲染且实测无重影（或宿主提供移动端降级）——届时删本块
     test: tests/css-rules.test.ts
  */
  [data-mobile-nav="frame"] [data-shimmer] [class*="_decoration"] {
    display: none !important;
  }
  /* Phone chat flow spacing & composer row bottom breathing room. */
  @media (width < 768px) and (pointer: coarse) {
    [data-mobile-nav="frame"] [data-phase] [data-chat-running]:not(:first-child) {
      margin-top: 4px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-chat-running] [class*="_runningDivider"] {
      margin: 3px 0 4px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [class*="_scroll"][data-mobile-nav-has-flow] {
      padding-bottom: 6px !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-chat-flow-kind="turn-tail"] {
      margin-top: 4px !important;
    }
    [data-mobile-nav="frame"] [data-phase="active"] [data-composer-card] [class*="_row"][data-mobile-nav-has-trailing] {
      padding-bottom: 6px !important;
    }
  }
  /* Phone composer button sizing (30px round keys, 18px icons) and unified secondary color. */
  @media (width < 768px) and (pointer: coarse) {
    [data-phase] [data-composer-card] > [class*="_row"] [class*="_add"] {
      width: 30px !important;
      min-width: 30px !important;
      height: 30px !important;
      min-height: 30px !important;
    }
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_primary"],
    [class*="_trailing"] > [class*="_primary"] {
      width: 30px !important;
      min-width: 30px !important;
      height: 30px !important;
      min-height: 30px !important;
      transform: none !important;
    }
    [data-mobile-nav="frame"] [data-phase] [data-composer-card] [data-mobile-nav="file-upload"] {
      width: 30px !important;
      min-width: 30px !important;
      max-width: 30px !important;
      height: 30px !important;
      min-height: 30px !important;
      margin-left: -9px !important;
    }
    [data-phase] [data-composer-card] > [class*="_row"] [class*="_add"] svg,
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_primary"] svg,
    [class*="_trailing"] > [class*="_primary"] svg,
    [data-mobile-nav="frame"] [data-phase] [data-composer-card] [data-mobile-nav="file-upload"] svg {
      width: 18px !important;
      height: 18px !important;
    }
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_tools"] > [class*="_modes"] [class*="_triggerIcon"],
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_tools"] > [class*="_modes"] [class*="_triggerIcon"] svg,
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [class*="_triggerIcon"],
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] button[class*="_trigger"]:not([aria-haspopup]) svg {
      width: 18px !important;
      height: 18px !important;
    }
    [data-phase] [data-composer-card] > [class*="_row"] [class*="_add"],
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] [class*="_triggerAnchor"] > button,
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_tools"] > [class*="_modes"] [class*="_trigger"],
    [data-phase] [data-composer-card] > [class*="_row"] > [class*="_trailing"] > [class*="_root"] > [class*="_trigger"],
    [data-mobile-nav="frame"] [data-phase] [data-composer-card] [data-mobile-nav="file-upload"] {
      color: var(--dsw-alias-label-secondary) !important;
    }
  }
}
`