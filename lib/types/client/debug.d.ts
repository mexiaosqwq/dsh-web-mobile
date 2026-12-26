import type { Context as ClientContext } from '@deepseek-ai/cordis';
/**
 * Revision from a plugin bundle URL, or null when it carries none.
 * The host mints it per build (`dsh-client-modules` HASH_REVISION_LENGTH = 12)
 * and stamps the same value on the URL it actually serves, so it answers
 * "which build is this page running" with no build-time injection.
 */
export declare function parseBundleRev(url: string | null | undefined): string | null;
export declare function installDebugBadge(ctx: ClientContext): void;
//# sourceMappingURL=debug.d.ts.map