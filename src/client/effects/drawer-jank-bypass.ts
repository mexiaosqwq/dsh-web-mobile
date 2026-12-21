import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { markDrawerTransition } from '../platform/drawer-open.ts'
import { findFrame } from '../platform/frame.ts'

/**
 * Mobile drawer jank bypass (user-approved runtime mitigation for DSH 0.3.0rc4).
 *
 * Measured on a 6,435-node session (headless Chromium 390x844):
 *   1. Host SidebarRoot.module.css:90-92 ships an unmatched Windows :has rule
 *      (`html[data-windows-titlebar]:has([data-sidebar-collapsed='true'])`)
 *      that still triggers full-page Blink :has invalidation (134.6ms -> 0.5ms).
 *   2. Host AppFrame.tsx flips `inert` on 5 direct shell columns on every
 *      toggle; once rule #1 is gone, those `inert` flips dominate style recalc
 *      (leftClose 1,447 -> 70 nodes, 150.9ms -> 11.8ms).
 *   3. Clicking the host sidebar toggle did not arm `markDrawerTransition()`,
 *      so focus-gesture-guard let useModalLayer's synchronous `focus()` flush
 *      the frame (111.6ms).
 *
 * Trade-off: while armed on MOBILE_QUERY (<1024px & pointer: coarse), the 5
 * shell columns stay non-inert (touch is still blocked by [data-mobile-nav="hit"],
 * external keyboard Tab / screen reader focus isolation is relaxed).
 * Every mutation and descriptor is restored cleanly on dispose / breakpoint exit.
 */

const WINDOWS_HAS_RE = /html\[data-windows-titlebar\]:has\(\[data-sidebar-collapsed[^\]]*\]\)\{[^}]*\}/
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
  const btn = target.closest('button[aria-label]')
  if (btn === null) return false
  const label = btn.getAttribute('aria-label') ?? ''
  return /^(?:Open|Close|Collapse)\s+sidebar$/i.test(label) || /(?:打开|关闭|收起|展开)侧边栏/.test(label)
}

export function stripWindowsCollapsedHas(css: string): { css: string; removed: boolean } {
  if (!WINDOWS_HAS_RE.test(css)) return { css, removed: false }
  return { css: css.replace(WINDOWS_HAS_RE, ''), removed: true }
}

export function installDrawerJankBypass(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: drawer jank bypass', () => {
    const cleanups: Array<() => void> = []

    // 1. Drop the unmatched Windows-only :has([data-sidebar-collapsed]) rule.
    if (!document.documentElement.hasAttribute('data-windows-titlebar')) {
      const patched = new Map<HTMLStyleElement, HTMLStyleElement>()
      const patchStyle = (node: Node): boolean => {
        if (!(node instanceof HTMLStyleElement) || node.hasAttribute('data-dsh-mobile-clean')) return false
        const text = node.textContent ?? ''
        const res = stripWindowsCollapsedHas(text)
        if (!res.removed) return false
        const clean = document.createElement('style')
        clean.setAttribute('data-dsh-mobile-clean', 'windows-collapsed-has')
        clean.textContent = res.css
        node.replaceWith(clean)
        patched.set(clean, node)
        return true
      }
      let done = false
      for (const el of document.head.querySelectorAll('style')) {
        if (patchStyle(el)) done = true
      }
      if (!done) {
        const obs = new MutationObserver((recs) => {
          for (const r of recs) {
            for (const n of r.addedNodes) {
              if (patchStyle(n)) {
                obs.disconnect()
                return
              }
            }
          }
        })
        obs.observe(document.head, { childList: true })
        cleanups.push(() => obs.disconnect())
      }
      cleanups.push(() => {
        for (const [clean, orig] of patched) {
          if (clean.isConnected) clean.replaceWith(orig)
        }
        patched.clear()
      })
    }

    // 2. Keep direct frame shell columns uniformly non-inert (zero flips).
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
