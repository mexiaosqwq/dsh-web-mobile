/** How a follow hands its inline poses back to the stylesheet.
 * - `cleanup`: drop the pair right away (a new follow is about to overwrite
 *   it, or the effect is tearing down). No reads.
 * - `revert`: let the compositor paint the finger pose first (double rAF),
 *   then drop the inline pair so the stylesheet transition starts from it.
 *   The old code forced a synchronous layout (`getBoundingClientRect`) to
 *   capture that pose; the two-frame handoff gets the same before-change
 *   style without touching layout (2026-12-18 P0-2). Self-cancelling: if a
 *   newer follow/commit already rewrote the poses, the deferred clear backs
 *   off.
 * - `commit`: the close commit writes its own transition + target in the same
 *   task, so the finger pose must be snapshotted *now*; a style-only
 *   `getComputedStyle` read (no layout) does that before the inline pair is
 *   dropped. */
export type FollowReleaseMode = 'cleanup' | 'revert' | 'commit';
export declare function drawerProgress(width: number, dx: number, start: number, side: 1 | -1): number;
export declare function beginPhoneDrawerFollow(frame: HTMLElement, side: 1 | -1, rtl: boolean): {
    frame: HTMLElement;
    move(progress: number): void;
    release(mode?: FollowReleaseMode): void;
};
export declare function holdPhoneDrawerClosed(frame: HTMLElement): void;
/** The host layout store can commit React after toggleSidebar returns. Keep
 * the final pose until its DOM marker changes, or release if the flip fails. */
export declare function finishPhoneDrawerClose(frame: HTMLElement, release: () => void): (() => void) | undefined;
//# sourceMappingURL=drawer-motion.d.ts.map