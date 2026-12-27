import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ILayout } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ReconcilerTask } from '../core/reconciler-core.ts'
import { getFrame } from '../platform/frame.ts'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { drawerTransitionRemainingMs } from '../platform/drawer-open.ts'

/**
 * Sidebar panel exit.
 *
 * The host's sidebar panels REPLACE the main area (`ctx.layout.selectPanel(id)`),
 * and the host ships no way back out of one: `PanelRow.onClick` is just
 * `selectPanel(id)` (tapping the already-selected row stays on the panel), and
 * the only caller of `selectPanel(null)` in the whole host is
 * `workspace.replaceMain` — i.e. opening a session. So on a phone, once the
 * drawer row puts you on the plugin-manager page, that page is a dead end
 * unless you already know to open the drawer and pick a session.
 *
 * Three exits, roughly in the order a phone user reaches for them:
 *  1. the system back key / back gesture (popstate) — the returned task
 *  2. tapping the already-selected panel row again — installPanelRowExit
 *  3. the top-left FAB, which reads as 「返回会话」 at the panel root and as
 *     「返回」 on a panel subpage — see createDrawerLayerTask in
 *     drawer-layer.ts
 *
 * All three funnel through the same `exit`, so they cannot drift apart.
 *
 * Panels can have SUBPAGES (2026-10: the plugin manager's 「更多」 list and its
 * three detail roots). Those are component state inside the panel — they add no
 * history entry and expose no service face — but the host does render its own
 * 「返回上一级」 control for them (list: the moreBack button in the more head;
 * detail: the crumb button). So the FAB and the system back go through back
 * first: click that host control one level at a time, and only fall back to
 * exit when no subpage control is on screen. Without it a single back press
 * on a detail page closed the whole panel.
 *
 * History entries are pushed BEFORE a back press and never after one: this
 * WebView drops a pushState issued in the same task as a same-document
 * traversal (measured 2026-10-20 three ways). The panel pushes one entry for
 * itself and one more for each subpage level it descends into, so every back
 * press merely consumes an entry that is already there.
 */

/**
 * The host marks the SELECTED sidebar panel row with `aria-current="page"`.
 * Measured on 0.1.6-alpha.2: `null` in the conversation, `"page"` on a panel —
 * the two states are cleanly separable. `panelRow` is a CSS-module fragment
 * (the host class is `hHd-Xa_panelRow`), so it is matched as a substring per
 * the repo's hashed-class convention.
 *
 * Why DOM and not `ctx.layout`: the layout face carries no readable panel id —
 * the selected panel lives on the host's own `PanelInfo` store, which is handed
 * only to the host's components.
 */
const PANEL_ROW_ACTIVE = '[class*="panelRow"][aria-current="page"]'

/**
 * True from the moment an exit starts until React has committed the swap.
 * During that window the panel row STILL carries `aria-current="page"`, but the
 * panel is semantically gone — history bookkeeping must treat it as closed,
 * otherwise it arms a second entry while the first exit is still in flight.
 */
let panelLeaving = false

/**
 * The instance that last armed `panelLeaving`. Only the owner may clear it, so a
 * torn-down instance can never blank the flag of the instance that replaced it.
 */
let panelLeavingOwner: symbol | null = null

/** Whether a panel owns the main area (DOM truth, ignoring the exit window). */
function panelOwnsMainArea(): boolean {
  return document.querySelector(PANEL_ROW_ACTIVE) !== null
}

/** Whether a panel owns the main area, counting the in-flight exit as closed. */
function panelViewOpen(): boolean {
  return !panelLeaving && panelOwnsMainArea()
}

/** Marker set on the frame while the incoming conversation fades in. */
const PANEL_EXIT_ATTR = 'data-mobile-panel-exit'
/** Mirror of PANEL_ROW_ACTIVE on the frame so CSS avoids frame:has(panelRow). */
const PANEL_OPEN_ATTR = 'data-mobile-panel-open'

/** Safety net: clears the marker if the reveal animation never fires. */
const PANEL_EXIT_FALLBACK_MS = 2000

/** The frozen panel snapshot that slides back out (see `exit`). */
const PANEL_GHOST_VALUE = 'panel-ghost'

/**
 * Ghost slide-out length. Must stay in sync with `dsh-web-mobile-panel-ghost-out`
 * in layout.css.ts (same .28s as the drawer's transition); this constant only
 * drives the "animation never fired" cleanup.
 */
const PANEL_GHOST_MS = 280

/**
 * The panel page React swaps into the main area — the very element the enter
 * rule animates (`[class*="_centerCol"] > * > *`). Queried only while a panel
 * row is active, so it can never pick up conversation content.
 */
const PANEL_ELEMENT_SELECTOR = '[data-mobile-nav="frame"] [class*="_centerCol"] > * > *'

/* @patch
   id: plugin-panel-subpage-back
   for: 0.1.6-alpha.2 宿主的插件管理页子页：列表「更多」头的 button class 含 _moreBack，三种详情根（data-plugin-detail / data-plugin-item-detail / data-plugin-row-detail）里的 crumb button class 含 _crumb
   why: 宿主的「返回上一级」只是组件闭包里的 setView({kind:"list"}) 与 DetailTop 的 onBack，没有公开服务面；而子页是同一个 store 的 view 状态，不产生 history entry —— 只能点宿主自己的控件，不能替它改状态
   until: 宿主把面板子页的返回暴露成 ctx.layout / panel 服务上的公开动作，或子页自己进 history
   test: tests/panel-exit-animation.test.ts
*/
/**
 * The host's own 「返回上一级」 control while a plugin-panel subpage is open.
 *
 * Comma-merged because the three detail roots are siblings, not one family:
 * builtin detail (data-plugin-detail), official item detail
 * (data-plugin-item-detail) and market row detail (data-plugin-row-detail)
 * each get their own crumb. Anchors are host data-* markers / hashed-class
 * SUBSTRINGS only (the repo forbids suffix matching: [class*="_crumb"]
 * deliberately also excludes the crumbIcon svg because it is not a button).
 * Scoped to section[data-plugin-panel] so no other panel's crumb can match.
 */
const PANEL_SUBPAGE_BACK =
  'section[data-plugin-panel] button[class*="_moreBack"],' +
  'section[data-plugin-panel] [data-plugin-detail] button[class*="_crumb"],' +
  'section[data-plugin-panel] [data-plugin-item-detail] button[class*="_crumb"],' +
  'section[data-plugin-panel] [data-plugin-row-detail] button[class*="_crumb"]'

/**
 * `ctx.layout.selectPanel` is part of the `ILayout` contract in
 * `@deepseek-ai/dsh-client-ui-layout` (>=0.3.0-rc.1).
 */

/** The three exit routes plus the capability gate they all share. */
export interface PanelExit {
  /** Leave the panel (no-op when the host has no panel-selection API). */
  exit: () => void
  /**
   * Step back ONE level: click the host's own 「返回上一级」 control when a
   * panel subpage is open, otherwise leave the panel. Shares exit's in-flight
   * and disposed guards.
   */
  back: () => void
  /** Whether a panel subpage currently carries the host's own back control. */
  subpageOpen: () => boolean
  /**
   * Whether a panel owns the main area, IGNORING the in-flight exit window.
   * The FAB reads this one: its icon must not flip back to 「打开目录」 halfway
   * through the panel's departure.
   */
  panelOpen: () => boolean
  /** The system-back route, for the shared reconciler. */
  task: ReconcilerTask
  /**
   * Release every handle this instance owns: the main-timeline timer/frame
   * callback, the exit marker (only when this instance still owns it) and the
   * frozen snapshot. Must run from the owning `ctx.effect` disposer.
   */
  dispose: () => void
}

/**
 * Leave the panel: freeze the panel into a plugin-owned snapshot that slides back
 * out to the side, and let the conversation come back on the SAME tick
 * (2026-10-07: 店主先报「退出像掉帧、直接回聊天界面」，再报「空档有点久了。」)
 *
 * Two earlier shapes and why they failed:
 *  · marker-then-swap only: React unmounts the panel inside that same commit, so
 *    the exit animation painted an empty 0×0 slot — measured frame by frame, the
 *    panel element was already gone on the first frame after the tap;
 *  · animate-the-real-panel-first: the departure became visible, but the
 *    conversation's remount commit (~390ms on a long session) then started 220ms
 *    later — the owner felt exactly that added blank window.
 *
 * Current shape: clone the panel into `[data-mobile-nav="panel-ghost"]` (fixed,
 * pointer-events:none), swap RIGHT AWAY, then slide the clone out over
 * `PANEL_GHOST_MS` (the drawer's .28s). The clone's transform/opacity run on the
 * compositor, so the slide stays smooth while the main thread pays for the
 * conversation remount — no added gap, and the direction matches the drawer the
 * owner asked to copy.
 *
 * @param layout - `ctx.layout` (must expose `selectPanel`).
 * @returns the exit action (idempotent while an exit is in flight, so a double
 *   tap cannot queue two swaps) and the system-back reconciler task.
 */
export function createPanelExit(layout: Pick<ILayout, 'selectPanel'>): PanelExit {
  const selectPanel = (): void => { layout.selectPanel(null) }
  const supported = true
  let leaving = false
  let disposed = false
  /** Safety net for the main timeline: the animation's own length + buffer. */
  let exitTimer: number | null = null
  /** Frame callback that samples the swapped subtree (React commits a frame late). */
  let settleRaf = 0
  /** The snapshot this instance owns, and its own completion signals. */
  let ghost: HTMLElement | null = null
  let ghostTimer: number | null = null
  let ghostEnd: ((event: AnimationEvent) => void) | null = null
  /** Only the instance that armed `panelLeaving` may clear it. */
  const owner = Symbol('panel-exit')

  /**
   * The animations actually running on the reveal target
   * (`[class*="_centerCol"] > * > *`, layout.css.ts). Deliberately NOT matched by
   * name: the JS side once spelled the keyframe without its `web-` segment, so
   * `animationend` never fired and the marker lived until the 2000ms net; and
   * `prefers-reduced-motion` replaces the animation with `none`. A name test can
   * never cover both — the animation objects can.
   */
  function revealAnimations(): Animation[] {
    const frame = getFrame()
    if (frame === null) return []
    const running: Animation[] = []
    for (const center of frame.querySelectorAll('[class*="_centerCol"]')) {
      const target = center.firstElementChild?.firstElementChild
      if (!(target instanceof HTMLElement)) continue
      for (const animation of target.getAnimations()) {
        if (animation.playState !== 'idle') running.push(animation)
      }
    }
    return running
  }

  /**
   * Finish the MAIN timeline: marker, frame callback, flags — and nothing else.
   * The snapshot owns a longer timeline (PANEL_GHOST_MS); clearing it here was
   * exactly the trap the old name-based path hid behind its 2000ms net.
   */
  function finishMain(): void {
    if (!leaving) return
    if (exitTimer !== null) {
      window.clearTimeout(exitTimer)
      exitTimer = null
    }
    if (settleRaf !== 0) {
      cancelAnimationFrame(settleRaf)
      settleRaf = 0
    }
    // Ownership, not presence: the marker goes on in `exit()` in the same breath
    // as panelLeaving, so the instance that owns that flag also owns the marker.
    // An unconditional removeAttribute would let a disposer that lands after a
    // NEWER instance armed its own exit strip the marker off the reveal that
    // instance is still running (the conversation then flashes at full opacity).
    if (panelLeavingOwner === owner) {
      const frame = getFrame()
      if (frame !== null) frame.removeAttribute(PANEL_EXIT_ATTR)
      panelLeaving = false
      panelLeavingOwner = null
    }
    leaving = false
  }

  /** Drop the snapshot this instance owns (idempotent, independent timeline). */
  function finishGhost(): void {
    if (ghostTimer !== null) {
      window.clearTimeout(ghostTimer)
      ghostTimer = null
    }
    const el = ghost
    ghost = null
    if (el === null) return
    if (ghostEnd !== null) el.removeEventListener('animationend', ghostEnd, true)
    ghostEnd = null
    el.remove()
  }

  /**
   * Wait for the reveal to finish, one frame after the swap so React has
   * committed the incoming subtree. No animation at all (reduced-motion, or a
   * host rule that never applies) finishes on the spot instead of waiting for an
   * event that will never arrive.
   */
  function armExit(attempt: number): void {
    if (disposed || !leaving) return
    const animations = revealAnimations()
    if (animations.length === 0) {
      if (attempt < 2) {
        settleRaf = requestAnimationFrame(() => {
          settleRaf = 0
          armExit(attempt + 1)
        })
        return
      }
      finishMain()
      return
    }
    let longest = 0
    for (const animation of animations) {
      const timing = animation.effect?.getTiming()
      const delay = typeof timing?.delay === 'number' ? timing.delay : 0
      const duration = typeof timing?.duration === 'number' ? timing.duration : 0
      const iterations = typeof timing?.iterations === 'number' ? timing.iterations : 1
      longest = Math.max(longest, delay + duration * iterations)
      // `finished` resolves on completion and rejects on cancel; either way the
      // main timeline is done. The timer below only covers a node React
      // unmounts mid-animation.
      void animation.finished.then(
        () => finishMain(),
        () => finishMain(),
      )
    }
    exitTimer = window.setTimeout(
      finishMain,
      Math.min(PANEL_EXIT_FALLBACK_MS, Math.max(250, longest + 200)),
    )
  }

  /** The panel page element, or null when no panel owns the main area. */
  function panelElement(): HTMLElement | null {
    if (!panelOwnsMainArea()) return null
    const el = document.querySelector(PANEL_ELEMENT_SELECTOR)
    return el instanceof HTMLElement ? el : null
  }

  /**
   * The host's own subpage back control, or null at the panel root. Queried
   * live: host component state, so it appears/disappears with no URL or marker
   * of ours changing. `open` = caller already read the panel state (ensure()).
   */
  function subpageControl(open = false): HTMLElement | null {
    if (!open && !panelOwnsMainArea()) return null
    const el = document.querySelector(PANEL_SUBPAGE_BACK)
    return el instanceof HTMLElement ? el : null
  }

  /** Whether a subpage (not the panel root) is on screen right now. */
  function subpageOpen(): boolean {
    return subpageControl() !== null
  }

  /**
   * Freeze the outgoing panel into an inert clone that can slide away.
   *
   * An older snapshot of ours is dropped through `finishGhost()` — this
   * instance's own handle — and never through a document-wide sweep of
   * `[data-mobile-nav="panel-ghost"]`. That marker is shared by every instance
   * of this effect, so a sweep (the shape this used to have, in freezePanel and
   * in dispose) lets a stale disposer delete the snapshot a NEWER instance just
   * mounted: the panel vanishes mid-slide and the survivor keeps a handle to a
   * detached node. Ownership is the rule this file already follows for
   * panelLeavingOwner and for the frame marker one function up.
   */
  function freezePanel(panel: HTMLElement): HTMLElement {
    finishGhost()
    const ghost = document.createElement('div')
    ghost.dataset.mobileNav = PANEL_GHOST_VALUE
    ghost.setAttribute('aria-hidden', 'true')
    ghost.append(panel.cloneNode(true))
    document.body.append(ghost)
    return ghost
  }

  const exit = (): void => {
    if (disposed || !supported || leaving) return
    leaving = true
    panelLeaving = true
    panelLeavingOwner = owner
    // The marker goes on BEFORE the swap: the incoming conversation must carry its
    // reveal from its first style resolution (no full-opacity frame).
    const frame = getFrame()
    if (frame !== null) frame.setAttribute(PANEL_EXIT_ATTR, '')
    const panel = panelElement()
    ghost = panel === null ? null : freezePanel(panel)
    // Commit on this very tick — the whole point of the snapshot is that the
    // remount no longer waits for any animation to finish.
    // 2026-10-13：selectPanel 由**宿主**实现，可能抛。它排在本行的上面（冻结全屏快照）
    // 之后、下面两个兜底（采样帧 + 幽灵计时器）之前 —— 裸调一旦抛错，屏幕上会留下
    // 一张**无人清理的全屏 ghost**，而且面板退场状态永远卡住。
    // try/finally 保证后面的排程与兜底**一定**被装上（异常照旧向外抛，不吞宿主错误）。
    try {
      selectPanel()
    } finally {
      // Sample the reveal one frame later: React commits the swapped subtree after
      // this handler returns, and by then the animation objects exist.
      settleRaf = requestAnimationFrame(() => {
        settleRaf = 0
        armExit(0)
      })
      if (ghost !== null) {
        const owned = ghost
        ghostEnd = (event: AnimationEvent): void => {
          if (event.animationName === 'dsh-web-mobile-panel-ghost-out') finishGhost()
        }
        owned.addEventListener('animationend', ghostEnd, true)
        // Fallback: reduced-motion kills the animation, and a layer left behind
        // would cover the whole screen — never rely on animationend alone.
        ghostTimer = window.setTimeout(finishGhost, PANEL_GHOST_MS + 120)
      }
    }
  }

  /**
   * Leave ONE level. A plugin-panel subpage has its own 「返回上一级」 control
   * owned by the host; clicking it is the only available API (the host keeps
   * that view in component state and publishes no service). At the panel root
   * there is no such control, so this is exactly exit.
   *
   * Same guards as exit: a tap that lands while the panel is already leaving,
   * or after teardown, must be a no-op rather than a second swap.
   */
  const back = (): void => {
    if (disposed || !supported || leaving) return
    const control = subpageControl()
    if (control !== null) {
      // No marker, no history work: the panel is still open and its single
      // armed history entry stays valid. The host re-renders the previous view
      // and the next back call re-queries.
      control.click()
      return
    }
    exit()
  }

  /**
   * Teardown: the plugin may be unloaded (or the breakpoint flipped) while an
   * exit is in flight, and nothing of ours may survive it — not the marker, not
   * the timers, not a snapshot still covering the screen. Both halves are
   * ownership-scoped: `finishGhost` drops the one snapshot this instance
   * created, so a stale disposer cannot take down a newer instance's.
   */
  function syncPanelOpen(open: boolean): void {
    const f = getFrame()
    if (f === null) return
    if (open) { if (!f.hasAttribute(PANEL_OPEN_ATTR)) f.setAttribute(PANEL_OPEN_ATTR, '') }
    else if (f.hasAttribute(PANEL_OPEN_ATTR)) f.removeAttribute(PANEL_OPEN_ATTR)
  }
  function dispose(): void { disposed = true; finishMain(); finishGhost(); syncPanelOpen(false) }

  return { exit, back, panelOpen: panelOwnsMainArea, subpageOpen, task: createPanelBackExitTask(exit, supported, back, subpageControl, syncPanelOpen), dispose }
}


/**
 * Host-owned layers that own the system back key, in addition to the sidebar
 * panel. A host dialog (settings / shortcuts / lightbox / modal / PlatformOverlay),
 * the mobile drawer (its own host aria-modal dialog), the plugin's body-portaled
 * dialogs (delete confirm / file picker) and open menus/popups all sit above the
 * page. They are counted as back layers so a swipe back closes the top layer
 * instead of leaving the page entirely (the WebView has no app-side back stack).
 *
 * The selector mirrors the host's own modal/foreground vocabulary:
 *   - host modals: role=dialog + aria-modal;
 *   - host popovers that intentionally omit aria-modal (ContextMeter panel);
 *   - host menus: data-menu-popup / role=menu.
 * Visibility is checked because hidden menus can stay mounted in the drawer.
 */
const BACK_LAYER_SELECTOR = [
  '[role="dialog"][aria-modal="true"]',
  'body > [role="dialog"]:not([aria-modal="true"])',
  '[data-menu-popup]',
  '[role="menu"]',
  '[data-trigger-menu]',
  '[role="listbox"]',
].join(', ')

function visibleBackLayer(element: HTMLElement): boolean {
  if (typeof element.closest === 'function' && element.closest('[hidden]') !== null) return false
  if (element.getAttribute('aria-hidden') === 'true') return false
  return typeof element.getClientRects === 'function' ? element.getClientRects().length > 0 : true
}

function isPopoverListbox(element: HTMLElement): boolean {
  if (element.getAttribute('role') !== 'listbox') return true
  if (element.getAttribute('aria-modal') === 'true') return true
  if (element.parentElement === document.body) return true
  if (
    typeof element.closest === 'function'
    && element.closest('[data-trigger-menu], [data-composer-card], [data-menu-popup]') !== null
  ) return true
  return typeof getComputedStyle === 'function' && /^(?:fixed|absolute)$/.test(getComputedStyle(element).position)
}

/**
 * The system back key / back gesture exits the top layer.
 *
 * The host core does not touch the browser history at all (only the PDF preview
 * plugin does, and that is unrelated), and measured on a phone the page sits at
 * `history.length === 1` — pressing back there leaves the page entirely. So
 * this layer is free to take over: arm one history entry per open BACK LAYER
 * (sidebar panel root + subpage levels, host dialogs/menus, the drawer), and
 * close the topmost layer when the entry is popped.
 *
 * `armed` / `target` are counts, not per-kind counters: history entries are
 * interchangeable, so a drawer closing while a sidebar panel opens transfers the
 * entry without a push or a pop. `pending` covers the window between a popstate
 * and React committing the closed layer, so ensure() cannot arm a fresh entry for
 * a layer that is already leaving.
 *
 * Two edges are handled explicitly:
 *  - Our own `history.back()` (used when a layer is left by a button/tap)
 *    echoes back as a popstate. `selfBackPending` swallows that echo, with a
 *    timeout so a host WebView that never emits popstate cannot leave the flag
 *    stuck and eat the user's next real back press.
 *  - Between the click and React's commit the layer DOM is still present; the
 *    layer readers above and `pending` keep no second history entry armed.
 *
 * @param exitPanel - the shared exit action.
 * @param supported - false on hosts with no panel-selection API; host overlays
 *   still get back support, the panel itself never arms.
 * @param backOneLevel - the shared one-level panel action (the FAB's too): click
 *   the host's own subpage back control, or leave the panel when none is on
 *   screen.
 * @param subpageControl - whether that host control is on screen right now.
 */
export function createPanelBackExitTask(
  exitPanel: () => void,
  supported: boolean,
  backOneLevel: () => void,
  subpageControl: (open?: boolean) => HTMLElement | null,
  syncPanelOpen: (open: boolean) => void = () => {},
): ReconcilerTask {
  /** Entries currently on the history stack for our layers. */
  let armed = 0
  /** Layers we asked to close (via back) whose DOM has not committed away yet. */
  let pending = 0
  /** The layer target observed by the previous ensure(), to settle pending. */
  let lastTarget = 0
  let listening = false
  let selfBackPending = false
  let selfBackTimer: number | null = null
  let deferTimer: number | null = null
  const clearDefer = (): void => { if (deferTimer !== null) { window.clearTimeout(deferTimer); deferTimer = null } }

  function clearSelfBack(): void {
    selfBackPending = false
    if (selfBackTimer !== null) {
      window.clearTimeout(selfBackTimer)
      selfBackTimer = null
    }
  }

  function selfBack(): void {
    selfBackPending = true
    if (selfBackTimer !== null) window.clearTimeout(selfBackTimer)
    selfBackTimer = window.setTimeout(clearSelfBack, 1200)
    try {
      history.back()
    } catch {
      clearSelfBack()
    }
  }

  /** Add one poppable entry (no URL change). False when the frame refuses it. */
  function pushEntry(): boolean {
    try {
      history.pushState({ mobilePanelExit: true }, '')
      return true
    } catch {
      return false
    }
  }

  /** Visible host / plugin layers that own the back key, bottom to top. */
  function backLayers(): HTMLElement[] {
    const out: HTMLElement[] = []
    const seen = new Set<Element>()
    for (const element of document.querySelectorAll(BACK_LAYER_SELECTOR)) {
      if (!(element instanceof HTMLElement) || seen.has(element) || !visibleBackLayer(element)) continue
      if (!isPopoverListbox(element)) continue
      const triggerMenu = element.getAttribute('role') === 'listbox' && typeof element.closest === 'function'
        ? element.closest('[data-trigger-menu]')
        : null
      if (triggerMenu !== null && seen.has(triggerMenu)) continue
      seen.add(element)
      out.push(element)
    }
    return out
  }

  /** Number of history entries held: one per overlay layer + panel root + subpages. */
  function targetEntries(panelOpen: boolean): number {
    const overlays = backLayers().length
    if (!supported || panelLeaving || !panelOpen) return overlays
    return overlays + 1 + levelOf(subpageControl(true))
  }

  /** Deeper control = deeper host view. 0 = panel root, 1 = more list, 2 = detail. */
  function levelOf(control: HTMLElement | null): number {
    if (control === null) return 0
    return control.className.includes('_moreBack') ? 1 : 2
  }

  /** Close the topmost layer via Escape (covers modals, menus, trigger-menu listbox, drawer). */
  function closeTopOverlay(): void {
    const layers = backLayers()
    const top = layers[layers.length - 1]
    const isTriggerMenu = top !== undefined && (
      top.hasAttribute('data-trigger-menu')
      || (top.getAttribute('role') === 'listbox' && typeof top.closest === 'function' && top.closest('[data-composer-card]') !== null)
    )
    const editor = isTriggerMenu ? document.querySelector('[data-composer-input]') : null
    const target = editor !== null && typeof editor.dispatchEvent === 'function'
      ? editor
      : (document.activeElement !== null && typeof document.activeElement.dispatchEvent === 'function' ? document.activeElement : document.body)
    if (target === null) return
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', bubbles: true, cancelable: true,
    }))
  }

  function onPopState(): void {
    if (selfBackPending) { clearSelfBack(); return }
    if (armed <= 0) return
    armed -= 1
    if (backLayers().length > 0) { pending += 1; closeTopOverlay(); return }
    if (supported && panelViewOpen()) {
      pending += 1
      if (subpageControl() !== null) { backOneLevel(); return }
      exitPanel()
    }
  }

  function listen(): void { if (!listening) { window.addEventListener('popstate', onPopState); listening = true } }
  function unlisten(): void { if (listening) { window.removeEventListener('popstate', onPopState); listening = false } }

  const task: ReconcilerTask = {
    name: 'panel-back-exit',
    // The drawer's open state reaches the DOM as data-sidebar-collapsed on the
    // frame (and a class swap on the sidebar root); a modal/menu portal adds or
    // removes nodes. Without those attribute keys a pure drawer toggle would
    // wait for a later tree mutation before its history entry is armed.
    scopes: ['*', 'class', 'data-sidebar-collapsed'],
    /*
     * Entries are pushed BEFORE a back press, never after: this WebView drops a
     * pushState issued in the same task as a same-document traversal (measured
     * 2026-10-20 three ways — inside popstate, from the reconciler rAF right
     * after it, and from a setTimeout(0) task). So the task pre-arms one entry
     * per open layer; a back press merely consumes what is already there. The
     * same entry budget lets a drawer-close + panel-open transition transfer an
     * entry instead of racing a pop against a push.
     */
    ensure: (): void => {
      listen()
      const panelOpen = panelOwnsMainArea()
      syncPanelOpen(panelOpen)
      const wait = drawerTransitionRemainingMs()
      if (wait > 0) {
        const frame = getFrame()
        if (armed === 0 && frame !== null && !frame.hasAttribute('data-sidebar-collapsed') && pushEntry()) armed = 1
        if (deferTimer === null) deferTimer = window.setTimeout(() => { deferTimer = null; task.ensure() }, Math.ceil(wait) + 16)
        return
      }
      clearDefer()
      const target = targetEntries(panelOpen)
      if (pending > 0 && target < lastTarget) pending = Math.max(0, pending - (lastTarget - target))
      lastTarget = target
      const wanted = Math.max(0, target - pending)
      if (armed < wanted) { while (armed < wanted) { if (!pushEntry()) break; armed += 1 } return }
      if (armed > wanted) { armed -= 1; selfBack() }
    },
    dispose: (): void => {
      unlisten()
      clearSelfBack()
      clearDefer()
      pending = 0
      if (armed > 0) {
        armed = 0
        selfBack()
      }
    },
  }
  return task
}

/**
 * Tapping the already-selected panel row again returns to the conversation.
 * Unselected rows are left alone — they still go through the host's own
 * `selectPanel(id)`.
 *
 * Runs in the capture phase so it can stop the host's onClick. The drawer close
 * rides the same click (phone-chrome's navigation-tap whitelist), which is the
 * only ordering that survives a touch: closing the drawer on pointerup cancels
 * the synthesized click entirely (see the 抽屉导航 click pitfall).
 */
export function installPanelRowExit(ctx: ClientContext, exitPanel: () => void): void {
  installMobileEffect(ctx, 'dsh-web-mobile: panel row returns to conversation', () => {
    const onClick = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || typeof target.closest !== 'function') return
      const row = target.closest('[class*="panelRow"]')
      if (row === null) return
      if (row.getAttribute('aria-current') !== 'page') return
      event.preventDefault()
      event.stopPropagation()
      exitPanel()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  })
}
