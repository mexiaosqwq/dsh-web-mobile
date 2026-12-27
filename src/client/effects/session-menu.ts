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
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { MOBILE_QUERY, TOUCH_QUERY, installMobileEffect } from '../platform/breakpoints.ts'
import { getFrame } from '../platform/frame.ts'
import { toggleDrawer } from './drawer-close.ts'
import { currentSessionIdOf, verifySessionDeleted } from '../core/sessions-compat.ts'
import { NS } from '../i18n/locales.ts'

/** The ui-workspace dictionary namespace the host session menu labels come from. */
const WORKSPACE_NS = 'workspace'

/** Marker on the injected menu item (idempotence across React re-renders). */
const DELETE_ITEM_MARKER = 'data-mobile-nav="session-delete"'

/** Danger accent read from the theme, with a fixed fallback. */
const DANGER_COLOR = 'var(--dsw-alias-state-error-primary, #b91c1c)'

/** 16px outline trash glyph (IconTrashOutline16 path), currentColor-filled. */
const TRASH_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">'
  + '<path d="M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 14.1367 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z" fill="currentColor" /></svg>'

/** One captured session-row menu anchor, bound to at most one menu node. */
interface MenuAnchor {
  /** The ⋯ button that opened the menu (used to close it). */
  button: HTMLButtonElement
  /** The row's displayed session title (display + blank check only). */
  title: string
  /** Session id read from host stable anchors (`data-row-key` / `data-dsha-session-select`). */
  sessionId: string | null
  /** The `[role="menu"]` instance this anchor was consumed by (prevents reuse). */
  boundMenu: HTMLElement | null
}

/** Optional host workspaces surface read via `ctx.get('workspaces')`. */
interface WorkspacesLike {
  list?: { getSnapshot?: () => { archivedSessionIds?: readonly string[] } | undefined }
}

/** Optional host remote-access surface read via `ctx.get('remoteAccess')`. */
interface RemoteAccessLike {
  source?: (kind: string, id: string, action: string) => { getSnapshot?: () => boolean } | undefined
}

/** Optional host contextMenus surface read via `ctx.get('contextMenus')`. */
interface ContextMenusLike {
  active?: { getSnapshot?: () => { kind?: string } | null | undefined }
}

/** Dedicated delete action checked against `remoteAccess` (never archive). */
const DELETE_PERMISSION_ACTION = 'session/delete'

/** Host delete-endpoint response shape. */
interface DeleteResponse {
  ok?: true
  deleted?: string
  error?: { code?: string; message?: string }
}

/** Escape text destined for innerHTML (session titles are user content). */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * Install the mobile session-delete menu machinery under TOUCH_QUERY
 * — `(pointer: coarse)` at every width.
 * @param ctx - client root context.
 */
export function installSessionMenuDelete(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: session-menu delete', () => {
    const navT = ctx.locale.bind(NS)
    const wsT = (key: string, params?: Record<string, unknown>): string =>
      ctx.locale.bind(WORKSPACE_NS)(key, params)

    let anchor: MenuAnchor | null = null
    let injectRaf = 0
    let dialogHost: { backdrop: HTMLElement; card: HTMLElement } | null = null
    let closeDialogOnKey: ((event: KeyboardEvent) => void) | null = null
    // Epoch per confirm click so stale in-flight responses cannot close a newer dialog.
    let deleteEpoch = 0

    /**
     * Resolve a row's session id from host-owned stable anchors:
     * 1. `data-row-key="session:<id>"`, 2. `data-dsha-session-select`.
     * Never walks React fiber or guesses by title.
     */
    const rowSessionId = (row: HTMLElement): string | null => {
      const rowKey = row.getAttribute('data-row-key') ?? ''
      if (rowKey.startsWith('session:')) {
        const id = rowKey.slice('session:'.length)
        if (id !== '') return id
      }
      const stamped = row.getAttribute('data-dsha-session-select')
      if (stamped !== null && stamped !== '') return stamped
      return null
    }

    /** Optional `ctx.get()` escape hatch (avoids adding optional services to `inject`). */
    const optionalService = <T>(name: string): T | undefined =>
      typeof ctx.get === 'function' ? (ctx.get(name as never) as T | undefined) : undefined

    const isArchivedSession = (sessionId: string): boolean => {
      const archived = optionalService<WorkspacesLike>('workspaces')?.list?.getSnapshot?.()?.archivedSessionIds
      return Array.isArray(archived) && archived.includes(sessionId)
    }

    const hasDeletePermission = (sessionId: string): boolean => {
      const remoteAccess = optionalService<RemoteAccessLike>('remoteAccess')
      if (remoteAccess === undefined || typeof remoteAccess.source !== 'function') return true
      return remoteAccess.source('session', sessionId, DELETE_PERMISSION_ACTION)?.getSnapshot?.() === true
    }

    const isBlankSession = (sessionId: string, title: string): boolean => {
      if (title === wsT('session.new')) return true
      const summary = ctx.sessions.list.getSnapshot()?.byId?.[sessionId] as { blank?: unknown } | undefined
      return summary?.blank === true
    }

    const canDeleteSession = (sessionId: string, title: string): boolean =>
      !isBlankSession(sessionId, title) && !isArchivedSession(sessionId) && hasDeletePermission(sessionId)

    /** Read one menu item's visible label from its `_itemLabel` span. */
    const itemLabel = (item: HTMLElement): string =>
      item.querySelector<HTMLElement>('[class*="_itemLabel"]')?.textContent?.trim() ?? ''

    /**
     * Containment check (`rename + fork + archiveSession`): 0.1.7 added pin,
     * fork label exists only in ui-workspace. Archived rows swap archive for
     * unarchive (delete via unarchive first), so they never match.
     */
    const isSessionMenu = (menu: HTMLElement): boolean => {
      const labels = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(itemLabel)
      const rename = wsT('rename')
      const fork = wsT('menu.fork')
      return labels.includes(rename) && labels.includes(fork) && labels.includes(wsT('menu.archiveSession'))
    }

    const closeDialog = (): void => {
      if (closeDialogOnKey !== null) {
        document.removeEventListener('keydown', closeDialogOnKey, true)
        closeDialogOnKey = null
      }
      if (dialogHost !== null) {
        dialogHost.backdrop.remove()
        dialogHost.card.remove()
        dialogHost = null
      }
    }

    /** Mount a body-level modal card outside the frame capture shim. */
    const mountDialog = (html: string): HTMLElement => {
      closeDialog()
      const backdrop = document.createElement('div')
      backdrop.dataset.mobileNav = 'delete-dialog-backdrop'
      const card = document.createElement('div')
      card.dataset.mobileNav = 'delete-dialog'
      card.setAttribute('role', 'dialog')
      card.setAttribute('aria-modal', 'true')
      card.innerHTML = html
      card.querySelector<HTMLButtonElement>('[data-mobile-nav="delete-confirm-no"]')?.addEventListener('click', closeDialog)
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) closeDialog()
      })
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') closeDialog()
      }
      document.addEventListener('keydown', onKey, true)
      closeDialogOnKey = onKey
      document.body.appendChild(backdrop)
      backdrop.appendChild(card)
      dialogHost = { backdrop, card }
      return card
    }

    const showDeleteDialog = (sessionId: string, title: string): void => {
      const card = mountDialog(`
        <div data-mobile-nav="delete-confirm-title">${escapeHtml(navT('deleteConfirmTitle'))}</div>
        <div data-mobile-nav="delete-confirm-desc">${escapeHtml(navT('deleteConfirmDesc', { title }))}</div>
        <div data-mobile-nav="delete-confirm-actions">
          <button type="button" data-mobile-nav="delete-confirm-no">${escapeHtml(navT('deleteConfirmNo'))}</button>
          <button type="button" data-mobile-nav="delete-confirm-yes">${escapeHtml(navT('deleteConfirmYes'))}</button>
        </div>
        <div data-mobile-nav="delete-error" role="alert" hidden></div>`)
      const noButton = card.querySelector<HTMLButtonElement>('[data-mobile-nav="delete-confirm-no"]')
      const yesButton = card.querySelector<HTMLButtonElement>('[data-mobile-nav="delete-confirm-yes"]')
      const errorLine = card.querySelector<HTMLElement>('[data-mobile-nav="delete-error"]')

      let pending = false
      const resetButtons = (): void => {
        pending = false
        if (yesButton !== null) {
          yesButton.disabled = false
          yesButton.textContent = navT('deleteConfirmYes')
        }
        if (noButton !== null) noButton.disabled = false
      }
      const fail = (message: string): void => {
        if (errorLine !== null) {
          errorLine.textContent = message
          errorLine.hidden = false
        }
        resetButtons()
      }
      const mapError = (payload: DeleteResponse | null, reason: unknown): string => {
        const code = payload?.error?.code
        if (code === 'session-not-found') return navT('deleteErrorNotFound')
        if (code === 'session-busy') return navT('deleteErrorBusy')
        const message = payload?.error?.message ?? (reason instanceof Error ? reason.message : String(reason))
        return navT('deleteErrorGeneric', { message })
      }
      yesButton?.addEventListener('click', async () => {
        if (pending || yesButton.disabled) return
        pending = true
        yesButton.disabled = true
        if (noButton !== null) noButton.disabled = true
        yesButton.textContent = navT('deletePending')
        if (errorLine !== null) errorLine.hidden = true
        const epoch = ++deleteEpoch
        try {
          const response = await fetch('/api/mobile-nav.session.delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          })
          const payload = await response.json().catch(() => null) as DeleteResponse | null
          if (!response.ok || payload === null || payload.ok !== true) {
            fail(mapError(payload, new Error(`HTTP ${response.status}`)))
            return
          }
        } catch (reason) {
          let landed = false
          try {
            landed = await verifySessionDeleted({
              listed: () => ctx.sessions.list.getSnapshot()?.byId?.[sessionId] !== undefined,
              refresh: async () => { await (ctx.sessions as { refresh?: () => Promise<void> }).refresh?.() },
              sleep: (ms) => new Promise<void>((resolve) => { window.setTimeout(() => { resolve() }, ms) }),
            })
          } catch { landed = false }
          if (!landed) { fail(mapError(null, reason)); return }
        }
        const wasCurrent = currentSessionIdOf(ctx.sessions.list.getSnapshot()) === sessionId
        if (epoch !== deleteEpoch) return
        closeDialog()
        const sessions = ctx.sessions as { refresh?: () => Promise<void> }
        try {
          await sessions.refresh?.()
        } catch (reason) {
          console.warn('[dsh-web-mobile] session list refresh after delete failed:', reason)
        }
        const frame = getFrame()
        if (frame === null || frame.hasAttribute('data-sidebar-collapsed')) return
        if (wasCurrent && window.matchMedia(MOBILE_QUERY).matches) toggleDrawer(ctx)
      })
    }

    /** Show a non-destructive error card (session could not be resolved). */
    const showError = (message: string): void => {
      mountDialog(`
        <div data-mobile-nav="delete-confirm-title">${escapeHtml(navT('deleteSession'))}</div>
        <div data-mobile-nav="delete-error" role="alert">${escapeHtml(message)}</div>
        <div data-mobile-nav="delete-confirm-actions">
          <button type="button" data-mobile-nav="delete-confirm-no">${escapeHtml(navT('deleteConfirmNo'))}</button>
        </div>`)
    }

    /**
     * The clones injected into host menus. They are plugin-owned nodes inside
     * React-owned lists, so disposal must remove them explicitly — the host
     * never unmounts them on our behalf, and the click listener rides the clone
     * (issue #86: the old disposer left the node and its listener behind, and a
     * later tap went through showError on a dead anchor).
     */
    const injected = new Set<HTMLElement>()

    /** Inject the delete item into one open session menu (idempotent). */
    const injectInto = (menu: HTMLElement): void => {
      if (menu.querySelector(`[${DELETE_ITEM_MARKER}]`) !== null) return
      const template = menu.querySelector<HTMLElement>('[role="menuitem"]')
      // `?? null` collapses the optional chain so the guard is exact: the old
      // `wrap === undefined` arm was unreachable once `template === null` had
      // returned (issue #86).
      const wrap = template?.parentElement ?? null
      const viewport = menu.querySelector<HTMLElement>('[class*="_viewport"]')
      if (template === null || wrap === null || viewport === null) return
      const clone = wrap.cloneNode(true) as HTMLElement
      const button = clone.querySelector<HTMLButtonElement>('[role="menuitem"]')
      if (button === null) return
      const icon = button.querySelector<HTMLElement>('[class*="_itemIcon"]')
      if (icon !== null) {
        icon.innerHTML = TRASH_SVG
        icon.style.color = DANGER_COLOR
      }
      // A template without a label span is an unknown shape: inject nothing
      // rather than ship a delete item that reads as the cloned host action.
      const label = button.querySelector<HTMLElement>('[class*="_itemLabel"]')
      if (label === null) return
      label.textContent = navT('deleteSession')
      label.style.color = DANGER_COLOR
      button.setAttribute('data-mobile-nav', 'session-delete')
      button.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        const captured = anchor
        anchor = null
        // Close the host menu by toggling its anchor (React-owned state).
        captured?.button.click()
        try {
          if (captured === null) {
            showError(navT('deleteErrorResolve'))
            return
          }
          // 用录制点击时从行上读到的会话 id（`data-row-key` → DSHA 戳）。
          // 读不到就报错，不再按标题/行序猜。
          const sessionId = captured.sessionId
          if (sessionId === null) {
            showError(navT('deleteErrorResolve'))
            return
          }
          if (!canDeleteSession(sessionId, captured.title)) return
          showDeleteDialog(sessionId, captured.title)
        } catch (reason) {
          // Never fail silently: surface internal resolution errors instead of
          // leaving the tap with no visible result.
          console.error('[dsh-web-mobile] session delete failed:', reason)
          showError(navT('deleteErrorGeneric', {
            message: reason instanceof Error ? reason.message : String(reason),
          }))
        }
      })
      viewport.appendChild(clone)
      injected.add(clone)
    }

    const menuClosed = (menu: HTMLElement): boolean =>
      !menu.isConnected || menu.getAttribute('role') !== 'menu' || menu.getAttribute('aria-hidden') === 'true'

    /** Clear the row anchor once its bound menu has closed or unmounted. */
    const pruneClosedAnchor = (): void => {
      if (anchor !== null && anchor.boundMenu !== null && menuClosed(anchor.boundMenu)) {
        anchor = null
      }
    }

    /**
     * Inject into open sidebar-row session menus only. Requires a live
     * sidebar-row `anchor` bound to at most one `[role="menu"]` node, and
     * excludes blank, archived, unpermitted, and non-row menus (breadcrumbs /
     * topbar `sessionHeader`).
     * Known ceiling: a normal session manually titled exactly the host's
     * "New session" label is treated as blank (accepted trade-off).
     */
    const injectAll = (): void => {
      for (const clone of injected) if (!clone.isConnected) injected.delete(clone)
      pruneClosedAnchor()
      const blankLabel = wsT('session.new')
      const activeKind = optionalService<ContextMenusLike>('contextMenus')?.active?.getSnapshot?.()?.kind
      for (const menu of document.querySelectorAll<HTMLElement>('[role="menu"]')) {
        if (!isSessionMenu(menu)) continue
        if (activeKind !== undefined && activeKind !== 'session') continue
        if (anchor === null) continue
        if (anchor.boundMenu !== null && anchor.boundMenu !== menu) continue
        if (anchor.title === blankLabel) continue
        if (anchor.sessionId !== null && !canDeleteSession(anchor.sessionId, anchor.title)) continue
        injectInto(menu)
        if (menu.querySelector(`[${DELETE_ITEM_MARKER}]`) !== null) anchor.boundMenu = menu
      }
    }
    const scheduleInject = (): void => {
      if (injectRaf !== 0) return
      injectRaf = requestAnimationFrame(() => {
        injectRaf = 0
        injectAll()
      })
    }

    /** Match the row's ⋯ button by aria-label, excluding Archive/Pin row actions. */
    const menuButtonOf = (row: HTMLElement): HTMLButtonElement | null => {
      const buttons = [...row.querySelectorAll<HTMLButtonElement>('button')]
      const labelled = buttons.find((candidate) => {
        const label = candidate.getAttribute('aria-label') ?? ''
        return /session actions/i.test(label)
      })
      if (labelled !== undefined) return labelled
      return buttons.find((candidate) => {
        const label = candidate.getAttribute('aria-label') ?? ''
        return !/archive session|pin session/i.test(label)
      }) ?? null
    }

    const armAnchorFromRow = (row: HTMLElement, button: HTMLButtonElement): void => {
      const title = row.querySelector<HTMLElement>('[class*="_title"]')?.textContent?.trim() ?? ''
      const sessionId = rowSessionId(row)
      if (sessionId !== null && !canDeleteSession(sessionId, title)) {
        anchor = null
        return
      }
      anchor = { button, title, sessionId, boundMenu: null }
      scheduleInject()
    }

    const clearOnForeignTrigger = (target: HTMLElement): void => {
      if (target.closest('[role="menu"]') !== null) return
      if (target.closest('[data-mobile-nav="delete-dialog-backdrop"]') !== null) return
      anchor = null
    }

    const triggerFromRow = (event: Event, requireMenuButtonClick: boolean): void => {
      const target = event.target as HTMLElement | null
      if (target === null || typeof target.closest !== 'function') return
      const row = target.closest<HTMLElement>('[class*="_sessionRow"]')
      if (row === null) { clearOnForeignTrigger(target); return }
      const button = menuButtonOf(row)
      if (button === null) { anchor = null; return }
      if (requireMenuButtonClick) {
        if (target.closest('button') !== button) { anchor = null; return }
        if (anchor !== null && anchor.button === button && anchor.boundMenu !== null && !menuClosed(anchor.boundMenu)) {
          anchor = null
          return
        }
      }
      armAnchorFromRow(row, button)
    }

    const onDocumentClick = (event: MouseEvent): void => { triggerFromRow(event, true) }
    const onDocumentContextMenu = (event: MouseEvent): void => { triggerFromRow(event, false) }
    const onDocumentKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
      triggerFromRow(event, false)
    }

    document.addEventListener('click', onDocumentClick, true)
    document.addEventListener('contextmenu', onDocumentContextMenu, true)
    document.addEventListener('keydown', onDocumentKeyDown, true)

    // Re-inject whenever a menu list mounts/updates. Keep observing body for
    // portaled menus, but only wake when addedNodes actually contains a menu
    // (or the mutation sits inside one); duck-typed for cross-realm/test stubs.
    const nodeHasMenu = (node: Node): boolean => {
      const el = node as Element
      if (typeof el.getAttribute === 'function' && el.getAttribute('role') === 'menu') return true
      return typeof el.querySelector === 'function' && el.querySelector('[role="menu"]') !== null
    }
    const observer = new MutationObserver((records) => {
      pruneClosedAnchor()
      const probed = new WeakSet<Element>()
      for (const record of records) {
        const target = record.target as Element
        if (target === document.body || target.parentElement === document.body) {
          for (const added of record.addedNodes ?? []) {
            if (nodeHasMenu(added)) { scheduleInject(); return }
          }
          if (target === document.body) continue
        }
        if (typeof target.closest !== 'function' || probed.has(target)) continue
        probed.add(target)
        if (target.closest('[role="menu"]') !== null) { scheduleInject(); break }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })

    injectAll()
    return () => {
      document.removeEventListener('click', onDocumentClick, true)
      document.removeEventListener('contextmenu', onDocumentContextMenu, true)
      document.removeEventListener('keydown', onDocumentKeyDown, true)
      observer.disconnect()
      if (injectRaf !== 0) cancelAnimationFrame(injectRaf)
      closeDialog()
      // Remove the injected items (and with them their click listeners).
      for (const clone of injected) clone.remove()
      injected.clear()
      anchor = null
    }
  }, TOUCH_QUERY)
}
