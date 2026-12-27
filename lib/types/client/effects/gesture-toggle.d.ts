import type { Context as ClientContext } from '@deepseek-ai/cordis';
/** Read the preference. Fail-open: a blocked/corrupt store means gestures ON. */
export declare function gesturesEnabled(): boolean;
/** Persist the preference. A blocked store degrades to this session only. */
export declare function setGesturesEnabled(on: boolean): void;
/** Flip the stored preference and return the effective state after persistence. */
export declare function toggleGesturesEnabled(): boolean;
/**
 * Register the swipe-gesture switch into the official General → Interaction
 * settings list slot while the mobile breakpoint is active.
 * @param ctx - client root context.
 */
export declare function installGestureSetting(ctx: ClientContext): void;
//# sourceMappingURL=gesture-toggle.d.ts.map