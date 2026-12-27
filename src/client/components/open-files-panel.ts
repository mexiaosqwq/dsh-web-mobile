import { getRightDrawer } from '../platform/frame.ts'

/** The host's own right-sidebar opener (ui-sidebar-right: ExpandButton). */
export const HOST_FILES_OPENER = '[data-sidebar-right-expand]'
/** The host's collapse control, mounted while the right sidebar is open. */
export const HOST_FILES_CLOSER = '[data-sidebar-right-toggle]'

/** Minimal document surface this helper needs (injectable for tests). */
interface FilesPanelDocument {
  querySelector: (selector: string) => unknown
}

/** Minimal host right-sidebar service surface used to reveal the Files tab. */
export interface SidebarRightFilesService {
  openTab?: (id: string, opts?: unknown) => unknown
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
export function openFilesPanel(
  doc?: FilesPanelDocument,
  sidebarRight?: SidebarRightFilesService,
): boolean {
  if (typeof sidebarRight?.openTab === 'function') {
    try {
      sidebarRight.openTab('files')
      return true
    } catch {
      // No current session surface or host open failed; fall back to DOM controls.
    }
  }
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined)
  if (targetDoc === undefined) return false
  // Toggle semantics, because the host swaps controls with the panel state
  // (measured on 0.1.5): while the panel is CLOSED the only opener is
  // `data-sidebar-right-expand`; once it is OPEN that element is unmounted and
  // only `data-sidebar-right-toggle` (Collapse right sidebar) remains. Acting
  // on the expand button alone was a no-op whenever the panel happened to be
  // already open — the exact "tap does nothing / position looks wrong" report.
  // Closing first also keeps the control reachable: the full-screen panel
  // covers the header, so a second tap could never reach our button.
  // 0.2.2 (dsh-client-ui-sidebar-right ExpandButton): on mobile devices the
  // expand button is NOT unmounted while the panel is open - it stays rendered
  // with `disabled`, so clicking it is a no-op and the panel could never be
  // closed from the header (real device 2026-11-05: repeated taps on the files
  // button left the panel open). A disabled opener counts as absent.
  // Scoped to the panel's own root when we are talking to the live document:
  // the closer lives inside [data-sidebar-right-panel], and an unscoped
  // document query can hit an unrelated same-named control elsewhere on the
  // page. A caller-supplied `doc` (unit-test fake) has no panel root, so it
  // keeps the plain lookup.
  const root: Pick<Document, 'querySelector'> =
    typeof document !== 'undefined' && targetDoc === document ? (getRightDrawer() ?? targetDoc) : targetDoc
  const closer = root.querySelector(HOST_FILES_CLOSER) as { click?: () => void } | null
  const opener = root.querySelector(HOST_FILES_OPENER) as { click?: () => void; disabled?: unknown } | null
  const openerUsable = typeof opener?.click === 'function' && opener.disabled !== true
  const hostControl = openerUsable ? opener : closer
  // Duck-typed on purpose: any element exposing click() acts as the control.
  if (typeof hostControl?.click === 'function') {
    hostControl.click()
    return true
  }
  return false
}
