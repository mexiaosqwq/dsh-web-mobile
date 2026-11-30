export declare function drawerProgress(width: number, dx: number, start: number, side: 1 | -1): number;
export declare function beginPhoneDrawerFollow(frame: HTMLElement, side: 1 | -1, rtl: boolean): {
    frame: HTMLElement;
    move(progress: number): void;
    release(): void;
};
export declare function holdPhoneDrawerClosed(frame: HTMLElement): void;
/** The host layout store can commit React after toggleSidebar returns. Keep
 * the final pose until its DOM marker changes, or release if the flip fails. */
export declare function finishPhoneDrawerClose(frame: HTMLElement, release: () => void): (() => void) | undefined;
//# sourceMappingURL=drawer-motion.d.ts.map