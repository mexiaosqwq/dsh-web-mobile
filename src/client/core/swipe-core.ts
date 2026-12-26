/**
 * Pure geometry, velocity, routing, and follow-transform math for sidebar and
 * files-panel swipe gestures. Zero DOM globals — every function runs directly
 * in node:test.
 */

/** Axis-lock threshold (px): once dominant axis moves this far, axis decides. */
export const LOCK_PX = 8
/** Open/close distance thresholds as fractions of viewport width. */
export const OPEN_DISTANCE_RATIO = 0.16
export const CLOSE_DISTANCE_RATIO = 0.13
/** Tail span (ms) for instantaneous fling velocity. */
export const VELOCITY_WINDOW_MS = 60
/** Instantaneous speed thresholds (px/ms) for open / close flings. */
export const OPEN_VELOCITY = 0.45
export const CLOSE_VELOCITY = 0.45
/** Minimum rightward travel (px) before early-committing the open follow. */
export const OPEN_FOLLOW_ARM_PX = 8
/** Required horizontal/vertical dominance at arm time to reject scroll flicks. */
export const OPEN_ARM_DOMINANCE = 1.2
/** Host closed-slot offset as percentage of drawer width (10% shadow overshoot). */
export const CLOSED_SLOT_PCT = 110
/** Open-follow percentage baseline (keeps a small subpixel margin while revealing the edge early). */
export const OPEN_FOLLOW_BASE_PCT = 101
/** Files-panel distance ratio and velocity threshold (shared across directions). */
export const FILES_DISTANCE_RATIO = 0.16
export const FILES_VELOCITY = 0.45

/** May an OPEN stroke arm yet? `travelPx` is rightward-logical; `dy` is raw. */
export function openArmReady(travelPx: number, dy: number): boolean {
  if (travelPx < OPEN_FOLLOW_ARM_PX) return false
  return Math.abs(travelPx) >= Math.abs(dy) * OPEN_ARM_DOMINANCE
}

export interface SwipeThresholds {
  openDistanceRatio: number
  closeDistanceRatio: number
  openVelocity: number
  closeVelocity: number
  lockPx: number
}

/**
 * Pure release decision for drawer strokes. `dx`/`dy` are raw pointer deltas
 * (RTL mirrors X through `rtl`), `velX` is the raw recent-span X velocity.
 * Closed state accepts rightward-logical only; open state accepts both
 * horizontal directions to match the bidirectional close gesture.
 */
export function classifySwipe(
  t: SwipeThresholds & { viewportWidthPx: number; drawerOpen: boolean },
  m: { dx: number; dy: number; velX: number },
  rtl: boolean,
): 'open' | 'close' | 'none' {
  const dx = rtl ? -m.dx : m.dx
  if (Math.abs(dx) <= t.lockPx) return 'none'
  if (Math.abs(dx) <= Math.abs(m.dy)) return 'none'
  if (t.drawerOpen) {
    const travel = Math.abs(dx)
    if (travel / t.viewportWidthPx >= t.closeDistanceRatio) return 'close'
    const velX = rtl ? -m.velX : m.velX
    if (velX > 0 !== dx > 0) return 'none'
    return Math.abs(velX) >= t.closeVelocity ? 'close' : 'none'
  }
  if (dx <= 0) return 'none'
  if (dx / t.viewportWidthPx >= t.openDistanceRatio) return 'open'
  const velX = rtl ? -m.velX : m.velX
  return velX >= t.openVelocity ? 'open' : 'none'
}

/** Threshold shape for the files classifier. */
export interface FilesThresholds {
  distanceRatio: number
  velocity: number
  lockPx: number
  viewportWidthPx: number
  /** Files panel mounted at lock time. */
  panelOpen: boolean
  /** Drawer open at lock time. */
  drawerOpen: boolean
  /** Distance gate for the drawer-open rightward cell (defaults to `distanceRatio`). */
  drawerCloseDistanceRatio?: number
}

/**
 * Pure release decision for files-panel strokes.
 * - leftward-logical only opens the panel when both drawer and panel are closed;
 * - rightward-logical closes the visible top (drawer first, then panel).
 */
export function classifyFilesSwipe(
  t: FilesThresholds,
  m: { dx: number; dy: number; velX: number },
  rtl: boolean,
): 'open' | 'close' | 'files' | 'none' {
  const dx = rtl ? -m.dx : m.dx
  if (Math.abs(dx) <= t.lockPx) return 'none'
  if (Math.abs(dx) <= Math.abs(m.dy)) return 'none'
  const velX = rtl ? -m.velX : m.velX
  if (dx < 0) {
    if (t.panelOpen || t.drawerOpen) return 'none'
    if (-dx / t.viewportWidthPx >= t.distanceRatio) return 'files'
    if (velX > 0 !== dx > 0) return 'none'
    return -velX >= t.velocity ? 'files' : 'none'
  }
  if (t.drawerOpen) {
    const closeRatio = t.drawerCloseDistanceRatio ?? t.distanceRatio
    if (dx / t.viewportWidthPx >= closeRatio) return 'close'
    if (velX <= 0) return 'none'
    return velX >= t.velocity ? 'close' : 'none'
  }
  if (t.panelOpen) {
    if (dx / t.viewportWidthPx >= t.distanceRatio) return 'files'
    if (velX > 0 !== dx > 0) return 'none'
    return velX >= t.velocity ? 'files' : 'none'
  }
  return 'none'
}

/**
 * Tail-slope velocity (px/ms) across the last two samples inside `windowMs`
 * ending at `now`. Returns 0 when fewer than two samples qualify or dt <= 0.
 */
export function slidingVelocity(
  samples: Array<{ t: number; x: number }>,
  windowMs: number,
  now: number,
): number {
  const cutoff = now - windowMs
  const inWindow = samples.filter((s) => s.t >= cutoff)
  if (inWindow.length < 2) return 0
  const a = inWindow[inWindow.length - 2]!
  const b = inWindow[inWindow.length - 1]!
  const dt = b.t - a.t
  if (dt <= 0) return 0
  return (b.x - a.x) / dt
}

/** Top-most open panel owns strokes started while any panel is open. */
export function openStateStartMode(drawerOpen: boolean, panelOpen: boolean): 'drawer' | 'files' {
  return !drawerOpen && panelOpen ? 'files' : 'drawer'
}

/** When both panels are shut, logical swipe direction selects the family. */
export function closedStateStrokeMode(rightward: boolean): 'drawer' | 'files' {
  return rightward ? 'drawer' : 'files'
}

/**
 * Pure px follow mapping (wide-touch close follow + reference open semantics).
 * Returns null when the sample has no follow for the current direction.
 */
export function followTranslate(
  closedTx: number,
  dx: number,
  rtl: boolean,
  drawerOpen: boolean,
): number | null {
  const dir = closedTx <= 0 ? -1 : 1
  const slot = Math.abs(closedTx)
  const d = rtl ? -dx : dx
  if (drawerOpen) {
    if (d >= 0) return null
    return dir * Math.min(slot, -d) + 0
  }
  if (d <= 0) return null
  return dir * (slot - Math.min(slot, d)) + 0
}

/**
 * Symbolic percentage follow transform for the open direction so the baseline
 * stays accurate when the host swaps the collapsed rail for the full drawer.
 */
export function followOpenTransform(travelPx: number, rtl: boolean): string | null {
  const t = rtl ? -travelPx : travelPx
  if (t <= 0) return null
  return rtl
    ? `translateX(max(0px, calc(${OPEN_FOLLOW_BASE_PCT}% - ${t}px)))`
    : `translateX(min(0px, calc(-${OPEN_FOLLOW_BASE_PCT}% + ${t}px)))`
}

/** Minimal ancestor snapshot for the horizontal-scroller walk. */
export interface SwipeChainNode {
  parent: SwipeChainNode | null
  scrollWidth: number
  clientWidth: number
  overflowX: string
}

/**
 * Return the innermost horizontally scrollable ancestor (`overflow-x` auto or
 * scroll AND overflowing by more than 1px for subpixel rounding), or null.
 */
export function findHorizontalScroller(node: SwipeChainNode | null): SwipeChainNode | null {
  let cur = node
  while (cur !== null) {
    if (
      (cur.overflowX === 'auto' || cur.overflowX === 'scroll') &&
      cur.scrollWidth > cur.clientWidth + 1
    ) {
      return cur
    }
    cur = cur.parent
  }
  return null
}
