import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ObservableSnapshot, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { SlotCore, SlotMap } from '@deepseek-ai/dsh-client-ui-slots/client'
import { MobileNavToggle } from './components/MobileNavToggle.tsx'
import { ComposerFileButton } from './components/ComposerFileButton.tsx'
import { openFilesPanel } from './components/open-files-panel.ts'
import type { SidebarRightFilesService } from './components/open-files-panel.ts'
import { MOBILE_CSS } from './styles/index.ts'

import { installFrameController, installPhoneChrome } from './effects/phone-chrome.ts'
import { addReconcilerTask, installReconciler } from './effects/reconciler-adapter.ts'
import { createStatsLineTask } from './effects/stats-line.ts'
import { createDrawerLayerTask } from './effects/drawer-layer.ts'
import { createDrawerSessionLogTask } from './effects/drawer-session-log.ts'
import { createDrawerQuickSettingsTask } from './effects/drawer-quick-settings.ts'
import { installGestureSetting } from './effects/gesture-toggle.ts'
import { createHasGateMarkersTask } from './effects/has-gate-markers.ts'
import { createImageLightboxZoomTask } from './effects/image-lightbox-zoom.ts'
import { installDrawerOpenMarker, installRightDrawerMarker } from './effects/drawer-markers.ts'
import { installSelectionChromeYield } from './effects/selection-chrome.ts'
import { installOverlayInteractions, toggleDrawer } from './effects/drawer-close.ts'
import { installSidebarSwipe } from './effects/sidebar-swipe.ts'
import { installDrawerPrewarm } from './effects/drawer-prewarm.ts'
import { installSessionMenuDelete } from './effects/session-menu.ts'
import { installComposerKeyboardGuard } from './effects/composer-keyboard-guard.ts'
import { installComposerClearance } from './effects/composer-clearance.ts'
import { installDocumentScrollLock } from './effects/document-scroll-lock.ts'
import { installQuestionFullscreen } from './effects/question-fullscreen.ts'
import { installChatJump } from './effects/chat-jump.ts'
import { installComposerPlusToggle } from './effects/composer-plus-toggle.ts'
import { installPluginHeaderIntro } from './effects/plugin-header-intro.ts'
import { installTabletQuickSettings } from './effects/tablet-quick-settings.ts'
import { installComposerPasteGuard } from './effects/composer-paste-guard.ts'
import { installComposerEnterNewline } from './effects/composer-enter-newline.ts'
import { installFocusGestureGuard } from './effects/focus-gesture-guard.ts'
import { installDrawerJankBypass } from './effects/drawer-jank-bypass.ts'
import { installComposerFilePicker } from './effects/composer-file-picker.ts'
import { installAttachmentMention } from './effects/attachment-mention.ts'
import { installFileShare } from './effects/file-share.ts'
import { createPanelExit, installPanelRowExit } from './effects/panel-exit.ts'
import { installDebugBadge } from './debug.ts'
import { NS, en, zh } from './i18n/locales.ts'
import type { MobileNavKey } from './i18n/locales.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    slots: SlotCore & {
      inject<K extends keyof SlotMap & string>(key: K, register: () => () => void): () => void
    }
    sessions: {
      list: ObservableSnapshot<{ byId: Record<string, unknown> }>
      binding(id: string): { session: { getSnapshot(): { hasMore?: boolean; loadingOlder?: boolean }; loadOlder(): Promise<void> } } | undefined
    }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Directory-drawer controls copy. */
    'dshWebMobileNav': MobileNavKey
  }
  interface SessionStandardProps {
    sessionId: string
    useSession: SnapshotSelectorHook<{ readonly subagent: unknown }>
  }
}

/**
 * Required services (cordis fiber inject — the loader passes all module exports
 * as an object plugin). `inject` is a HARD dependency: a missing service stops
 * the whole plugin from loading, so nothing may be listed here that the client
 * does not actually read (issue #86 removed the never-read `workspaces`).
 */
export const inject = ['slots', 'layout', 'locale', 'sessionLogDownload', 'sessions']

/**
 * How long a remembered scroll position stays usable (see {@link restoreConversationScroll}).
 * The gap between our teardown and re-apply is one dynamic import inside the host's
 * client-modules queue — well under a second in practice; ten is generous.
 */
const SWAP_RESTORE_MS = 10_000

type SavedScroll = { top: number; savedAt: number; url: string }
const scrollWindow = window as Window & {
  __dshaMobileScrollState?: WeakMap<HTMLElement, SavedScroll>
  /** Last known conversation offset, independent of the scroller's identity. */
  __dshaMobileLastScroll?: SavedScroll
}
const scrollState = scrollWindow.__dshaMobileScrollState instanceof WeakMap
  ? scrollWindow.__dshaMobileScrollState
  : (scrollWindow.__dshaMobileScrollState = new WeakMap<HTMLElement, SavedScroll>())

// 宿主自己写在会话滚动区上的 [data-conversation-scroll] 打头（2026-11-04 热换后对话弹到顶，内置 3.2.2 同样）：
// effect 按后注册先清理（cordis clear() 反序），frame 标记归后注册的 reconciler 所有、先被摘掉，
// 只靠它的话卸载时 0 命中、什么也没存下。
function conversationScrollers(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-conversation-scroll], [data-mobile-nav="frame"] [class*="scrollBody"]')]
}

/**
 * Where the conversation was scrolled to, independent of the element.
 *
 * The per-element WeakMap below only survives a stylesheet swap, where the
 * scroll body keeps its identity. A hot swap that re-renders the tree (the
 * host re-imports the client module) replaces the node, and the frame marker
 * the scroller query keys on is only applied by a reconciler task on the NEXT
 * frame — so the old restore found nothing and the conversation stayed at 0.
 * Field data 2026-10-30 (phone beacon): convTop 5546 -> 0 within one second of
 * a plugin re-apply, with no pointer or key event in between; the owner's
 * 「时不时跳到上文很久以前的内容」 is exactly that.
 */
function rememberConversationScroll(): void {
  for (const element of conversationScrollers()) {
    if (element.scrollTop > 0) {
      const saved = { top: element.scrollTop, savedAt: Date.now(), url: location.href }
      scrollState.set(element, saved)
      scrollWindow.__dshaMobileLastScroll = saved
    } else scrollState.delete(element)
  }
}

function restoreConversationScroll(): void {
  // Same node (stylesheet-only swap): the cheap path.
  for (const element of conversationScrollers()) {
    const saved = scrollState.get(element)
    scrollState.delete(element)
    if (!saved || Date.now() - saved.savedAt > SWAP_RESTORE_MS || saved.url !== location.href) continue
    requestAnimationFrame(() => {
      if (element.isConnected && saved.url === location.href &&
        Date.now() - saved.savedAt <= SWAP_RESTORE_MS && element.scrollTop === 0)
        element.scrollTop = saved.top
    })
  }
  // Remounted tree (plugin re-apply): retry until the new scroller exists, has
  // content, and the frame marker is in place. Bounded, and it never fights a
  // scroll the user started — it only writes while the scroller sits at 0.
  const saved = scrollWindow.__dshaMobileLastScroll
  if (saved === undefined) return
  let tries = 0
  const attempt = (): void => {
    tries += 1
    if (saved.url !== location.href || Date.now() - saved.savedAt > SWAP_RESTORE_MS) return
    const element = document.querySelector<HTMLElement>('[class*="scrollBody"]')
    if (element !== null && element.scrollTop === 0 && element.scrollHeight >= saved.top + element.clientHeight) {
      element.scrollTop = saved.top
      return
    }
    if (tries < 30) requestAnimationFrame(attempt)
  }
  requestAnimationFrame(attempt)
}

/**
 * Mobile-adaptive shell, browser half: injects the mobile stylesheet, then
 * contributes the directory toggle to the session header and the backdrop +
 * floating button to the shell overlay.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-web-mobile: dictionaries')

  ctx.effect(() => {
    // 先清掉可能残留的同 id 样式表。
    // 2026-09-23：app 的 P8 自愈会把 client.js 换回上游版、页面里也随之挂着
    // **上游那份 CSS**；我们重新部署产物后，只 append 不清旧的话，页面里那份旧表
    // 仍然压在上面（实测：开关/权限图标/头部留白改完"看着没生效"）。
    // 本插件是原地热重载（不整页刷新），所以这一步必须自己保证"页面里的样式表
    // 就是当前产物里的这一份"。
    for (const stale of document.querySelectorAll('style[data-plugin-css="dsh-web-mobile/mobile.css"]')) {
      stale.remove()
    }
    const tag = document.createElement('style')
    tag.dataset.plugin = 'dsh-web-mobile'
    tag.dataset.pluginCss = 'dsh-web-mobile/mobile.css'
    tag.textContent = MOBILE_CSS
    document.head.appendChild(tag)
    // Keep this stylesheet last in <head> so its overrides win over the
    // host UI's own styles (some host rules also use !important).
    setTimeout(() => {
      if (tag.isConnected) document.head.appendChild(tag)
    }, 0)
    // 热换后的滚动回位（2026-10-07 店主：「聊到一半突然闪到最上面」）。
    // 宿主热换插件走 client-modules.replace()：tearDown → import → refresh，
    // 我们这张表在窗口里会**整个消失**，长会话的 content-visibility 估算与布局
    // 翻转会让 Chromium 把会话滚动区重锚到顶部。卸载前记下位置、重挂后回填。
    restoreConversationScroll()
    return () => {
      rememberConversationScroll()
      tag.remove()
    }
  }, 'dsh-web-mobile: styles')

  // 宽屏触屏（平板 ≥768）：只补一颗一键设置齿轮，布局仍交给宿主原生。
  installTabletQuickSettings(ctx)

  // 侧滑手势总开关（issue #297）：迁移至官方 settings.general.group.interaction.item 槽。
  installGestureSetting(ctx)

  // 优先走宿主 sidebarRight.openTab('files')（保持已开面板不误关），无 surface/抛错时回退 DOM。
  const openFiles = (): boolean =>
    openFilesPanel(undefined, ctx.get('sidebarRight') as SidebarRightFilesService | undefined)


  // Leaving a sidebar panel. The host's panels replace the main area and ship
  // no way back, so every exit route (system back, re-tapping the selected
  // panel row, the FAB) shares this one action.
  const panelExit = createPanelExit(ctx.layout)

  // Shared mobile infrastructure: frame marker ownership and the single
  // full-tree reconciler. Installed inside one effect so a plugin reload in
  // the same JS environment tears the whole reconciler down and rebuilds it.
  ctx.effect(() => {
    const t = ctx.locale.bind(NS)
    const stops = [
      installFrameController(),
      installReconciler(ctx),
      addReconcilerTask(createStatsLineTask()),
      addReconcilerTask(createDrawerLayerTask(t, () => toggleDrawer(ctx), panelExit)),
      addReconcilerTask(panelExit.task),
      addReconcilerTask(createDrawerSessionLogTask(ctx)),
      addReconcilerTask(createDrawerQuickSettingsTask(ctx)),
      addReconcilerTask(createHasGateMarkersTask()),
      addReconcilerTask(createImageLightboxZoomTask()),
      // Last: stop the tasks before releasing the exit instance they drive.
      () => panelExit.dispose(),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, 'dsh-web-mobile: reconciler infrastructure')

  // Right drawer push: the phone poses used to key on whole-tree relational
  // selectors over the host's right panel. This mirrors the same signal onto a
  // frame marker (see effects/drawer-markers.ts), so CSS matches a local
  // attribute instead of walking the conversation tree on every flip.
  installRightDrawerMarker(ctx)

  // Left drawer open state: mirror the frame's collapsed flag onto a direct
  // body attribute so the four z-band gates match in constant time instead of
  // walking the whole conversation tree via `body:has(...)` on every flip
  // (see effects/drawer-markers.ts).
  installDrawerOpenMarker(ctx)

  // Selection handle drag: while a conversation selection is live the header drops
  // out of the hit test, so the native extent stays local instead of snapping to the
  // flow's first item and revealing it (teleporting to the top of the session).
  installSelectionChromeYield(ctx)



  // Drawer close interactions: Escape and navigation taps inside the drawer.
  installOverlayInteractions(ctx)

  // Sidebar panel exit: re-tapping the already-selected panel row returns to
  // the conversation (the system-back route is a reconciler task; both call the
  // same action).
  installPanelRowExit(ctx, panelExit.exit)

  // Session deletion, injected into each session row's ⋯ menu (beside
  // rename / fork / archive) with a confirm dialog. Mobile-only.
  installSessionMenuDelete(ctx)

  // Sidebar swipe gestures: edge swipe-in opens the drawer, content swipe-out
  // closes it (release-classified, zero inline transforms — A 档). Since
  // 2026-09-13 the layer also owns the right-edge files gesture (leftward
  // opens the files panel via openFilesPanel, rightward closes whatever is
  // on top — the panel or the drawer); a leftward stroke never collapses
  // anything.
  // Must pass bare openFilesPanel (toggle semantics), not openFiles: openTab('files')
  // keeps an already-open panel open and breaks rightward swipe-to-close.
  installSidebarSwipe(ctx, openFilesPanel)

  // Idle prewarm: one invisible open→close per drawer during the first idle
  // window, so the first REAL open is warm instead of a ~1s main-thread mount.
  // Prewarm MUST receive bare openFilesPanel (toggle semantics) so the second
  // call closes the right drawer instead of keeping it open via openTab('files').
  installDrawerPrewarm(ctx, openFilesPanel)

  // iOS: tapping the composer's send/stop/+ buttons must not re-raise the
  // dismissed keyboard (upstream keepFocus focuses the editor on mousedown).
  installComposerKeyboardGuard(ctx)
  // Keyboard-shrunken landscape (issue #245): the sticky composer seat's editing
  // row lands inside the opaque, z-index-30 conversation header, so the input
  // box is covered until the page reloads. Measure the band and let the CSS
  // outrank the header while it is covered.
  installComposerClearance(ctx)
  installDocumentScrollLock(ctx)
  // Ask-question card (owner report 2026-10-25): a manual expand/collapse control
  // in the card header turns the answer area into the whole visible band
  // (the host's 60vh ceiling collapses with the keyboard), and the answer field
  // is scrolled back into the card body when it is covered.
  installQuestionFullscreen(ctx)
  // Conversation jump keys (issue #299): four small arrows on the conversation
  // edge that appear while the reader scrolls and retire when they stop. Steps
  // through user prompts, fetches history for the first prompt, and returns to
  // the live tail through the host's own control.
  installChatJump(ctx)
  installComposerPlusToggle(ctx)
  // 插件管理页滚动收起时，标题和简介要一起移动（见 plugin-header-intro.ts 的说明）。
  installPluginHeaderIntro(ctx)

  // Multi-line paste after an IME commit keeps only the first line (host
  // Lexical routes Android's insertText paste through the text-insertion
  // command). Re-dispatch those as a paste event; mobile-only.
  installComposerPasteGuard(ctx)

  // Soft-keyboard Enter inserts a newline instead of sending (owner 2026-11-05):
  // phone keyboards have no Shift, so the host's Enter-to-send left no way to
  // break a line. Send stays on the button; Ctrl/Cmd+Enter still sends.
  installComposerEnterNewline(ctx)

  // Only a real tap on a text field may raise the soft keyboard (owner
  // 2026-11-05): every host flow that focuses a field programmatically (mount
  // autoFocus, returning from a subpage, switching tabs) otherwise pops the IME
  // over the page.
  installFocusGestureGuard(ctx)
  installDrawerJankBypass(ctx)

  // Composer paperclip (owner report 2026-10-06): the system file picker is the
  // wrong shape and cannot pick "images only", so the tap opens the plugin's own
  // two-option sheet (上传图片 / 上传附件) and hands the choice back to the host's
  // hidden input. Intake stays fully host-owned.
  installComposerFilePicker(ctx)

  // @ menu 「本次附件」: mention the composer's draft attachments as locked chips.
  installAttachmentMention(ctx)

  installPhoneChrome(ctx)

  // Mobile file sharing: Files-tree row buttons + preview header button
  // (official 0.2.0 slots), share sheet with download fallback.
  installFileShare(ctx)

  // Debug badge (?mobile-nav-debug=1): live state overlay for phone-side
  // repros. No-op without the query param (docs: README, AGENTS.md).
  installDebugBadge(ctx)

  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
    name: 'conversation.session.header.actions',
    id: 'mobile-nav-toggle',
    order: 10,
    locale: NS,
    inject: () => ({
      toggleSidebar: () => toggleDrawer(ctx),
      openFiles,
    }),
  }, MobileNavToggle))

  // Session log download lives in the drawer brand row as an icon (issue #225):
  // the reconciler task in effects/drawer-session-log.ts injects it there, so
  // the drawer footer no longer carries a plugin row.

  // Composer file entry (0.1.6 host): the host deleted the paperclip attach
  // button, leaving the 「文件」row inside the "+" listbox as the only file
  // entry. Re-add a permanent one in the host's own conversation.input.left
  // seat (inside the tools lane, beside the plus button). It triggers the
  // host's hidden input[type=file] — the same fileInputRef.current.click()
  // the host's own command runs — so intake validation, upload and the
  // availability policy stay host-owned.
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left',
    id: 'mobile-nav-file-upload',
    order: 10,
    locale: NS,
    inject: () => ({}),

  }, ComposerFileButton))
}

// Type-only augmentation imports: pull the layout / conversation / sidebar /
// settings SlotMap merges and the sessions service typing into this program
// without any runtime import (the sessionLogDownload augmentation lives in
// effects/drawer-session-log.ts, which reads that service).
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
