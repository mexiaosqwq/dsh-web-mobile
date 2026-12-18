import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
/** Above this many DOM elements the idle prewarm is skipped. The hidden
 * open→close is a pure optimization; on full-history pages (20k+ elements) its
 * two mounts cost more than the first open it saves (measured 0.6–1.7s
 * main-thread stalls), while the default paginated session sits around 4.7k.
 * Heavy sessions therefore keep their first open cold. */
export declare const PREWARM_MAX_ELEMENTS = 8000;
/**
 * @param filesToggle - the host right-sidebar toggle, injected by the
 *   composition root. It is a TOGGLE, not an opener: calling it once while the
 *   dock is closed mounts it, calling it again closes it. This is the same
 *   function the swipe layer receives (components/open-files-panel.ts resolves
 *   the host's own expand/collapse control and clicks it), so the prewarm drives
 *   the real host entry point rather than a plugin imitation.
 */
export declare function installDrawerPrewarm(ctx: ClientContext, filesToggle: () => boolean): void;
//# sourceMappingURL=drawer-prewarm.d.ts.map