// Drawer brand-row download menu (issue #225, 2026-10-18; merged menu 2026-10-25).
//
// The mobile drawer used to carry the session-log download as a full-width
// pill in the host's `sidebar.footer.action` slot. On a 390x844 phone that
// row cost 40px of the session list (measured: list viewport 450px, pill
// 34px + 6px gap) for an action that is low-frequency on touch devices, so
// the owner's call was to keep the entry but move it into the drawer's brand
// row as a single icon: zero vertical cost, still one tap for the current
// session.
//
// 2026-10-25: the DSHA host exposes a Downloads panel of its own, and the
// owner wanted the two download-ish entries merged instead of carrying a
// second header button: the brand-row icon now opens a small menu with
// 「导出会话日志」 and 「下载记录」 (the latter only when the DSHA bridge is
// present).
//
// The host has no top-area action slot: `sidebar.brand.mark` /
// `sidebar.brand.name` / `sidebar.toggle.badge` are single-owner slots already
// used by the brand, and `sidebar.footer.action` is the only list slot (where
// the pill lived). So the icon is a plugin-owned node injected into the host's
// logo row (`[class*="logoRow"]`): that row is a flex row whose brand button is
// `flex: 1`, so the icon takes the right end and the brand gives up exactly the
// icon's width instead of being overlapped. It is wrapped in a `<span>` because
// the third-party `@linxin666/dsh-web-all` responsive layer treats the LAST
// direct `<button>` of that row as the sidebar toggle and clicks it to close the
// drawer; a nested button is invisible to that heuristic (see `mount()`). The
// reconciler task re-appends the wrapper whenever React rebuilds the row, and
// one `ctx.sessions.list` subscription keeps the menu's export row in step with
// the current session.
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReconcilerTask } from '../core/reconciler-core.ts'
import { currentSessionIdOf } from '../core/sessions-compat.ts'
import { NS } from '../i18n/locales.ts'
import { getFrame } from '../platform/frame.ts'
// Type-only augmentation: brings the host's `sessionLogDownload` service into
// the ClientContext type used below (no runtime import).
import type {} from '@deepseek-ai/dsh-session-log-export/client'

/** The DSHA Android bridge surface this effect uses (absent on desktop Web). */
type DshaBridge = { openDownloads?: () => Promise<unknown> }
type DshaWindow = Window & { DSHA?: DshaBridge }

/**
 * Session-id shape the host's `sessionLogDownload.download` expects. Derived,
 * never imported, so one program type-checks against every host generation
 * (0.1.x types the parameter as plain string, 0.1.2-alpha.1 brands the id).
 */
type DownloadSessionId = Parameters<ClientContext['sessionLogDownload']['download']>[0]

/**
 * 16px download outline glyph: the host's own `IconDownloadOutlineRegular`
 * artwork (three stroked paths), inlined because this node is built without
 * React (the host icon components are React-only).
 */
const DOWNLOAD_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">'
  + '<path d="M8 1.95317V10.0469" stroke="currentColor" stroke-width="1"/>'
  + '<path d="M4.25 6.29688L8 10.0469L11.75 6.29688" stroke="currentColor" stroke-width="1"/>'
  + '<path d="M1.5 10.0469V13.158C1.5 13.3937 1.60536 13.6198 1.79289 13.7865C1.98043 13.9532 2.23478 14.0469 2.5 14.0469H13.5C13.7652 14.0469 14.0196 13.9532 14.2071 13.7865C14.3946 13.6198 14.5 13.3937 14.5 13.158V10.0469" stroke="currentColor" stroke-width="1"/>'
  + '</svg>'

/** 16px clock glyph for the Downloads row (recent-history semantics). */
const DOWNLOADS_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">'
  + '<circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1"/>'
  + '<path d="M8 4.6V8l2.2 1.6" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>'
  + '</svg>'

function asElement(value: unknown): Element | null {
  if (value === null || typeof value !== 'object') return null
  if (typeof Element !== 'undefined') return value instanceof Element ? value : null
  return typeof (value as { closest?: unknown }).closest === 'function' ? (value as Element) : null
}

function isNodeLike(value: unknown): value is Node {
  if (value === null || typeof value !== 'object') return false
  return typeof Node === 'undefined' || value instanceof Node
}

function containsTarget(container: Element | null, target: unknown): boolean {
  if (container === null || target === null || target === undefined) return false
  return container === target || (typeof container.contains === 'function' && container.contains(target as Node))
}

function focusEl(target: unknown): void {
  if (target === null || target === undefined || typeof target !== 'object') return
  const el = target as { disabled?: boolean; focus?: (opts?: FocusOptions) => void }
  if (el.disabled === true) return
  if (typeof document.contains === 'function' && !document.contains(target as Node)) return
  el.focus?.({ preventScroll: true })
}

/**
 * The drawer's brand-row download menu (replaces the footer pill; issue #225).
 *
 * The task is scoped to tree changes (`*`) because React may recreate the
 * host's logo row on any sidebar re-render; `ensure()` re-mounts the wrapper
 * idempotently. The button never sits directly in the row (see `mount()`).
 * `dispose()` (mobile breakpoint teardown or task removal) unsubscribes,
 * closes the menu and removes the node.
 *
 * @param ctx - client root context: locale, sessions list and the host's
 *   session-log download service.
 * @returns the reconciler task.
 */
export function createDrawerSessionLogTask(ctx: ClientContext): ReconcilerTask {
  const t = ctx.locale.bind(NS)
  const sessionId = (): string | undefined => currentSessionIdOf(ctx.sessions.list.getSnapshot())
  let wrapper: HTMLSpanElement | null = null
  let button: HTMLButtonElement | null = null
  let unsubscribe: (() => void) | null = null
  let menu: HTMLDivElement | null = null
  let exportItem: HTMLButtonElement | null = null
  const menuTeardown: Array<() => void> = []

  /** Close the menu and drop every listener it installed. Safe to call twice. */
  const closeMenu = (): void => {
    for (const off of menuTeardown.splice(0)) off()
    menu?.remove()
    menu = null
    exportItem = null
    button?.setAttribute('aria-expanded', 'false')
  }

  /** Right-align the menu under the icon; re-run on viewport changes. */
  const placeMenu = (): void => {
    if (menu === null || button === null) return
    const rect = button.getBoundingClientRect()
    menu.style.top = `${Math.round(rect.bottom + 4)}px`
    menu.style.right = `${Math.round(window.innerWidth - rect.right)}px`
  }

  /** One 44px menu row. */
  const makeItem = (label: string, marker: string, icon: string): HTMLButtonElement => {
    const item = document.createElement('button')
    item.type = 'button'
    item.setAttribute('role', 'menuitem')
    item.dataset.mobileNav = marker
    item.innerHTML = icon
    const text = document.createElement('span')
    text.textContent = label
    item.appendChild(text)
    return item
  }

  const openMenu = (): void => {
    if (button === null) return
    if (menu !== null) {
      closeMenu()
      return
    }
    const trigger = button
    const panel = document.createElement('div')
    panel.dataset.mobileNav = 'session-log-menu'
    panel.setAttribute('role', 'menu')
    panel.setAttribute('aria-label', t('downloadMenu'))

    const items: HTMLButtonElement[] = []
    let walkIndex: number | null = null
    const enabledItems = (): HTMLButtonElement[] =>
      items.filter((item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true')
    const refocusAfterSelection = (): void => {
      queueMicrotask(() => {
        if (typeof document === 'undefined') return
        const active = document.activeElement ?? null
        if (active === null || active === document.body || containsTarget(panel, active)) focusEl(trigger)
      })
    }

    const exportButton = makeItem(t('sessionLog'), 'session-log-export', DOWNLOAD_SVG)
    exportButton.disabled = sessionId() === undefined
    exportButton.addEventListener('click', () => {
      const id = sessionId()
      closeMenu()
      refocusAfterSelection()
      if (id === undefined) return
      ctx.sessionLogDownload.download(id as unknown as DownloadSessionId)
    })
    panel.appendChild(exportButton)
    items.push(exportButton)
    exportItem = exportButton

    const bridge = (window as DshaWindow).DSHA
    if (typeof bridge?.openDownloads === 'function') {
      const downloadsButton = makeItem(t('downloads'), 'session-log-downloads', DOWNLOADS_SVG)
      downloadsButton.addEventListener('click', () => {
        const pending = bridge?.openDownloads?.()
        closeMenu()
        refocusAfterSelection()
        if (pending !== undefined) void pending.catch(() => {})
      })
      panel.appendChild(downloadsButton)
      items.push(downloadsButton)
    }

    document.body.appendChild(panel)
    menu = panel
    placeMenu()
    trigger.setAttribute('aria-expanded', 'true')

    const onDocPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!isNodeLike(target) || containsTarget(panel, target) || containsTarget(trigger, target)) return
      closeMenu()
    }
    const onOtherTrigger = (event: MouseEvent): void => {
      const other = asElement(event.target)?.closest('[aria-haspopup]') ?? null
      if (other === null || containsTarget(panel, other) || containsTarget(trigger, other)) return
      closeMenu()
    }
    const onWindowBlur = (): void => {
      if (typeof HTMLIFrameElement !== 'undefined' && document.activeElement instanceof HTMLIFrameElement) closeMenu()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key === 'Escape' && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat) return
        closeMenu()
        focusEl(trigger)
        return
      }
      const focused = document.activeElement ?? null
      const insideMenu = focused !== null && containsTarget(panel, focused)
      const anchored = insideMenu || (focused !== null && containsTarget(trigger, focused)) || focused === null || focused === document.body
      if (!anchored) return
      const enabled = enabledItems()
      if (event.key === 'Tab') {
        if (event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          closeMenu()
          focusEl(trigger)
          return
        }
        const focusedItem = items.find((item) => item === focused)
        if (focusedItem !== undefined) {
          event.preventDefault()
          event.stopPropagation()
          if (focusedItem.disabled || focusedItem.getAttribute('aria-disabled') === 'true') {
            closeMenu()
            focusEl(trigger)
          } else focusedItem.click()
          return
        }
        if (enabled.length > 0) {
          event.preventDefault()
          event.stopPropagation()
          walkIndex = 0
          focusEl(enabled[0])
        }
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || enabled.length === 0) return
      const index = focused !== null ? enabled.indexOf(focused as HTMLButtonElement) : -1
      const from = index >= 0 ? index : walkIndex
      const next = event.key === 'Home' ? 0
        : event.key === 'End' ? enabled.length - 1
          : from === null
            ? (event.key === 'ArrowDown' ? 0 : enabled.length - 1)
            : (from + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length
      event.preventDefault()
      event.stopPropagation()
      walkIndex = next
      focusEl(enabled[next])
    }

    document.addEventListener('pointerdown', onDocPointerDown, true)
    document.addEventListener('click', onOtherTrigger, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onWindowBlur)
    menuTeardown.push(
      () => document.removeEventListener('pointerdown', onDocPointerDown, true),
      () => document.removeEventListener('click', onOtherTrigger, true),
      () => document.removeEventListener('keydown', onKeyDown, true),
      () => window.removeEventListener('blur', onWindowBlur),
    )

    // A drawer close must take the menu with it (it is a body portal and
    // would otherwise be left floating over the conversation).
    const frame = getFrame()
    if (frame !== null) {
      const frameObserver = new MutationObserver((): void => {
        if (frame.hasAttribute('data-sidebar-collapsed')) closeMenu()
      })
      frameObserver.observe(frame, { attributes: true, attributeFilter: ['data-sidebar-collapsed'] })
      menuTeardown.push(() => frameObserver.disconnect())
    }

    const onViewportChange = (): void => { placeMenu() }
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('orientationchange', onViewportChange)
    menuTeardown.push(() => {
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('orientationchange', onViewportChange)
    })

    let focusDone = false
    const focusTimer = window.setTimeout(() => {
      focusDone = true
      const first = enabledItems()[0]
      if (first !== undefined && !containsTarget(panel, document.activeElement ?? null)) {
        walkIndex = 0
        focusEl(first)
      }
    }, 0)
    menuTeardown.push(() => {
      if (!focusDone) (window.clearTimeout ?? clearTimeout)(focusTimer)
    })
  }

  /** Keep the export row's disabled state in step with the current session. */
  const syncDisabled = (): void => {
    if (exportItem === null) return
    exportItem.disabled = sessionId() === undefined
  }

  /** The drawer's brand row. Scoped to the sidebar column first: the shell
   *  frame is the mobile branch only, but the column keeps the lookup off any
   *  future logo row outside the drawer. */
  const logoRow = (): HTMLElement | null => {
    const frame = getFrame()
    if (frame === null) return null
    return frame.querySelector<HTMLElement>('[class*="sidebarCol"] [class*="logoRow"]')
      ?? frame.querySelector<HTMLElement>('[class*="logoRow"]')
  }

  /**
   * Mount the wrapper as a direct (non-button) child of the logo row.
   *
   * The third-party `@linxin666/dsh-web-all` responsive layer stamps the LAST
   * direct `<button>` of the logo row as `data-dsh-responsive-part="sidebar-toggle"`
   * (its own source: `querySelectorAll(':scope > button, :scope > [role="button"]')`
   * then `.item(length - 1)`) and its dismiss shim clicks that node to close the
   * drawer. A button appended directly to the row is adopted instead: measured
   * 2026-10-18, the icon computed `display:none` and an outside tap would fire
   * the export. Keeping the button nested one level down in a `<span>` hides it
   * from the `:scope > button` selector without depending on the host toggle's
   * class (which may change per host generation).
   */
  const mount = (row: HTMLElement, target: HTMLElement): void => {
    if (target.parentElement !== row) row.appendChild(target)
  }

  return {
    name: 'drawer-session-log',
    scopes: ['*'],
    ensure: () => {
      const row = logoRow()
      if (row === null) return
      if (button === null) {
        wrapper = document.createElement('span')
        wrapper.dataset.mobileNav = 'session-log-wrap'
        button = document.createElement('button')
        button.type = 'button'
        button.dataset.mobileNav = 'session-log'
        button.setAttribute('aria-haspopup', 'menu')
        button.setAttribute('aria-expanded', 'false')
        button.setAttribute('aria-label', t('downloadMenu'))
        button.title = t('downloadMenu')
        button.innerHTML = DOWNLOAD_SVG
        button.addEventListener('click', openMenu)
        wrapper.appendChild(button)
        unsubscribe = ctx.sessions.list.subscribe(() => { syncDisabled() })
      }
      if (wrapper !== null) mount(row, wrapper)
      syncDisabled()
    },
    dispose: () => {
      closeMenu()
      unsubscribe?.()
      unsubscribe = null
      wrapper?.remove()
      wrapper = null
      button = null
    },
  }
}
