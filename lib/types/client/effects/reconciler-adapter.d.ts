import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { ReconcilerTask } from '../core/reconciler-core.ts';
/**
 * Per-root local MutationObservers for every mobile DOM reconciler. Tasks can
 * be registered from React or plain effects; they only run while the mobile
 * breakpoint is active and are re-armed automatically on width changes.
 */
export declare function installReconciler(ctx: ClientContext): () => void;
/** Register a reconciler task. The returned disposer removes it immediately. */
export declare function addReconcilerTask(task: ReconcilerTask): () => void;
//# sourceMappingURL=reconciler-adapter.d.ts.map