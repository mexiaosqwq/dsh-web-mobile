/** 一条行离带顶多近才算「正在读的那条」。滚动常常停在小数偏移上，所以需要容差；
 *  给到 8px 仍能分辨相邻两条提问（真机上一条提问的高度远大于此）。 */
export declare const STEP_TOLERANCE_PX = 8;
/** Which way one step goes. */
export type JumpStep = 'prev' | 'next';
/**
 * Binary-search a monotonically ascending list of row offsets relative to the
 * conversation band top. Keeps long-chat scroll probes O(log N) instead of
 * measuring every row's layout box on every scroll tick.
 */
export declare function findStepIndex(count: number, offsetAt: (index: number) => number, step: JumpStep): number;
/**
 * Index of the user row one step away from the reading position.
 *
 * @param offsets - row top edges relative to the conversation band top, in DOM
 *   order (ascending). Ties or jitter inside {@link STEP_TOLERANCE_PX} count as
 *   the band top itself.
 * @param step - 'prev' walks up, 'next' walks down.
 * @returns the row index, or -1 when that direction has nothing to land on.
 */
export declare function pickStepRow(offsets: readonly number[], step: JumpStep): number;
export interface JumpButtonState {
    readonly busy: boolean;
    readonly hasRows: boolean;
    readonly hasMore: boolean;
    readonly hasPrev: boolean;
    readonly hasNext: boolean;
    readonly atTail: boolean;
    readonly hasSelection: boolean;
}
/** SVG path data for the four jump keys (16×16 viewBox). */
export declare const JUMP_ICONS: {
    readonly top: "M3.5 7.5 8 3l4.5 4.5M3.5 13 8 8.5l4.5 4.5";
    readonly prev: "M3.5 10.25 8 5.75l4.5 4.5";
    readonly next: "M3.5 5.75 8 10.25l4.5-4.5";
    readonly bottom: "M3.5 3 8 7.5l4.5-4.5M3.5 8.5 8 13l4.5-4.5";
};
export type JumpDirection = keyof typeof JUMP_ICONS;
/** Disabled flags in button order: [top, prev, next, bottom]. */
export declare function computeJumpDisabled(state: JumpButtonState): [boolean, boolean, boolean, boolean];
/**
 * Scroll offset that puts one row's top edge just under the band top.
 *
 * @param scrollTop - the scroller's current offset.
 * @param rowTop - the row's viewport top edge.
 * @param bandTop - the conversation band's viewport top edge.
 * @param inset - breathing room kept above the landed row.
 * @returns the offset to assign to `scrollTop`, never below 0.
 */
export declare function landingScrollTop(scrollTop: number, rowTop: number, bandTop: number, inset: number): number;
//# sourceMappingURL=chat-jump.d.ts.map