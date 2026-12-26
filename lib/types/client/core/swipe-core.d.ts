/**
 * Pure geometry, velocity, routing, and follow-transform math for sidebar and
 * files-panel swipe gestures. Zero DOM globals — every function runs directly
 * in node:test.
 */
/** Axis-lock threshold (px): once dominant axis moves this far, axis decides. */
export declare const LOCK_PX = 8;
/** Open/close distance thresholds as fractions of viewport width. */
export declare const OPEN_DISTANCE_RATIO = 0.16;
export declare const CLOSE_DISTANCE_RATIO = 0.13;
/** Tail span (ms) for instantaneous fling velocity. */
export declare const VELOCITY_WINDOW_MS = 60;
/** Instantaneous speed thresholds (px/ms) for open / close flings. */
export declare const OPEN_VELOCITY = 0.45;
export declare const CLOSE_VELOCITY = 0.45;
/** Minimum rightward travel (px) before early-committing the open follow. */
export declare const OPEN_FOLLOW_ARM_PX = 8;
/** Required horizontal/vertical dominance at arm time to reject scroll flicks. */
export declare const OPEN_ARM_DOMINANCE = 1.2;
/** Host closed-slot offset as percentage of drawer width (10% shadow overshoot). */
export declare const CLOSED_SLOT_PCT = 110;
/** Open-follow percentage baseline (keeps a small subpixel margin while revealing the edge early). */
export declare const OPEN_FOLLOW_BASE_PCT = 101;
/** Files-panel distance ratio and velocity threshold (shared across directions). */
export declare const FILES_DISTANCE_RATIO = 0.16;
export declare const FILES_VELOCITY = 0.45;
/** May an OPEN stroke arm yet? `travelPx` is rightward-logical; `dy` is raw. */
export declare function openArmReady(travelPx: number, dy: number): boolean;
export interface SwipeThresholds {
    openDistanceRatio: number;
    closeDistanceRatio: number;
    openVelocity: number;
    closeVelocity: number;
    lockPx: number;
}
/**
 * Pure release decision for drawer strokes. `dx`/`dy` are raw pointer deltas
 * (RTL mirrors X through `rtl`), `velX` is the raw recent-span X velocity.
 * Closed state accepts rightward-logical only; open state accepts both
 * horizontal directions to match the bidirectional close gesture.
 */
export declare function classifySwipe(t: SwipeThresholds & {
    viewportWidthPx: number;
    drawerOpen: boolean;
}, m: {
    dx: number;
    dy: number;
    velX: number;
}, rtl: boolean): 'open' | 'close' | 'none';
/** Threshold shape for the files classifier. */
export interface FilesThresholds {
    distanceRatio: number;
    velocity: number;
    lockPx: number;
    viewportWidthPx: number;
    /** Files panel mounted at lock time. */
    panelOpen: boolean;
    /** Drawer open at lock time. */
    drawerOpen: boolean;
    /** Distance gate for the drawer-open rightward cell (defaults to `distanceRatio`). */
    drawerCloseDistanceRatio?: number;
}
/**
 * Pure release decision for files-panel strokes.
 * - leftward-logical only opens the panel when both drawer and panel are closed;
 * - rightward-logical closes the visible top (drawer first, then panel).
 */
export declare function classifyFilesSwipe(t: FilesThresholds, m: {
    dx: number;
    dy: number;
    velX: number;
}, rtl: boolean): 'open' | 'close' | 'files' | 'none';
/**
 * Tail-slope velocity (px/ms) across the last two samples inside `windowMs`
 * ending at `now`. Returns 0 when fewer than two samples qualify or dt <= 0.
 */
export declare function slidingVelocity(samples: Array<{
    t: number;
    x: number;
}>, windowMs: number, now: number): number;
/** Top-most open panel owns strokes started while any panel is open. */
export declare function openStateStartMode(drawerOpen: boolean, panelOpen: boolean): 'drawer' | 'files';
/** When both panels are shut, logical swipe direction selects the family. */
export declare function closedStateStrokeMode(rightward: boolean): 'drawer' | 'files';
/**
 * Pure px follow mapping (wide-touch close follow + reference open semantics).
 * Returns null when the sample has no follow for the current direction.
 */
export declare function followTranslate(closedTx: number, dx: number, rtl: boolean, drawerOpen: boolean): number | null;
/**
 * Symbolic percentage follow transform for the open direction so the baseline
 * stays accurate when the host swaps the collapsed rail for the full drawer.
 */
export declare function followOpenTransform(travelPx: number, rtl: boolean): string | null;
/** Minimal ancestor snapshot for the horizontal-scroller walk. */
export interface SwipeChainNode {
    parent: SwipeChainNode | null;
    scrollWidth: number;
    clientWidth: number;
    overflowX: string;
}
/**
 * Return the innermost horizontally scrollable ancestor (`overflow-x` auto or
 * scroll AND overflowing by more than 1px for subpixel rounding), or null.
 */
export declare function findHorizontalScroller(node: SwipeChainNode | null): SwipeChainNode | null;
//# sourceMappingURL=swipe-core.d.ts.map