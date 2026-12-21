import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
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
export declare function installDrawerJankBypass(ctx: ClientContext): void;
//# sourceMappingURL=drawer-jank-bypass.d.ts.map