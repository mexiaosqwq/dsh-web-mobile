import type { Context as ClientContext } from '@deepseek-ai/cordis';
export { classifyFilesSwipe, classifySwipe, closedStateStrokeMode, findHorizontalScroller, followOpenTransform, followTranslate, openArmReady, openStateStartMode, slidingVelocity, type FilesThresholds, type SwipeChainNode, type SwipeThresholds, } from '../core/swipe-core.ts';
/** True when the host's right sidebar files panel carries its open marker. */
export declare function filesPanelOpen(): boolean;
/**
 * True when a full-screen takeover (taskboard / ssh) or any host
 * conversation.view overlay (`[data-conversation-composer-overlay]`) owns
 * the frame so horizontal content scrolling wins over drawer edge swipes.
 */
export declare function takeoverActive(): boolean;
/**
 * Whether a live, non-collapsed text selection owns the pointer stroke.
 * Reads both the document selection and a focused input/textarea's
 * selectionStart/End (disjoint in browsers).
 */
export declare function selectionOwnsStroke(): boolean;
/**
 * Positional yield for draggable floating widgets without cooperation marks.
 * Named dockkit float hosts win before the frame exclusion; plain descendants
 * inside our frame are excluded so FAB / backdrop / drawer controls keep their
 * own gesture semantics.
 * ponytail: shape ≈ draggable can match a static small positioned badge; real
 * widgets outside the cap should raise `data-mobile-nav-dragging`.
 */
export declare function findFloatingWidget(target: Element): Element | null;
/**
 * Animate an open drawer into its closed slot and flip host state on landing.
 * Returns false when the caller must fall back to a plain toggleSidebar()
 * (already closed, or prefers-reduced-motion).
 */
export declare function closeDrawerAnimated(ctx: ClientContext): boolean;
/** Install the gesture layer for the current mobile breakpoint. */
export declare function installSidebarSwipe(ctx: ClientContext, filesToggle: () => boolean): void;
//# sourceMappingURL=sidebar-swipe.d.ts.map