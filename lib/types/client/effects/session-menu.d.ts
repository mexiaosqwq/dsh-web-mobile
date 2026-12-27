/**
 * Session-row action-menu injection: on touch-primary devices (`TOUCH_QUERY`),
 * adds a "delete session" item to the host's per-row ⋯ menu (beside the
 * host's own items — rename / fork / archive, plus the 0.1.7 pin item; blank
 * and archived rows stay host-native) and drives the delete flow: row →
 * session id resolution, confirm dialog, delete endpoint, and list refresh.
 *
 * Row → session id reads host-owned stable anchors (`data-row-key` /
 * `data-dsha-session-select`); never walks React fiber or guesses by title.
 *
 * Source gating (2B): `contextMenus.register({ target: 'session' })` and
 * `sidebar.workspaces.session.menu.item` are shared by sidebar rows and header
 * breadcrumbs, and `ctx.contextMenus.opener` is set after synchronous
 * `resolve()` (and can stay stale across close). Restricting capture to
 * sidebar-row triggers, clearing on non-row triggers or menu close, and
 * binding each anchor to one `[role="menu"]` node scopes delete to rows only.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
/**
 * Install the mobile session-delete menu machinery under TOUCH_QUERY
 * — `(pointer: coarse)` at every width.
 * @param ctx - client root context.
 */
export declare function installSessionMenuDelete(ctx: ClientContext): void;
//# sourceMappingURL=session-menu.d.ts.map