import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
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