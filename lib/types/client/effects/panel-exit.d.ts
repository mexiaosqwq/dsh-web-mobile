import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { ILayout } from '@deepseek-ai/dsh-client-ui-layout/client';
import type { ReconcilerTask } from '../core/reconciler-core.ts';
/**
 * `ctx.layout.selectPanel` is part of the `ILayout` contract in
 * `@deepseek-ai/dsh-client-ui-layout` (>=0.3.0-rc.1).
 */
/** The three exit routes plus the capability gate they all share. */
export interface PanelExit {
    /** Leave the panel (no-op when the host has no panel-selection API). */
    exit: () => void;
    /**
     * Step back ONE level: click the host's own 「返回上一级」 control when a
     * panel subpage is open, otherwise leave the panel. Shares exit's in-flight
     * and disposed guards.
     */
    back: () => void;
    /** Whether a panel subpage currently carries the host's own back control. */
    subpageOpen: () => boolean;
    /**
     * Whether a panel owns the main area, IGNORING the in-flight exit window.
     * The FAB reads this one: its icon must not flip back to 「打开目录」 halfway
     * through the panel's departure.
     */
    panelOpen: () => boolean;
    /** The system-back route, for the shared reconciler. */
    task: ReconcilerTask;
    /**
     * Release every handle this instance owns: the main-timeline timer/frame
     * callback, the exit marker (only when this instance still owns it) and the
     * frozen snapshot. Must run from the owning `ctx.effect` disposer.
     */
    dispose: () => void;
}
/**
 * Leave the panel: freeze the panel into a plugin-owned snapshot that slides back
 * out to the side, and let the conversation come back on the SAME tick
 * (2026-10-07: 店主先报「退出像掉帧、直接回聊天界面」，再报「空档有点久了。」)
 *
 * Two earlier shapes and why they failed:
 *  · marker-then-swap only: React unmounts the panel inside that same commit, so
 *    the exit animation painted an empty 0×0 slot — measured frame by frame, the
 *    panel element was already gone on the first frame after the tap;
 *  · animate-the-real-panel-first: the departure became visible, but the
 *    conversation's remount commit (~390ms on a long session) then started 220ms
 *    later — the owner felt exactly that added blank window.
 *
 * Current shape: clone the panel into `[data-mobile-nav="panel-ghost"]` (fixed,
 * pointer-events:none), swap RIGHT AWAY, then slide the clone out over
 * `PANEL_GHOST_MS` (the drawer's .28s). The clone's transform/opacity run on the
 * compositor, so the slide stays smooth while the main thread pays for the
 * conversation remount — no added gap, and the direction matches the drawer the
 * owner asked to copy.
 *
 * @param layout - `ctx.layout` (must expose `selectPanel`).
 * @returns the exit action (idempotent while an exit is in flight, so a double
 *   tap cannot queue two swaps) and the system-back reconciler task.
 */
export declare function createPanelExit(layout: Pick<ILayout, 'selectPanel'>): PanelExit;
/**
 * The system back key / back gesture exits the top layer.
 *
 * Pre-arms one history entry per open back layer (overlays, question fullscreen,
 * right drawer, sidebar panel root + subpages) and never pushes inside popstate
 * (this WebView drops same-task pushState). `armed` / `target` / `pending` are
 * unified counts; `selfBackPending` counts our own `history.back()` echoes with
 * a safety timeout, and `pending` also carries a timeout so an unconsumed Escape
 * cannot permanently leak a layer slot.
 */
export declare function createPanelBackExitTask(exitPanel: () => void, supported: boolean, backOneLevel: () => void, subpageControl: (open?: boolean) => HTMLElement | null, syncPanelOpen?: (open: boolean) => void): ReconcilerTask;
/**
 * Tapping the already-selected panel row again returns to the conversation.
 * Unselected rows are left alone — they still go through the host's own
 * `selectPanel(id)`.
 *
 * Runs in the capture phase so it can stop the host's onClick. The drawer close
 * rides the same click (phone-chrome's navigation-tap whitelist), which is the
 * only ordering that survives a touch: closing the drawer on pointerup cancels
 * the synthesized click entirely (see the 抽屉导航 click pitfall).
 */
export declare function installPanelRowExit(ctx: ClientContext, exitPanel: () => void): void;
//# sourceMappingURL=panel-exit.d.ts.map