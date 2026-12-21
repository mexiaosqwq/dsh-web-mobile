// Lightweight DOM marker reconciler for CSS rules that previously used
// non-subject `:has(...)` selectors (e.g. `:has(...) > :first-child` or
// `:has(...) [class*="_..."]`). In Blink, non-subject `:has()` combined with
// broad subjects triggers universal style invalidation (924–2,827 elements on
// a 4,905-node session) on ANY DOM insertion anywhere in the document — even
// when opening/closing the unrelated right drawer.
//
// Mirroring those structural conditions onto direct `data-mobile-nav-*` flags
// turns every CSS rule into a constant-time attribute match while keeping the
// exact same layout and host-generation compatibility. Runs only while
// MOBILE_QUERY is active; every stamped attribute is cleaned up on dispose().
import type { ReconcilerTask } from '../core/reconciler-core.ts'
import { getDrawer } from '../platform/frame.ts'

const COMPOSER_CARD = '[data-composer-card]'
const COMPOSER_STACK = '[class*="_composerStack"]'
const COMPOSER_ROW = ':scope > [class*="_row"]'
const COMPOSER_TRAILING = ':scope > [class*="_trailing"]'
const COMPOSER_PRIMARY = ':scope > [class*="_primary"]'
const COMPOSER_ROOT = '[class*="_root"]'
const TRIGGER_MENU = ':scope > [class*="_trigger"][aria-haspopup="menu"]'
const TRIGGER_DIALOG = ':scope > [class*="_trigger"][aria-haspopup="dialog"]'
const TRIGGER_ANY = ':scope > [class*="_trigger"]'
const GITGRAPH_CHIP = '[data-gitgraph-chip-anchor]'
const HERO_WORKSPACE_ROW = '[data-phase="hero"] [class*="heroWorkspaceRow"]'
const FORGE_WORKTREE = '[data-forge-worktree]'
const HERO_CARD = '[data-phase="hero"] [class*="_card"]'
const PROSE_SCROLL = '[data-phase] [class*="_scroll"]:not([class*="_scrollBody"])'
const PRESET_MENU_ITEM = '[class*="_5cW4aa_item"]'
const DOCK_ROW = '[data-mobile-nav="frame"] [data-phase] [data-composer-dock]'

const ALL_MARKERS = [
  'data-mobile-nav-dual-primary',
  'data-mobile-nav-before-primary',
  'data-mobile-nav-has-trailing',
  'data-mobile-nav-has-menu',
  'data-mobile-nav-has-dialog',
  'data-mobile-nav-menu-root',
  'data-mobile-nav-dialog-root',
  'data-mobile-nav-plain-trigger-root',
  'data-mobile-nav-has-gitgraph-chip',
  'data-mobile-nav-has-worktree',
  'data-mobile-nav-hero-empty',
  'data-mobile-nav-prose-scroll',
  'data-mobile-nav-preset-menu',
  'data-mobile-nav-has-stat',
  'data-mobile-nav-ring-host',
  'data-mobile-nav-settings-sheet',
  'data-mobile-nav-plain-modal',
  'data-mobile-nav-modal-overlay',
  'data-mobile-nav-foreign-overlay',
] as const

const isSheetShaped = (node: Element, hasCloseBtn: boolean): boolean =>
  hasCloseBtn &&
  node.querySelector('[role="navigation"]') === null &&
  node.querySelector('[class*="ZuhsRW"]') === null &&
  node.getAttribute('data-shortcut-modal') !== 'shortcuts'

export function createHasGateMarkersTask(): ReconcilerTask {
  const stamped = new Map<string, Set<Element>>()
  const nextByAttr = new Map<string, Set<Element>>()
  let heroTextarea: HTMLTextAreaElement | null = null
  let heroCard: Element | null = null

  const bucket = (attr: string): Set<Element> => {
    let set = nextByAttr.get(attr)
    if (set === undefined) {
      set = new Set<Element>()
      nextByAttr.set(attr, set)
    }
    return set
  }

  const mark = (attr: string, el: Element): void => {
    bucket(attr).add(el)
    if (!el.hasAttribute(attr)) el.setAttribute(attr, '')
  }

  const commit = (): void => {
    for (const attr of ALL_MARKERS) {
      const prev = stamped.get(attr)
      const next = nextByAttr.get(attr)
      if (prev !== undefined) {
        for (const el of prev) {
          if (next === undefined || !next.has(el)) el.removeAttribute(attr)
        }
      }
      if (next !== undefined && next.size > 0) stamped.set(attr, next)
      else stamped.delete(attr)
    }
    nextByAttr.clear()
  }

  const syncHeroEmpty = (): void => {
    if (heroCard === null || heroTextarea === null) return
    const empty = heroTextarea.matches(':placeholder-shown')
    if (empty !== heroCard.hasAttribute('data-mobile-nav-hero-empty')) {
      heroCard.toggleAttribute('data-mobile-nav-hero-empty', empty)
    }
  }

  const bindHeroTextarea = (card: Element | null, ta: HTMLTextAreaElement | null): void => {
    if (heroTextarea === ta && heroCard === card) return
    if (heroTextarea !== null) heroTextarea.removeEventListener('input', syncHeroEmpty)
    heroTextarea = ta
    heroCard = card
    if (heroTextarea !== null) heroTextarea.addEventListener('input', syncHeroEmpty)
  }

  const sync = (): void => {
    if (typeof document === 'undefined') return

    // 1. Composer card rows, trailing lanes, and trigger roots.
    for (const card of document.querySelectorAll(COMPOSER_CARD)) {
      const row = card.querySelector(COMPOSER_ROW)
      if (row !== null) {
        const primaries = row.querySelectorAll('[class*="_primary"]')
        if (primaries.length >= 2) mark('data-mobile-nav-dual-primary', row)
        const trailing = row.querySelector(COMPOSER_TRAILING)
        if (trailing !== null) {
          mark('data-mobile-nav-has-trailing', row)
          if (trailing.querySelector('[class*="_trigger"][aria-haspopup="menu"]') !== null) {
            mark('data-mobile-nav-has-menu', trailing)
          }
          if (trailing.querySelector(':scope > [class*="_root"] > [class*="_trigger"][aria-haspopup="dialog"]') !== null) {
            mark('data-mobile-nav-has-dialog', trailing)
          }
          const directPrimaries = trailing.querySelectorAll(COMPOSER_PRIMARY)
          for (let i = 0; i < directPrimaries.length - 1; i += 1) {
            mark('data-mobile-nav-before-primary', directPrimaries[i]!)
          }
        }
      }
      for (const root of card.querySelectorAll(COMPOSER_ROOT)) {
        if (root.querySelector(TRIGGER_MENU) !== null) {
          mark('data-mobile-nav-menu-root', root)
        } else if (root.querySelector(TRIGGER_ANY) !== null) {
          mark('data-mobile-nav-plain-trigger-root', root)
        }
        if (root.querySelector(TRIGGER_DIALOG) !== null) {
          mark('data-mobile-nav-dialog-root', root)
        }
      }
    }

    // 2. Composer stack carrying the git branch chip.
    for (const stack of document.querySelectorAll(COMPOSER_STACK)) {
      if (stack.querySelector(GITGRAPH_CHIP) !== null) {
        mark('data-mobile-nav-has-gitgraph-chip', stack)
      }
    }

    // 3. Composer dock row (stats & context ring host).
    for (const dock of document.querySelectorAll(DOCK_ROW)) {
      if (dock.querySelector('[data-composer-stat]') !== null) {
        mark('data-mobile-nav-has-stat', dock)
      }
      for (const child of dock.children) {
        if (child.hasAttribute('data-mobile-nav')) continue
        if (child.querySelector('[data-composer-stat]') !== null) continue
        if (child.querySelector('circle[stroke-dasharray]') !== null) {
          mark('data-mobile-nav-ring-host', child)
        }
      }
    }

    // 4. Hero empty textarea (pre-0.1.2 textarea generation) & forge worktree row.
    let nextTa: HTMLTextAreaElement | null = null
    let nextCard: Element | null = null
    for (const card of document.querySelectorAll(HERO_CARD)) {
      const ta = card.querySelector<HTMLTextAreaElement>('textarea')
      if (ta !== null) {
        nextTa = ta
        nextCard = card
        if (ta.matches(':placeholder-shown')) mark('data-mobile-nav-hero-empty', card)
        break
      }
    }
    bindHeroTextarea(nextCard, nextTa)

    for (const row of document.querySelectorAll(HERO_WORKSPACE_ROW)) {
      if (row.querySelector(FORGE_WORKTREE) !== null) {
        mark('data-mobile-nav-has-worktree', row)
      }
    }

    // 5. Non-composer prose scroll containers containing paragraphs.
    for (const el of document.querySelectorAll(PROSE_SCROLL)) {
      if (el.querySelector('[data-composer-input]') === null && el.querySelector('p') !== null) {
        mark('data-mobile-nav-prose-scroll', el)
      }
    }

    // 6. Agent-preset menu dropdown sheet.
    for (const menu of document.querySelectorAll('[role="menu"]')) {
      if (menu.querySelector(PRESET_MENU_ITEM) !== null) {
        mark('data-mobile-nav-preset-menu', menu)
      }
    }

    // 7. Foreign modal shape, overlay wrapper & body overlay flags.
    const drawer = getDrawer()
    for (const modal of document.querySelectorAll('[aria-modal="true"]')) {
      if (drawer !== null && drawer.contains(modal)) continue
      const hasCloseBtn = modal.querySelector(':scope > :first-child > :last-child > button') !== null
      if (isSheetShaped(modal, hasCloseBtn)) mark('data-mobile-nav-settings-sheet', modal)
      else if (!hasCloseBtn) mark('data-mobile-nav-plain-modal', modal)
      const kind = modal.getAttribute('data-shortcut-modal')
      if ((kind === 'settings' || kind === 'shortcuts') && modal.parentElement !== null) {
        bucket('data-mobile-nav-modal-overlay').add(modal.parentElement)
        if (modal.parentElement.getAttribute('data-mobile-nav-modal-overlay') !== kind) {
          modal.parentElement.setAttribute('data-mobile-nav-modal-overlay', kind)
        }
      }
    }
    const body = document.body
    if (
      body != null &&
      body.querySelector(':scope > [role="presentation"] > [data-shortcut-modal], :scope > [data-mobile-nav="delete-dialog-backdrop"]') !== null
    ) {
      mark('data-mobile-nav-foreign-overlay', body)
    }

    commit()
  }

  return {
    name: 'has-gate-markers',
    scopes: ['*', 'data-phase'],
    ensure: sync,
    dispose: () => {
      heroCard?.removeAttribute('data-mobile-nav-hero-empty')
      bindHeroTextarea(null, null)
      for (const [attr, els] of stamped) {
        for (const el of els) el.removeAttribute(attr)
      }
      stamped.clear()
      nextByAttr.clear()
    },
  }
}
