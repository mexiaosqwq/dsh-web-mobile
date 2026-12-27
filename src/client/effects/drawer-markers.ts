import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { markDrawerTransition } from '../platform/drawer-open.ts'
import { getFrame } from '../platform/frame.ts'

// Drawer markers: microtask MutationObservers mirroring left/right drawer
// visibility onto constant-time local attributes instead of whole-tree `:has`
// walks (~11.8k nodes).
//
// Why two independent MutationObservers:
// - Left (`installDrawerOpenMarker`, `data-mobile-nav-drawer-open` on `body`):
//   strictly `attributes` on `data-sidebar-collapsed` (NO `childList: true` so
//   streaming tokens in the conversation never wake it).
// - Right (`installRightDrawerMarker`, `data-mobile-nav-right-open` on frame):
//   needs `childList: true` in addition to `attributes` because React sets a new
//   panel's attributes BEFORE inserting it, filtered to `[data-sidebar-right-panel]`
//   subtrees so live conversation text does not wake it either.

const LEFT_MARKER = 'data-mobile-nav-drawer-open'
const COLLAPSED = 'data-sidebar-collapsed'

export function installDrawerOpenMarker(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: drawer open marker', () => {
    const sync = (): void => {
      const frame = getFrame()
      if (frame === null) return
      const body = document.body
      if (body === undefined || body === null) return
      const open = !frame.hasAttribute(COLLAPSED)
      // Conditional writes: a same-value setAttribute still queues an attribute
      // record, which would re-enter this observer on every unrelated flip.
      if (open) {
        if (!body.hasAttribute(LEFT_MARKER)) body.setAttribute(LEFT_MARKER, '')
      } else if (body.hasAttribute(LEFT_MARKER)) body.removeAttribute(LEFT_MARKER)
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        // Only the current frame's collapsed flip matters. This also handles a
        // host frame replacement: stale records target the old node, and a
        // flip on the new node is a record against the re-resolved getFrame().
        if (record.target === getFrame()) {
          sync()
          return
        }
      }
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [COLLAPSED],
      subtree: true,
    })
    // Re-arm with an already-open drawer must not wait for the next flip.
    sync()
    return () => {
      observer.disconnect()
      document.body?.removeAttribute(LEFT_MARKER)
    }
  })
}

/** The exact predicate the frame-level pose rules used before the marker
 *  existed. `[hidden] *` covers an ancestor-hidden panel too, so the marker
 *  means "a fullscreen right panel is really on screen" — not merely "some
 *  session still carries the open attribute". */
const VISIBLE_PANEL = '[data-sidebar-right-panel="fullscreen"][data-sidebar-right-open]:not([hidden], [hidden] *)'
/** Cheaper pre-filter for childList records: does this added/removed subtree
 *  contain a panel at all? */
const PANEL = '[data-sidebar-right-panel]'
/** The host's own right column container (AppFrame `data-rightbar-col`). The
 *  hidden session wrappers live inside it, so scoping the lookup here keeps the
 *  per-flip search off the conversation subtree. */
const RIGHT_COLUMN = '[data-rightbar-col]'
const RIGHT_MARKER = 'data-mobile-nav-right-open'
/** Attributes that can change the answer. `data-sidebar-right-opening` is
 *  deliberately absent: it marks the entry transition, not the state. */
const STATE_ATTRIBUTES = ['data-sidebar-right-open', 'data-sidebar-right-panel', 'hidden']
const RIGHT_CONTROL = '[data-sidebar-right-expand]:not([disabled]), [data-sidebar-right-toggle]'
/** How long an optimistic right-drawer marker waits for the host commit before
 *  reconciling (same confirm budget as drawer-layer.ts's OPEN_CONFIRM_MS). */
const OPTIMISTIC_CONFIRM_MS = 120

export function installRightDrawerMarker(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: right drawer marker', () => {
    let confirmTimer: number | null = null
    const isPrewarming = (): boolean => document.documentElement.hasAttribute('data-mobile-drawer-prewarm')
    const sync = (): void => {
      const frame = getFrame()
      if (frame === null) return
      const root = document.querySelector(RIGHT_COLUMN) ?? document
      const open = root.querySelector(VISIBLE_PANEL) !== null
      // Conditional writes: ensure() runs on unrelated mutation bursts too, and
      // a same-value setAttribute would still queue an attribute record.
      if (open) {
        if (!frame.hasAttribute(RIGHT_MARKER)) {
          if (!isPrewarming()) markDrawerTransition()
          frame.setAttribute(RIGHT_MARKER, '')
        }
      } else if (frame.hasAttribute(RIGHT_MARKER)) {
        if (!isPrewarming()) markDrawerTransition()
        frame.removeAttribute(RIGHT_MARKER)
      }
    }
    // Optimistically flip the frame marker and arm the transition quiet window
    // in capture phase BEFORE React handles the expand/toggle click. Without
    // this, React's useLayoutEffect (dockkit measurePaneFits / chipMinimum)
    // flushes style #1 and our MutationObserver flips the marker in a microtask
    // to force a second full-page style recalc (~115ms -> ~230ms). A one-shot
    // confirm timer self-heals if the click is vetoed by the host.
    const onControlClick = (event: MouseEvent): void => {
      if (isPrewarming()) return
      const target = event.target
      if (!(target instanceof Element)) return
      const control = target.closest(RIGHT_CONTROL)
      if (control === null) return
      const frame = getFrame()
      if (frame === null) return
      const willOpen = control.hasAttribute('data-sidebar-right-expand') || !frame.hasAttribute(RIGHT_MARKER)
      markDrawerTransition()
      if (willOpen) {
        if (!frame.hasAttribute(RIGHT_MARKER)) frame.setAttribute(RIGHT_MARKER, '')
      } else if (frame.hasAttribute(RIGHT_MARKER)) {
        frame.removeAttribute(RIGHT_MARKER)
      }
      if (confirmTimer !== null) window.clearTimeout(confirmTimer)
      confirmTimer = window.setTimeout(() => {
        confirmTimer = null
        sync()
      }, OPTIMISTIC_CONFIRM_MS)
    }
    const hasPanelNode = (nodes: NodeList): boolean => {
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i]
        if (node !== undefined && node.nodeType === 1) {
          const el = node as Element
          if (el.matches(PANEL) || el.querySelector(PANEL) !== null) return true
        }
      }
      return false
    }
    let observedRoot: Element | null = null
    let observer: MutationObserver | null = null
    const bindObserver = (): void => {
      if (observer === null) return
      const rightCol = document.querySelector(RIGHT_COLUMN)
      const nextRoot = rightCol ?? document.body ?? document.documentElement
      if (nextRoot === observedRoot && (observedRoot === null || observedRoot.isConnected !== false)) return
      observer.disconnect()
      observedRoot = nextRoot
      observer.observe(nextRoot, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: STATE_ATTRIBUTES,
      })
    }
    observer = new MutationObserver((records) => {
      for (let i = 0; i < records.length; i += 1) {
        const record = records[i]!
        if (record.type === 'attributes') {
          sync()
          bindObserver()
          return
        }
        const raw = record.target as Node | null
        const target = raw instanceof Element ? raw : raw?.parentElement ?? null
        if (target !== null && typeof target.closest === 'function' && target.closest('[data-chat-flow]') !== null) continue
        if (hasPanelNode(record.addedNodes) || hasPanelNode(record.removedNodes)) {
          sync()
          bindObserver()
          return
        }
      }
    })
    document.addEventListener('click', onControlClick, true)
    bindObserver()
    // Re-arming (breakpoint flip, plugin reload) must not wait for the next
    // unrelated mutation: a panel already open keeps its pushed pose.
    sync()
    return () => {
      document.removeEventListener('click', onControlClick, true)
      if (confirmTimer !== null) {
        window.clearTimeout(confirmTimer)
        confirmTimer = null
      }
      observer?.disconnect()
      observedRoot = null
      getFrame()?.removeAttribute(RIGHT_MARKER)
    }
  })
}
