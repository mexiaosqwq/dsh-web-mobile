import type { Context as ClientContext } from '@deepseek-ai/cordis';
/**
 * Mobile drawer jank bypass (DSH 0.3.0-rc.4).
 *
 * Measured on a 6,435-node session (headless Chromium 390x844):
 *   1. Host SidebarRoot.module.css:90-92 ships an unmatched Windows :has rule
 *      (`html[data-windows-titlebar]:has([data-sidebar-collapsed='true'])`)
 *      that still triggers full-page Blink :has invalidation (134.6ms -> 0.5ms).
 *      1b gates the host `settings.general.group` non-subject :has divider rule
 *      while Settings is closed (2,827-node universal recalc -> 0).
 *   2. (Opt-in A/B switch only, default OFF = 3A) Native host `inert` on the 5
 *      shell columns is restored by default (`shouldBypassInert(options) === false`)
 *      so collapsed sidebars and background columns stay unfocusable/unclickable.
 *      Pass `{ bypassInert: true }` or set `dsh-web-mobile:bypass-inert=1` /
 *      `?mobile-nav-bypass-inert=1` for W4 real-device A/B comparison.
 *   3. Clicking the host sidebar toggle (including `[data-sidebar-opener]`) arms
 *      `markDrawerTransition()`, so focus-gesture-guard defers useModalLayer's
 *      synchronous `focus()` until the slide completes.
 *
 * Every mutation and (when opted in) descriptor is restored cleanly on dispose /
 * breakpoint exit.
 */
export interface DrawerJankBypassOptions {
    bypassInert?: boolean;
}
export declare function shouldBypassInert(options?: DrawerJankBypassOptions): boolean;
export declare function stripWindowsCollapsedHas(css: string): {
    css: string;
    removed: boolean;
};
/**
 * Strip the host `dsh-client-ui-settings-general` last-item divider rule
 * (`:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *)))`).
 * Measured on a 4,905-node session (Chromium 149): this single rule triggers
 * Blink universal invalidation (2,827–2,828 elements / 72–129ms) on ANY DOM
 * insertion anywhere in the page, even while Settings is closed.
 *
 * Scans CSS blocks linearly (no backtracking regex): an earlier `[^{}]*...`
 * pattern caused O(N^2) ReDoS on large brace-free chunks in `<style>` tags.
 */
export declare function stripSettingsGeneralLastItemHas(css: string): {
    css: string;
    removed: boolean;
};
export declare function installDrawerJankBypass(ctx: ClientContext, options?: DrawerJankBypassOptions): void;
//# sourceMappingURL=drawer-jank-bypass.d.ts.map