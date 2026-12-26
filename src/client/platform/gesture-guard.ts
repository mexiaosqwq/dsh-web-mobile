/**
 * Platform gesture-consumption contract between the sidebar swipe layer and
 * document-level listeners (overlay drawer-close handlers, FAB / backdrop taps).
 *
 * Two independent signals cover different capture-phase timings:
 * - `markStrokeLocked` at axis lock (during pointermove, before any pointerup)
 *   lets earlier capture handlers yield on the stroke's own release event.
 * - `markGestureConsumed` after classification covers synthetic clicks arriving
 *   after the release (walking the ancestor chain up to `upTo`).
 */

/** Marked targets with their expiry timestamp (monotonic performance.now). */
const consumed = new WeakMap<EventTarget, number>()

/** True while the live stroke is axis-locked horizontal. */
let strokeLocked = false

/** Flag the live stroke as axis-locked horizontal (called by tryLock). */
export function markStrokeLocked(): void {
  strokeLocked = true
}

/** Clear the axis-lock flag (called by reset and on a new pointer epoch). */
export function clearStrokeLocked(): void {
  strokeLocked = false
}

/** True while a stroke is axis-locked horizontal (host handlers yield). */
export function isStrokeLocked(): boolean {
  return strokeLocked
}

/** Feature-detected ancestor check so non-DOM tests stay importable. */
function isElementLike(value: unknown): value is { parentElement: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'parentElement' in value &&
    (value as { parentElement?: unknown }).parentElement !== undefined
  )
}

/**
 * Mark `target` and its ancestors up to and including `upTo` as consumed for
 * `windowMs` ms.
 */
export function markGestureConsumed(
  target: EventTarget,
  windowMs: number,
  upTo?: Element | null,
): void {
  const until = performance.now() + windowMs
  if (!isElementLike(target)) {
    if ((typeof target !== 'object' && typeof target !== 'function') || target === null) return
    consumed.set(target, until)
    return
  }
  let el: { parentElement: unknown } | null = target
  while (el !== null) {
    consumed.set(el as unknown as EventTarget, until)
    if (el === upTo) break
    el = isElementLike(el.parentElement) ? el.parentElement : null
  }
}

/**
 * True when `event` belongs to a stroke already marked consumed (target or any
 * ancestor). Stale marks are cleared lazily.
 */
export function consumeIfGestured(event: Event): boolean {
  const now = performance.now()
  const target = event.target
  if (!isElementLike(target)) {
    if ((typeof target !== 'object' && typeof target !== 'function') || target === null) return false
    const until = consumed.get(target)
    if (until === undefined) return false
    if (until <= now) {
      consumed.delete(target)
      return false
    }
    return true
  }
  let el: { parentElement: unknown } | null = target
  while (el !== null) {
    const until = consumed.get(el as unknown as EventTarget)
    if (until !== undefined) {
      if (until <= now) {
        consumed.delete(el as unknown as EventTarget)
      } else {
        return true
      }
    }
    el = isElementLike(el.parentElement) ? el.parentElement : null
  }
  return false
}
