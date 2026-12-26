/**
 * Shared viewport event bus (zero module-level mutable state).
 *
 * Multiple effects react to `window.resize`, `window.orientationchange`,
 * `visualViewport.resize`, and `visualViewport.scroll`. Registering one native
 * listener per event channel per `window` instance (stored in a WeakMap so
 * test harnesses swapping `globalThis.window` stay isolated) attaches lazily
 * when the first subscriber joins and detaches as soon as the last leaves.
 */
export interface ViewportBusOptions {
    /** Also wake on `window.orientationchange`. Default false. */
    orientation?: boolean;
    /** Also wake on `visualViewport.scroll`. Default false. */
    scroll?: boolean;
}
/**
 * Subscribe `listener` to `window.resize` + `visualViewport.resize`, and
 * optionally `orientationchange` and/or `visualViewport.scroll`.
 * Returns an idempotent unsubscribe function.
 */
export declare function subscribeViewport(listener: () => void, options?: ViewportBusOptions): () => void;
//# sourceMappingURL=viewport-bus.d.ts.map