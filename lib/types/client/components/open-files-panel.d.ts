/** The host's own right-sidebar opener (ui-sidebar-right: ExpandButton). */
export declare const HOST_FILES_OPENER = "[data-sidebar-right-expand]";
/** The host's collapse control, mounted while the right sidebar is open. */
export declare const HOST_FILES_CLOSER = "[data-sidebar-right-toggle]";
/** Minimal document surface this helper needs (injectable for tests). */
interface FilesPanelDocument {
    querySelector: (selector: string) => unknown;
}
/**
 * Toggle the host's right sidebar (`data-sidebar-right-expand` /
 * `data-sidebar-right-toggle`), which holds the workspace file tree. The host
 * renders its opener inside `headerCorner`, which the desktop layout hides
 * with `display: none`, so acting on it programmatically is the supported
 * path.
 *
 * Returns true when the official sidebar took the action, or false when no
 * usable host control is present.
 */
export declare function openFilesPanel(doc?: FilesPanelDocument): boolean;
export {};
//# sourceMappingURL=open-files-panel.d.ts.map