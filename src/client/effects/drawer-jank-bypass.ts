import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { markDrawerTransition } from '../platform/drawer-open.ts'
import { findFrame } from '../platform/frame.ts'

/**
 * Mobile drawer jank bypass (DSH 0.3.0-rc.4).
 *
 * Measured on a 6,435-node session (headless Chromium 390x844):
 *   1. Host SidebarRoot.module.css:90-92 ships an unmatched Windows :has rule
 *      (`html[data-windows-titlebar]:has([data-sidebar-collapsed='true'])`)
 *      that still triggers full-page Blink :has invalidation (134.6ms -> 0.5ms).
 *      1b gates the host `settings.general.group` non-subject :has divider rule
 *      while Settings is closed (2,827-node universal recalc -> 0).
 *   2. (Opt-in A/B switch only, default OFF = 3A) Native host `inert` on the 5
 *      shell columns is restored by default (`shouldBypassInert(options) === false`)
 *      so collapsed sidebars and background columns stay unfocusable/unclickable.
 *      Pass `{ bypassInert: true }` or set `dsh-web-mobile:bypass-inert=1` /
 *      `?mobile-nav-bypass-inert=1` for W4 real-device A/B comparison.
 *   3. Clicking the host sidebar toggle (including `[data-sidebar-opener]`) arms
 *      `markDrawerTransition()`, so focus-gesture-guard defers useModalLayer's
 *      synchronous `focus()` until the slide completes.
 *
 * Every mutation and (when opted in) descriptor is restored cleanly on dispose /
 * breakpoint exit.
 */

export interface DrawerJankBypassOptions {
  bypassInert?: boolean
}

export function shouldBypassInert(options?: DrawerJankBypassOptions): boolean {
  if (typeof options?.bypassInert === 'boolean') return options.bypassInert
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('dsh-web-mobile:bypass-inert') === '1') {
      return true
    }
    if (typeof location !== 'undefined') {
      if (new URLSearchParams(location.search ?? '').get('mobile-nav-bypass-inert') === '1') return true
      if (typeof location.hash === 'string' && location.hash.includes('mobile-nav-bypass-inert=1')) return true
    }
  } catch {
    // Ignore storage/location access errors in restricted runtimes.
  }
  return false
}

const WINDOWS_HAS_RE = /html\[data-windows-titlebar\]:has\(\[data-sidebar-collapsed[^\]]*\]\)\{[^}]*\}/
const SETTINGS_GENERAL_MARKER = 'settings.general.group'
const SETTINGS_GENERAL_HAS_RE = /:where\(:not\(:has\(~\s*\[data-slot-error\],\s*~\s*\[data-slot-item\]\s*>\s*\*\)\)\)/
const SETTINGS_MODAL_SELECTOR = '[data-shortcut-modal="settings"]'
const SHELL_COLUMN_MATCH =
  '[data-mobile-nav="sidebar"], [data-mobile-nav="center"], [class*="_sidebarCol"], [class*="_centerCol"], ' +
  '[data-rightbar-col], [data-shell-bottom], [data-shell-leading]'
const SHELL_CHILD_SELECTOR =
  ':scope > [data-mobile-nav="sidebar"], :scope > [data-mobile-nav="center"], ' +
  ':scope > [class*="_sidebarCol"], :scope > [class*="_centerCol"], ' +
  ':scope > [data-rightbar-col], :scope > [data-shell-bottom], :scope > [data-shell-leading]'

function isShellColumn(el: Element): boolean {
  const parent = el.parentElement
  if (parent === null) return false
  if (!parent.matches('[data-mobile-nav="frame"]') && parent.querySelector(':scope > [data-shell-overlay]') === null) {
    return false
  }
  return el.matches(SHELL_COLUMN_MATCH)
}

function getShellFrame(): Element | null {
  return document.querySelector('[data-mobile-nav="frame"]') ?? findFrame()
}

function isHostSidebarToggle(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest('[data-sidebar-opener]') !== null) return true
  const btn = target.closest('button[aria-label]')
  if (btn === null) return false
  const label = btn.getAttribute('aria-label') ?? ''
  return /^(?:Open|Close|Collapse)\s+sidebar$/i.test(label) || /(?:打开|关闭|收起|展开)侧边栏/.test(label)
}

export function stripWindowsCollapsedHas(css: string): { css: string; removed: boolean } {
  if (!css.includes('data-windows-titlebar') || !WINDOWS_HAS_RE.test(css)) return { css, removed: false }
  return { css: css.replace(WINDOWS_HAS_RE, ''), removed: true }
}

/**
 * Strip the host `dsh-client-ui-settings-general` last-item divider rule
 * (`:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *)))`).
 * Measured on a 4,905-node session (Chromium 149): this single rule triggers
 * Blink universal invalidation (2,827–2,828 elements / 72–129ms) on ANY DOM
 * insertion anywhere in the page, even while Settings is closed.
 *
 * Scans CSS blocks linearly (no backtracking regex): an earlier `[^{}]*...`
 * pattern caused O(N^2) ReDoS on large brace-free chunks in `<style>` tags.
 */
export function stripSettingsGeneralLastItemHas(css: string): { css: string; removed: boolean } {
  if (!css.includes(SETTINGS_GENERAL_MARKER) || !css.includes(':where(:not(:has(')) {
    return { css, removed: false }
  }
  let out = ''
  let cursor = 0
  let removed = false
  while (cursor < css.length) {
    const open = css.indexOf('{', cursor)
    if (open === -1) break
    const close = css.indexOf('}', open + 1)
    if (close === -1) break
    const nextOpen = css.indexOf('{', open + 1)
    if (nextOpen !== -1 && nextOpen < close) {
      out += css.slice(cursor, open + 1)
      cursor = open + 1
      continue
    }
    const selector = css.slice(cursor, open)
    if (selector.includes(SETTINGS_GENERAL_MARKER) && SETTINGS_GENERAL_HAS_RE.test(selector)) {
      removed = true
    } else {
      out += css.slice(cursor, close + 1)
    }
    cursor = close + 1
  }
  if (!removed) return { css, removed: false }
  out += css.slice(cursor)
  return { css: out, removed: true }
}

export function installDrawerJankBypass(ctx: ClientContext, options?: DrawerJankBypassOptions): void {
  installMobileEffect(ctx, 'dsh-web-mobile: drawer jank bypass', () => {
    const cleanups: Array<() => void> = []

    const watchHeadStyle = (
      tag: string,
      strip: (css: string) => { css: string; removed: boolean },
      onPrepare: (clean: HTMLStyleElement, orig: HTMLStyleElement) => void,
    ): void => {
      const prepare = (node: Node): boolean => {
        if (!(node instanceof HTMLStyleElement) || node.hasAttribute('data-dsh-mobile-clean')) return false
        const res = strip(node.textContent ?? '')
        if (!res.removed) return false
        const clean = document.createElement('style')
        clean.setAttribute('data-dsh-mobile-clean', tag)
        clean.textContent = res.css
        onPrepare(clean, node)
        return true
      }
      let found = false
      for (const el of document.head.querySelectorAll('style')) {
        if (prepare(el)) found = true
      }
      if (!found && typeof MutationObserver === 'function') {
        const obs = new MutationObserver((recs) => {
          for (const r of recs) {
            for (const n of r.addedNodes) {
              if (prepare(n)) {
                obs.disconnect()
                return
              }
            }
          }
        })
        obs.observe(document.head, { childList: true })
        cleanups.push(() => obs.disconnect())
      }
    }

    // 1. Drop the unmatched Windows-only :has([data-sidebar-collapsed]) rule.
    if (!document.documentElement.hasAttribute('data-windows-titlebar')) {
      const patched = new Map<HTMLStyleElement, HTMLStyleElement>()
      watchHeadStyle('windows-collapsed-has', stripWindowsCollapsedHas, (clean, orig) => {
        orig.replaceWith(clean)
        patched.set(clean, orig)
      })
      cleanups.push(() => {
        for (const [clean, orig] of patched) {
          if (clean.isConnected) clean.replaceWith(orig)
        }
        patched.clear()
      })
    }

    // 1b. Gate the host settings-general non-subject :has() divider rule:
    //     stripped while Settings is closed (stops 2,827-node universal recalc
    //     on every DOM mutation), restored live whenever Settings opens so its
    //     card dividers match upstream pixel-for-pixel.
    {
      const sgPairs = new Map<HTMLStyleElement, HTMLStyleElement>()
      let sgStripped = false
      const applySgMode = (settingsOpen: boolean): void => {
        const wantStripped = !settingsOpen
        if (wantStripped === sgStripped) return
        sgStripped = wantStripped
        for (const [clean, orig] of sgPairs) {
          if (wantStripped && orig.isConnected) orig.replaceWith(clean)
          else if (!wantStripped && clean.isConnected) clean.replaceWith(orig)
        }
      }
      const syncSg = (): void => {
        if (sgPairs.size > 0) applySgMode(document.querySelector(SETTINGS_MODAL_SELECTOR) !== null)
      }
      watchHeadStyle('settings-general-last-item-has', stripSettingsGeneralLastItemHas, (clean, orig) => {
        sgPairs.set(clean, orig)
        syncSg()
      })
      if (typeof MutationObserver === 'function' && document.body != null) {
        const sgBodyObs = new MutationObserver(syncSg)
        sgBodyObs.observe(document.body, { childList: true })
        cleanups.push(() => sgBodyObs.disconnect())
      }
      cleanups.push(() => {
        applySgMode(true)
        sgPairs.clear()
      })
    }

    // 2. Opt-in A/B bypass only: keep direct frame shell columns non-inert.
    //    Default (3A) leaves native host `inert` untouched.
    if (shouldBypassInert(options)) {
      const proto = Element.prototype
      const setDesc = Object.getOwnPropertyDescriptor(proto, 'setAttribute')
      const remDesc = Object.getOwnPropertyDescriptor(proto, 'removeAttribute')
      const origSet = proto.setAttribute
      const origRem = proto.removeAttribute
      if (
        typeof origSet === 'function' && typeof origRem === 'function' &&
        setDesc?.configurable !== false && remDesc?.configurable !== false
      ) {
        const savedInert = new Map<Element, string>()
        const stripShellInert = (): boolean => {
          const frame = getShellFrame()
          if (frame === null) return false
          const cols = frame.querySelectorAll(SHELL_CHILD_SELECTOR)
          if (cols.length === 0) return false
          for (const col of cols) {
            const val = col.getAttribute('inert')
            if (val !== null) {
              if (!savedInert.has(col)) savedInert.set(col, val)
              origRem.call(col, 'inert')
            }
          }
          return true
        }
        if (!stripShellInert() && typeof MutationObserver === 'function') {
          // React can mount AppFrame (with collapsed sidebarCol inert="") after
          // apply(ctx) runs and before frame-marker stamps data-mobile-nav="frame".
          const inertObs = new MutationObserver(() => {
            if (stripShellInert()) inertObs.disconnect()
          })
          inertObs.observe(document.documentElement, { childList: true, subtree: true })
          cleanups.push(() => inertObs.disconnect())
        }
        const wrappedSet = function setAttribute(this: Element, name: string, value: string): void {
          if (name === 'inert' && isShellColumn(this)) return
          origSet.call(this, name, value)
        }
        const wrappedRem = function removeAttribute(this: Element, name: string): void {
          // Never swallow removeAttribute('inert') while the element actually carries
          // `inert`: React can set `inert` before appending a newly mounted shell
          // column to `frame`, and blocking removal traps the open sidebar inert.
          if (name === 'inert' && isShellColumn(this) && !this.hasAttribute('inert')) return
          origRem.call(this, name)
        }
        try {
          Object.defineProperty(proto, 'setAttribute', {
            configurable: true, writable: true,
            enumerable: setDesc?.enumerable ?? false, value: wrappedSet,
          })
          Object.defineProperty(proto, 'removeAttribute', {
            configurable: true, writable: true,
            enumerable: remDesc?.enumerable ?? false, value: wrappedRem,
          })
          cleanups.push(() => {
            if (Object.getOwnPropertyDescriptor(proto, 'setAttribute')?.value === wrappedSet) {
              if (setDesc) Object.defineProperty(proto, 'setAttribute', setDesc)
            }
            if (Object.getOwnPropertyDescriptor(proto, 'removeAttribute')?.value === wrappedRem) {
              if (remDesc) Object.defineProperty(proto, 'removeAttribute', remDesc)
            }
            const currentFrame = getShellFrame()
            const isCollapsed = currentFrame?.hasAttribute('data-sidebar-collapsed') ?? false
            for (const [col, val] of savedInert) {
              if (!col.isConnected) continue
              const isSidebarCol = col.matches('[data-mobile-nav="sidebar"], [class*="_sidebarCol"]')
              if (isSidebarCol ? isCollapsed : !isCollapsed) origSet.call(col, 'inert', val)
            }
            savedInert.clear()
          })
        } catch {
          // Leave native descriptors untouched if the runtime forbids redefining.
        }
      }
    }

    // 3. Arm the existing drawer transition window on host sidebar toggle clicks
    //    so focus-gesture-guard defers useModalLayer's synchronous focus().
    const onToggleClick = (event: Event): void => {
      if (isHostSidebarToggle(event.target)) markDrawerTransition()
    }
    document.addEventListener('click', onToggleClick, true)
    cleanups.push(() => document.removeEventListener('click', onToggleClick, true))

    return () => {
      for (const fn of cleanups) fn()
    }
  })
}
