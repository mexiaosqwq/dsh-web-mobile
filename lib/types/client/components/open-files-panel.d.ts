/** The host's own right-sidebar opener (ui-sidebar-right: ExpandButton). */
export declare const HOST_FILES_OPENER = "[data-sidebar-right-expand]";
/** The host's collapse control, mounted while the right sidebar is open. */
export declare const HOST_FILES_CLOSER = "[data-sidebar-right-toggle]";
/** Minimal document surface this helper needs (injectable for tests). */
interface FilesPanelDocument {
    querySelector: (selector: string) => unknown;
}
/** Minimal host right-sidebar service surface used to reveal the Files tab. */
export interface SidebarRightFilesService {
    openTab?: (id: string, opts?: unknown) => unknown;
}
/**
 * Open or reveal the host's right sidebar (`sidebarRight.openTab('files')` when
 * available, falling back to `data-sidebar-right-expand` /
 * `data-sidebar-right-toggle`).
 *
 * When `sidebarRight?.openTab` is present, calling `openTab('files')` keeps an
 * already-open panel open instead of toggling it shut. If the service is absent
 * or throws (e.g. no session surface is mounted), it falls back cleanly to the
 * host's DOM controls.
 *
 * Returns true when either path took the action, or false when no usable host
 * service or control is present.
 */
export declare function openFilesPanel(doc?: FilesPanelDocument, sidebarRight?: SidebarRightFilesService): boolean;
export {};
//# sourceMappingURL=open-files-panel.d.ts.map