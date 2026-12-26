import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { ObservableSnapshot, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store';
import type { SlotCore, SlotMap } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { MobileNavKey } from './i18n/locales.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        slots: SlotCore & {
            inject<K extends keyof SlotMap & string>(key: K, register: () => () => void): () => void;
        };
        sessions: {
            list: ObservableSnapshot<{
                byId: Record<string, unknown>;
            }>;
            binding(id: string): {
                session: {
                    getSnapshot(): {
                        hasMore?: boolean;
                        loadingOlder?: boolean;
                    };
                    loadOlder(): Promise<void>;
                };
            } | undefined;
        };
    }
}
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        /** Directory-drawer controls copy. */
        'dshWebMobileNav': MobileNavKey;
    }
    interface SessionStandardProps {
        sessionId: string;
        useSession: SnapshotSelectorHook<{
            readonly subagent: unknown;
        }>;
    }
}
/**
 * Required services (cordis fiber inject — the loader passes all module exports
 * as an object plugin). `inject` is a HARD dependency: a missing service stops
 * the whole plugin from loading, so nothing may be listed here that the client
 * does not actually read (issue #86 removed the never-read `workspaces`).
 */
export declare const inject: string[];
/**
 * Mobile-adaptive shell, browser half: injects the mobile stylesheet, then
 * contributes the directory toggle to the session header and the backdrop +
 * floating button to the shell overlay.
 * @param ctx - client root context.
 */
export declare function apply(ctx: ClientContext): void;
//# sourceMappingURL=index.d.ts.map