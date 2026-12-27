import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { foreignModalOpen, getDrawer, getFrame, getRightDrawer } from '../platform/frame.ts'
import { installMobileEffect, PHONE_DRAWER_FRACTION, PHONE_DRAWER_QUERY } from '../platform/breakpoints.ts'
import { drawerOpening, releaseTextFocus } from '../platform/drawer-open.ts'
import { markGestureConsumed, consumeIfGestured, markStrokeLocked, clearStrokeLocked } from '../platform/gesture-guard.ts'
import {
  CLOSED_SLOT_PCT,
  CLOSE_DISTANCE_RATIO,
  CLOSE_VELOCITY,
  FILES_DISTANCE_RATIO,
  FILES_VELOCITY,
  LOCK_PX,
  OPEN_DISTANCE_RATIO,
  OPEN_VELOCITY,
  VELOCITY_WINDOW_MS,
  classifyFilesSwipe,
  classifySwipe,
  closedStateStrokeMode,
  findHorizontalScroller,
  followOpenTransform,
  followTranslate,
  openArmReady,
  openStateStartMode,
  slidingVelocity,
  type SwipeChainNode,
} from '../core/swipe-core.ts'
import { beginPhoneDrawerFollow, drawerProgress, finishPhoneDrawerClose, holdPhoneDrawerClosed, type FollowReleaseMode } from './drawer-motion.ts'
import { fadeDimOut } from './drawer-layer.ts'
import { gesturesEnabled } from './gesture-toggle.ts'

export {
  classifyFilesSwipe,
  classifySwipe,
  closedStateStrokeMode,
  findHorizontalScroller,
  followOpenTransform,
  followTranslate,
  openArmReady,
  openStateStartMode,
  slidingVelocity,
  type FilesThresholds,
  type SwipeChainNode,
  type SwipeThresholds,
} from '../core/swipe-core.ts'

/**
 * Sidebar drawer & files-panel swipe gestures (hybrid follow).
 *
 * - Closed state: whole-viewport start; logical direction selects the family
 *   (rightward → left drawer early-committed at axis lock, following from
 *   -101% so the real open subtree slides out under the finger; leftward →
 *   right files panel, 100vw fullscreen follow on phones).
 * - Open state: top-most open surface owns the stroke. Left drawer closes
 *   bidirectionally with a late commit (animate to closed slot, then flip the
 *   host marker so React never swaps the subtree mid-motion). Open final pose
 *   always resolves to `transform: none` for fixed descendants.
 * - Coexistence: `platform/gesture-guard.ts` publishes an axis-lock flag at
 *   tryLock (before pointerup) and ancestor consume marks at release.
 */

/** Covers the .28s CSS transition; prevents reverse-gesture double-toggles. */
const COOLDOWN_MS = 350
/** Short expiry covering the post-release synthetic click without eating the next tap. */
const CONSUME_WINDOW_MS = 300
/** Duration of the self-run terminal close animation (matches host .28s transition). */
const COMMIT_ANIM_MS = 280
/** Upper bound (px) for the small-floating-widget positional yield heuristic. */
const FLOATING_WIDGET_MAX_PX = 200

type PendingCommit = {
  el: HTMLElement
  ctx: ClientContext
  timer: number
  target: string
  dispose?: (() => void) | undefined
}

interface SwipeState {
  trackingPointer: number
  tracking: boolean
  samples: Array<{ t: number; x: number }>
  startX: number
  startY: number
  lockDrawerOpen: boolean
  cooldownUntil: number
  consumedEl: Element | null
  followDrawer: HTMLElement | null
  followEngaged: boolean | ReturnType<typeof beginPhoneDrawerFollow>
  strokeClosedTx: number
  strokeRtl: boolean
  openFollowArmed: boolean
  openFollowRefused: boolean
  strokeMode: 'drawer' | 'files' | 'pending'
  lockFilesOpen: boolean
  filesToggleFn: () => boolean
  cvDeferred: boolean
  armRevealRaf: number
  pendingCommit: PendingCommit | null
}

function createSwipeState(filesToggleFn: () => boolean = () => false): SwipeState {
  return {
    trackingPointer: 0,
    tracking: false,
    samples: [],
    startX: 0,
    startY: 0,
    lockDrawerOpen: false,
    cooldownUntil: 0,
    consumedEl: null,
    followDrawer: null,
    followEngaged: false,
    strokeClosedTx: 0,
    strokeRtl: false,
    openFollowArmed: false,
    openFollowRefused: false,
    strokeMode: 'drawer',
    lockFilesOpen: false,
    filesToggleFn,
    cvDeferred: false,
    armRevealRaf: 0,
    pendingCommit: null,
  }
}

/** Active per-install runtime state; cleared on dispose so reloads never leak. */
let state: SwipeState = createSwipeState()

/** The open drawer element: the frame's sidebar column. */
function findDrawer(): HTMLElement | null {
  return getDrawer()
}

/** True when the drawer is currently open (per the collapsed marker). */
function drawerOpen(): boolean {
  const frame = getFrame()
  return frame !== null && !frame.hasAttribute('data-sidebar-collapsed')
}

/** True when the host's right sidebar files panel carries its open marker. */
export function filesPanelOpen(): boolean {
  const panel = getRightDrawer()
  return panel !== null && panel.hasAttribute('data-sidebar-right-open')
}

/** Snapshot the ancestor chain onto plain nodes for findHorizontalScroller. */
function chainFrom(target: Element): SwipeChainNode | null {
  let node: SwipeChainNode | null = null
  let el: Element | null = target
  while (el !== null) {
    node = {
      parent: node,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: getComputedStyle(el).overflowX,
    }
    el = el.parentElement
  }
  return node
}

/** A modal the drawer does not own (0.2.2 marks the drawer itself aria-modal). */
function modalOpen(): boolean {
  return foreignModalOpen()
}

/**
 * True when a full-screen takeover (taskboard / ssh) or any host
 * conversation.view overlay (`[data-conversation-composer-overlay]`) owns
 * the frame so horizontal content scrolling wins over drawer edge swipes.
 */
export function takeoverActive(): boolean {
  return (
    document.documentElement.hasAttribute('data-dsh-taskboard-active') ||
    document.documentElement.hasAttribute('data-dsh-ssh-active') ||
    document.querySelector('[data-conversation-composer-overlay]') !== null
  )
}

/**
 * Whether a live, non-collapsed text selection owns the pointer stroke.
 * Reads both the document selection and a focused input/textarea's
 * selectionStart/End (disjoint in browsers).
 */
export function selectionOwnsStroke(): boolean {
  if (typeof window === 'undefined') return false
  const sel = window.getSelection()
  if (sel !== null && !sel.isCollapsed) return true
  if (typeof document === 'undefined') return false
  const el = document.activeElement as HTMLTextAreaElement | null
  if (el === null) return false
  const tag = el.tagName
  if (tag !== 'TEXTAREA' && tag !== 'INPUT') return false
  // Input types without text selection return null or throw InvalidStateError.
  try {
    const { selectionStart: start, selectionEnd: end } = el
    return typeof start === 'number' && typeof end === 'number' && start !== end
  } catch {
    return false
  }
}

function onCooldown(): boolean {
  return performance.now() < state.cooldownUntil
}

/** Yield to elements that opt in via `data-mobile-nav-dragging`. */
function dragMarkYields(event: PointerEvent): boolean {
  if (document.documentElement.hasAttribute('data-mobile-nav-dragging')) return true
  if (document.body.hasAttribute('data-mobile-nav-dragging')) return true
  return (
    event.target instanceof Element &&
    event.target.closest('[data-mobile-nav-dragging]') !== null
  )
}

/**
 * Positional yield for draggable floating widgets without cooperation marks.
 * Named dockkit float hosts win before the frame exclusion; plain descendants
 * inside our frame are excluded so FAB / backdrop / drawer controls keep their
 * own gesture semantics.
 * ponytail: shape ≈ draggable can match a static small positioned badge; real
 * widgets outside the cap should raise `data-mobile-nav-dragging`.
 */
export function findFloatingWidget(target: Element): Element | null {
  const widget = target.closest('[data-dockkit-host="float"]')
  if (widget !== null) return widget
  if (target.closest('[data-mobile-nav="frame"]') !== null) return null
  let el: Element | null = target
  while (el !== null) {
    if (el instanceof HTMLElement) {
      const cs = getComputedStyle(el)
      if (
        (cs.position === 'fixed' || cs.position === 'absolute') &&
        el.offsetWidth <= FLOATING_WIDGET_MAX_PX &&
        el.offsetHeight <= FLOATING_WIDGET_MAX_PX
      ) {
        return el
      }
    }
    el = el.parentElement
  }
  return null
}

function floatingWidgetYields(event: PointerEvent): boolean {
  return (
    event.target instanceof Element &&
    findFloatingWidget(event.target) !== null
  )
}

/**
 * Cache follow geometry once per locked stroke so per-move writes never read
 * layout. Open strokes defer binding to armOpenFollow (percentage baseline,
 * because the host swaps the collapsed rail for the wider drawer). Close
 * strokes measure the open drawer width once (stable until release commits).
 */
function startFollow(): void {
  state.followDrawer = null
  state.followEngaged = false
  state.openFollowArmed = false
  state.openFollowRefused = false
  state.strokeRtl = frameRtl()
  const drawer = findDrawer()
  if (drawer === null || !state.lockDrawerOpen) return
  state.followDrawer = drawer
  const slot = (drawer.getBoundingClientRect().width * CLOSED_SLOT_PCT) / 100
  state.strokeClosedTx = state.strokeRtl ? slot : -slot
}

/** Re-materialize drawer contents after the cold-mount content-visibility split. */
function revealDrawerContent(): void {
  if (!state.cvDeferred) return
  state.cvDeferred = false
  state.followDrawer?.style.removeProperty('content-visibility')
  const el = findDrawer()
  if (el !== null && el !== state.followDrawer) el.style.removeProperty('content-visibility')
}

/**
 * Pin the drawer in its closed slot BEFORE flipping host state so the mounted
 * subtree never flashes at rest for a frame. On cold mounts (no treeitem yet),
 * defer content paint via content-visibility for two frames.
 */
function armOpenFollow(ctx: ClientContext): void {
  if (state.openFollowArmed || state.openFollowRefused) return
  const drawer = findDrawer()
  if (drawer === null || modalOpen() || takeoverActive()) {
    state.openFollowRefused = true
    return
  }
  state.followDrawer = drawer
  if (typeof state.followEngaged !== 'object') {
    state.followEngaged = true
    drawer.style.setProperty('transition', 'none', 'important')
    const pinned = followOpenTransform(0.0001, state.strokeRtl)
    drawer.style.setProperty('transform', pinned ?? `translateX(-${CLOSED_SLOT_PCT}%)`, 'important')
  }
  const coldMount = drawer.querySelector('[role="treeitem"]') === null
  if (coldMount) {
    drawer.style.setProperty('content-visibility', 'hidden', 'important')
    state.cvDeferred = true
  }
  state.openFollowArmed = true
  releaseTextFocus()
  drawerOpening()
  ctx.layout.toggleSidebar()
  if (coldMount) {
    const active = state
    active.armRevealRaf = requestAnimationFrame(() => {
      active.armRevealRaf = requestAnimationFrame(() => {
        active.armRevealRaf = 0
        if (state === active) revealDrawerContent()
      })
    })
  }
}

function followPhoneDrawer(frame: HTMLElement, progress: number, side: 1 | -1): void {
  if (typeof state.followEngaged !== 'object' || state.followEngaged.frame !== frame) {
    if (typeof state.followEngaged === 'object') state.followEngaged.release()
    state.followEngaged = beginPhoneDrawerFollow(frame, side, state.strokeRtl)
  }
  state.followEngaged.move(progress)
}

/** Paint the locked stroke. Phones move all surfaces together (80vw left push, 80vw right panel). */
function applyFollow(ctx: ClientContext, dx: number, dy: number, phone: HTMLElement | null, width: number): void {
  if (!state.tracking) return
  const travel = state.strokeRtl ? -dx : dx
  if (phone === null && typeof state.followEngaged === 'object') releaseFollowStyles()
  if (state.strokeMode === 'files') {
    if (phone !== null && !state.lockDrawerOpen && state.followDrawer !== null) {
      followPhoneDrawer(phone, drawerProgress(width, travel, state.lockFilesOpen ? -1 : 0, -1), -1)
    }
    return
  }
  if (!state.lockDrawerOpen) {
    if (!state.openFollowArmed) {
      if (!openArmReady(travel, dy)) return
      if (phone !== null) followPhoneDrawer(phone, 0, 1)
      armOpenFollow(ctx)
      if (!state.openFollowArmed) return
    }
    if (phone !== null) {
      followPhoneDrawer(phone, drawerProgress(width, travel, 0, 1), 1)
      return
    }
    const value = followOpenTransform(dx, state.strokeRtl)
    if (value === null) {
      state.followDrawer?.style.setProperty('transform', `translateX(-${CLOSED_SLOT_PCT}%)`, 'important')
      return
    }
    state.followDrawer?.style.setProperty('transform', value, 'important')
    return
  }
  if (state.followDrawer === null) return
  if (phone !== null) {
    followPhoneDrawer(phone, drawerProgress(width, travel, 1, 1), 1)
    return
  }
  const tx = followTranslate(state.strokeClosedTx, dx, state.strokeRtl, state.lockDrawerOpen)
  if (tx === null) {
    state.followEngaged = true
    state.followDrawer.style.setProperty('transition', 'none', 'important')
    state.followDrawer.style.setProperty('transform', 'translateX(0px)', 'important')
    return
  }
  state.followEngaged = true
  state.followDrawer.style.setProperty('transition', 'none', 'important')
  state.followDrawer.style.setProperty('transform', `translateX(${tx}px)`, 'important')
}

/** Drop inline follow styles so the stylesheet transition retakes control. */
function releaseFollowStyles(mode: FollowReleaseMode = 'revert'): void {
  const el = state.followDrawer
  if (typeof state.followEngaged === 'object') {
    const engaged = state.followEngaged
    state.followEngaged = false
    engaged.release(mode)
    return
  }
  const engaged = state.followEngaged
  state.followEngaged = false
  if (!engaged || el === null) return
  if (el.style.getPropertyValue('transform') !== '') void getComputedStyle(el).transform
  el.style.removeProperty('transition')
  el.style.removeProperty('transform')
}

/** Terminal-state heal: drop any leaked inline follow pair on a fresh pointer epoch. */
function clearStaleFollowStyles(): void {
  if (state.tracking || state.pendingCommit !== null) return
  const el = state.followDrawer ?? findDrawer()
  state.followDrawer = null
  state.followEngaged = false
  el?.style.removeProperty('transition')
  el?.style.removeProperty('transform')
}

/** Keep the drawer mounted through its exit and pinned through React's close commit. */
function finishPendingCommit(): void {
  const pending = state.pendingCommit
  if (pending === null || pending.timer === -1) return
  window.clearTimeout(pending.timer)
  pending.timer = -1
  const release = (): void => {
    if (state.pendingCommit === pending) state.pendingCommit = null
    pending.el.style.removeProperty('transition')
    pending.el.style.removeProperty('transform')
  }
  const frame = pending.el.parentElement
  if (frame !== null && frame === getFrame() && !frame.hasAttribute('data-sidebar-collapsed')) {
    pending.ctx.layout.toggleSidebar()
  }
  if (frame !== null) pending.dispose = finishPhoneDrawerClose(frame, release)
  else release()
}

/**
 * Animate `el` to `targetTx` and flip host state when it lands.
 * A repeat of the same intent in-flight is claimed (no double toggle); a
 * different intent settles the active commit first.
 */
function commitWithAnimation(ctx: ClientContext, el: HTMLElement, targetTx: string): void {
  const inFlight = state.pendingCommit
  if (inFlight?.el === el && (inFlight.target === targetTx || inFlight.timer === -1)) return
  finishPendingCommit()
  state.pendingCommit?.dispose?.()
  if (typeof state.followEngaged === 'object') state.followEngaged.release('commit')
  const frame = el.parentElement
  if (frame !== null) holdPhoneDrawerClosed(frame)
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fadeDimOut()
    state.cooldownUntil = performance.now() + COOLDOWN_MS
    state.pendingCommit = { el, ctx, timer: 0, target: targetTx }
    finishPendingCommit()
    return
  }
  const motion = window.matchMedia(PHONE_DRAWER_QUERY).matches
    ? 'var(--mobile-drawer-motion)'
    : `${COMMIT_ANIM_MS}ms ease-in-out`
  el.style.setProperty('transition', `transform ${motion}`, 'important')
  // Style-only snapshot (no layout) only when a finger-written start pose exists.
  if (el.style.getPropertyValue('transform') !== '') void getComputedStyle(el).transform
  el.style.setProperty('transform', targetTx, 'important')
  fadeDimOut()
  state.cooldownUntil = performance.now() + COOLDOWN_MS
  state.pendingCommit = {
    el,
    ctx,
    timer: window.setTimeout(finishPendingCommit, COMMIT_ANIM_MS + 40),
    target: targetTx,
  }
}

/** Terminal close commit: slide to the closed slot, then flip the host. */
function commitFollowClose(ctx: ClientContext): void {
  const el = state.followDrawer
  state.followDrawer = null
  if (el === null) {
    releaseFollowStyles()
    ctx.layout.toggleSidebar()
    state.cooldownUntil = performance.now() + COOLDOWN_MS
    return
  }
  const slot = window.matchMedia(PHONE_DRAWER_QUERY).matches ? 100 : CLOSED_SLOT_PCT
  const target = `translateX(${state.strokeRtl ? slot : -slot}%)`
  commitWithAnimation(ctx, el, target)
  state.followEngaged = false
}

/**
 * Animate an open drawer into its closed slot and flip host state on landing.
 * Returns false when the caller must fall back to a plain toggleSidebar()
 * (already closed, or prefers-reduced-motion).
 */
export function closeDrawerAnimated(ctx: ClientContext): boolean {
  if (!drawerOpen()) return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  const drawer = findDrawer()
  if (drawer === null) return false
  const slot = window.matchMedia(PHONE_DRAWER_QUERY).matches ? 100 : CLOSED_SLOT_PCT
  const target = `translateX(${frameRtl() ? slot : -slot}%)`
  commitWithAnimation(ctx, drawer, target)
  return true
}

/** Cancel the active stroke; an armed open follow must animate/toggle back closed. */
function abortStroke(ctx: ClientContext | null, immediate = false): void {
  if (state.pendingCommit !== null) {
    if (immediate) {
      finishPendingCommit()
      state.pendingCommit?.dispose?.()
    }
    return
  }
  const wasArmed = state.openFollowArmed
  state.openFollowArmed = false
  state.openFollowRefused = false
  revealDrawerContent()
  if (wasArmed && ctx !== null && state.followDrawer !== null && !immediate) {
    reset()
    commitFollowClose(ctx)
    return
  }
  releaseFollowStyles(immediate ? 'cleanup' : 'revert')
  reset()
  if (wasArmed && ctx !== null) {
    ctx.layout.toggleSidebar()
    state.cooldownUntil = performance.now() + COOLDOWN_MS
  }
}

/** Start a stroke; returns true when it may be tracked. */
function beginStroke(event: PointerEvent): boolean {
  if (!gesturesEnabled()) return false
  if (state.pendingCommit !== null || onCooldown()) return false
  if (modalOpen()) return false
  if (takeoverActive()) return false
  if (selectionOwnsStroke()) return false
  if (dragMarkYields(event)) return false
  if (floatingWidgetYields(event)) return false
  if (!(event.target instanceof Element)) return false
  if (findHorizontalScroller(chainFrom(event.target)) !== null) return false
  const open = drawerOpen()
  const panelOpen = filesPanelOpen()
  if (open || panelOpen) {
    const frame = getFrame()
    if (frame === null) return false
    const rect = frame.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right) return false
    if (event.clientY < rect.top || event.clientY > rect.bottom) return false
    if (event.target.closest('[class*="sessionRow"] button') !== null) return false
    state.strokeMode = openStateStartMode(open, panelOpen)
  } else {
    state.strokeMode = 'pending'
  }
  state.trackingPointer = event.pointerId
  state.tracking = false
  state.startX = event.clientX
  state.startY = event.clientY
  state.samples = [{ t: event.timeStamp, x: event.clientX }]
  return true
}

/** Lock to X once horizontal displacement reaches LOCK_PX; vertical cancels. */
function tryLock(event: PointerEvent, rtl: boolean): boolean {
  const dx = event.clientX - state.startX
  const dy = event.clientY - state.startY
  if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_PX) return false
  if (dragMarkYields(event) || floatingWidgetYields(event)) {
    reset()
    return false
  }
  if (Math.abs(dx) <= Math.abs(dy)) {
    reset()
    return false
  }
  state.tracking = true
  state.lockDrawerOpen = drawerOpen()
  if (state.strokeMode === 'pending') {
    const rightward = rtl ? dx < 0 : dx > 0
    state.strokeMode = closedStateStrokeMode(rightward)
  }
  if (state.strokeMode === 'files') {
    state.lockFilesOpen = filesPanelOpen()
    if (state.lockDrawerOpen) startFollow()
    else {
      state.strokeRtl = rtl
      state.followDrawer = getRightDrawer()
    }
    markStrokeLocked()
    return true
  }
  markStrokeLocked()
  startFollow()
  return true
}

function pushSample(event: PointerEvent): void {
  state.samples.push({ t: event.timeStamp, x: event.clientX })
  const cutoff = event.timeStamp - VELOCITY_WINDOW_MS
  let i = 0
  while (i < state.samples.length - 1 && state.samples[i]!.t < cutoff) i += 1
  if (i > 0) state.samples = state.samples.slice(i)
}

/** Classify once from the original host state, then settle from the finger pose. */
function endStroke(
  ctx: ClientContext,
  event: PointerEvent,
  rtl: boolean,
  viewportWidthPx: number,
): void {
  const wasTracking = state.tracking
  const armedOpen = state.openFollowArmed
  state.openFollowArmed = false
  state.openFollowRefused = false
  const filesMode = state.strokeMode === 'files'
  const filesOpenAtLock = state.lockFilesOpen
  const rightChanged = filesMode && !state.lockDrawerOpen &&
    (state.followDrawer !== getRightDrawer() || filesOpenAtLock !== filesPanelOpen())
  const vel = slidingVelocity(state.samples, VELOCITY_WINDOW_MS, event.timeStamp)
  const dx = event.clientX - state.startX
  const dy = event.clientY - state.startY
  const lockedOpen = state.lockDrawerOpen
  reset()
  if (!wasTracking) {
    if (armedOpen) commitFollowClose(ctx)
    return
  }
  const verdict =
    modalOpen() || rightChanged || (!armedOpen && onCooldown())
      ? ('none' as const)
      : filesMode
        ? classifyFilesSwipe(
            {
              distanceRatio: FILES_DISTANCE_RATIO,
              velocity: FILES_VELOCITY,
              lockPx: LOCK_PX,
              viewportWidthPx,
              panelOpen: filesOpenAtLock,
              drawerOpen: lockedOpen,
              drawerCloseDistanceRatio: CLOSE_DISTANCE_RATIO,
            },
            { dx, dy, velX: vel },
            rtl,
          )
        : classifySwipe(
            {
              openDistanceRatio: OPEN_DISTANCE_RATIO,
              closeDistanceRatio: CLOSE_DISTANCE_RATIO,
              openVelocity: OPEN_VELOCITY,
              closeVelocity: CLOSE_VELOCITY,
              lockPx: LOCK_PX,
              viewportWidthPx,
              drawerOpen: lockedOpen,
            },
            { dx, dy, velX: vel },
            rtl,
          )
  revealDrawerContent()
  if (armedOpen) {
    if (verdict === 'open') {
      releaseFollowStyles()
      state.cooldownUntil = performance.now() + COOLDOWN_MS
    } else {
      commitFollowClose(ctx)
    }
    if (event.target instanceof Element) markStrokeConsumed(event.target)
    return
  }
  if (!(event.target instanceof Element)) {
    if (verdict === 'close') commitFollowClose(ctx)
    else releaseFollowStyles()
    if (verdict === 'files') state.filesToggleFn()
    return
  }
  if (verdict === 'close') {
    markStrokeConsumed(event.target)
    commitFollowClose(ctx)
    return
  }
  releaseFollowStyles(verdict === 'files' ? 'commit' : 'revert')
  if (verdict === 'open') {
    markStrokeConsumed(event.target)
    ctx.layout.toggleSidebar()
    state.cooldownUntil = performance.now() + COOLDOWN_MS
  }
  if (verdict === 'files') {
    // Toggle first so the consume mark cannot swallow the programmatic click.
    state.filesToggleFn()
    markStrokeConsumed(event.target)
    state.cooldownUntil = performance.now() + COOLDOWN_MS
  }
  if (filesMode && verdict === 'none') {
    markStrokeConsumed(event.target)
  }
}

/**
 * Mark the released stroke up to the drawer (when started inside it, so a
 * genuine backdrop tap stays alive) or up to the frame otherwise.
 */
function markStrokeConsumed(target: Element): void {
  const drawer = findDrawer()
  const upTo =
    drawer !== null && drawer.contains(target) ? drawer : getFrame() ?? null
  markGestureConsumed(target, CONSUME_WINDOW_MS, upTo)
  state.consumedEl = target
}

function reset(): void {
  state.trackingPointer = 0
  state.tracking = false
  state.samples = []
  state.strokeMode = 'drawer'
  state.lockFilesOpen = false
  clearStrokeLocked()
}

function frameRtl(): boolean {
  const frame = getFrame()
  return frame !== null && getComputedStyle(frame).direction === 'rtl'
}

/** Install the gesture layer for the current mobile breakpoint. */
export function installSidebarSwipe(ctx: ClientContext, filesToggle: () => boolean): void {
  installMobileEffect(ctx, 'dsh-web-mobile: sidebar swipe gestures', () => {
    state = createSwipeState(filesToggle)
    const viewportWidth = (): number =>
      window.innerWidth || document.documentElement.clientWidth || 0

    const onPointerDown = (event: PointerEvent): void => {
      state.consumedEl = null
      clearStrokeLocked()
      clearStaleFollowStyles()
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
      if (state.trackingPointer !== 0 && state.trackingPointer !== event.pointerId) {
        abortStroke(ctx)
        return
      }
      beginStroke(event)
    }

    let moveGuardAt = 0
    let lockedPhone: HTMLElement | null = null
    let lockedWidth = 0

    const onPointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== state.trackingPointer) return
      if (!state.tracking || event.timeStamp - moveGuardAt >= 120) {
        moveGuardAt = event.timeStamp
        if (modalOpen() || takeoverActive()) { abortStroke(ctx); return }
      }
      if (!state.tracking) {
        if (selectionOwnsStroke()) { reset(); return }
        if (tryLock(event, frameRtl())) {
          lockedPhone = window.matchMedia(PHONE_DRAWER_QUERY).matches ? getFrame() : null
          lockedWidth = viewportWidth() * PHONE_DRAWER_FRACTION
          pushSample(event)
          applyFollow(ctx, event.clientX - state.startX, event.clientY - state.startY, lockedPhone, lockedWidth)
        }
      } else {
        pushSample(event)
        applyFollow(ctx, event.clientX - state.startX, event.clientY - state.startY, lockedPhone, lockedWidth)
      }
    }

    const onPointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== state.trackingPointer) return
      endStroke(ctx, event, frameRtl(), viewportWidth())
    }

    const onPointerCancel = (event: PointerEvent): void => {
      if (event.pointerId !== state.trackingPointer) return
      abortStroke(ctx)
    }

    const onClick = (event: MouseEvent): void => {
      if (state.consumedEl === null) return
      if (!(event.target instanceof Element)) return
      const overlay = event.target.closest(
        '[data-mobile-nav="hit"], [data-mobile-nav="fab"], [data-shell-leading]',
      )
      if (overlay !== null && !overlay.contains(state.consumedEl)) return
      if (!consumeIfGestured(event)) return
      event.stopPropagation()
      event.preventDefault()
      state.consumedEl = null
    }

    const onVisibility = (): void => {
      if (document.hidden) abortStroke(ctx)
    }

    const onTouchMove = (event: TouchEvent): void => {
      if (state.trackingPointer === 0) return
      if (event.touches.length !== 1 || !event.cancelable || document.hidden) {
        abortStroke(ctx)
        return
      }
      if (!state.tracking) return
      event.preventDefault()
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('pointermove', onPointerMove, true)
    document.addEventListener('pointerup', onPointerUp, true)
    document.addEventListener('pointercancel', onPointerCancel, true)
    document.addEventListener('click', onClick, true)
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    const onBlur = (): void => abortStroke(ctx)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('pointermove', onPointerMove, true)
      document.removeEventListener('pointerup', onPointerUp, true)
      document.removeEventListener('pointercancel', onPointerCancel, true)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('touchmove', onTouchMove, { capture: true } as EventListenerOptions)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      if (state.armRevealRaf !== 0) {
        cancelAnimationFrame(state.armRevealRaf)
        state.armRevealRaf = 0
      }
      abortStroke(ctx, true)
      state = createSwipeState()
    }
  })
}
