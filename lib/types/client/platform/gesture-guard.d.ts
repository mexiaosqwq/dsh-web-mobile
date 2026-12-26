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
/** Flag the live stroke as axis-locked horizontal (called by tryLock). */
export declare function markStrokeLocked(): void;
/** Clear the axis-lock flag (called by reset and on a new pointer epoch). */
export declare function clearStrokeLocked(): void;
/** True while a stroke is axis-locked horizontal (host handlers yield). */
export declare function isStrokeLocked(): boolean;
/**
 * Mark `target` and its ancestors up to and including `upTo` as consumed for
 * `windowMs` ms.
 */
export declare function markGestureConsumed(target: EventTarget, windowMs: number, upTo?: Element | null): void;
/**
 * True when `event` belongs to a stroke already marked consumed (target or any
 * ancestor). Stale marks are cleared lazily.
 */
export declare function consumeIfGestured(event: Event): boolean;
//# sourceMappingURL=gesture-guard.d.ts.map