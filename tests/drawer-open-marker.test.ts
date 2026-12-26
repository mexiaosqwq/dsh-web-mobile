// Drawer-open marker: the four P0 `body:has([frame]:not([collapsed]))` z-band
// gates are replaced by a direct body attribute mirrored from the frame's own
// collapsed state. `:has` on the whole tree re-walks the conversation on every
// flip (~11.8k nodes measured); a direct attribute match is constant time. The
// signal must be a MICROTASK MutationObserver, not the reconciler's rAF: the
// host reads styles synchronously in its layout effect, so a rAF marker lands a
// frame late and the z gate is wrong for one paint.
//
// Anchors: (1) no old gate text survives in the four CSS rules; (2) the marker
// tracks collapsed flips in the microtask, not a frame; (3) a swapped frame's
// flips track too (target===getFrame() guard); (4) dispose removes the marker;
// (5) the marker has both a CSS consumer and a code producer (visible to the
// static scanner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installDrawerOpenMarker } from '../src/client/effects/drawer-markers.ts'
import { getFrame } from '../src/client/platform/frame.ts'

const ROOT = new URL('../', import.meta.url)
const SOURCE = await readFile(new URL('src/client/effects/drawer-markers.ts', ROOT), 'utf8')
const ENTRY = await readFile(new URL('src/client/index.tsx', ROOT), 'utf8')
const BASE = await readFile(new URL('src/client/styles/base.css.ts', ROOT), 'utf8')
const MISC = await readFile(new URL('src/client/styles/misc.css.ts', ROOT), 'utf8')

const MARKER = 'data-mobile-nav-drawer-open'
const NEW_GATE = `body[${MARKER}]`
const OLD_GATE = 'body:has([data-mobile-nav="frame"]:not([data-sidebar-collapsed]))'

test('the four drawer-open gates no longer use the whole-tree :has selector', () => {
  for (const [name, css] of [['base.css.ts', BASE], ['misc.css.ts', MISC]] as const) {
    assert.doesNotMatch(css, new RegExp(OLD_GATE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
      `${name} still carries the old body:has(...collapsed...) gate`)
  }
  // All four consumers keep their own target and declaration; only the gate
  // prefix changed. Counts pin that none of them was dropped in the swap.
  for (const target of ['[role="menu"]', '[data-shell-overlay]']) {
    assert.ok(BASE.includes(`${NEW_GATE} ${target}`) || BASE.includes(`${NEW_GATE}\n    ${target}`),
      `base.css.ts lost the marker-gated ${target} rule`)
  }
  assert.ok(MISC.includes(`${NEW_GATE} > [role="menu"][class*="moreMenu"]`), 'misc.css.ts lost the marker-gated moreMenu rule')
})

test('marker has a producer (module) and a consumer (CSS), visible to static checks', () => {
  // The marker name is written as a string literal, which is what the CSS
  // structure scanner counts as the producer side (a query selector would be
  // blanked as a consumer instead).
  assert.ok(SOURCE.includes(`'${MARKER}'`), 'the new module must name the marker by literal')
  assert.ok(SOURCE.includes('setAttribute(LEFT_MARKER'), 'the module must set the marker')
  assert.ok(SOURCE.includes('removeAttribute(LEFT_MARKER'), 'the module must remove the marker')
  assert.match(ENTRY, /^\s*installDrawerOpenMarker\(ctx\)$/m, 'entry must install the marker effect')
  assert.match(ENTRY, /^\s*installRightDrawerMarker\(ctx\)$/m, 'entry must install the right marker effect')
  // At least one selector string in a stylesheet consumes it, so the scanner's
  // "CSS consumes but nobody produces" check can see both halves.
  assert.ok((BASE.match(/body\[data-mobile-nav-drawer-open\]/g) ?? []).length >= 3)
  assert.ok((MISC.match(/body\[data-mobile-nav-drawer-open\]/g) ?? []).length >= 1)
})

/** Minimal DOM + MutationObserver stub that runs the real installer. Mirrors
 *  tests/installed-list.test.ts's ctx.effect harness; the difference is the
 *  observer's record shape and getFrame's memoized lookup. */
function fixture({ openAtStart = false, bodyAtStart = false } = {}) {
  const state = {
    writes: [] as string[],
    removed: 0,
    observes: 0,
    disconnects: 0,
    callbacks: [] as Array<(records: Array<{ target: unknown; type: string }>) => void>,
    observed: null as null | { target: unknown; options: Record<string, unknown> },
    disposer: undefined as undefined | (() => void),
  }
  const attrs = new Set<string>()
  if (bodyAtStart) attrs.add(MARKER)
  const body = {
    hasAttribute: (name: string) => attrs.has(name),
    setAttribute: (name: string, value: string) => { state.writes.push(`set:${name}:${value}`); attrs.add(name) },
    removeAttribute: (name: string) => { state.removed += 1; attrs.delete(name) },
  }
  const frame = {
    isConnected: true,
    getAttribute: (name: string) => (name === 'data-mobile-nav' ? 'frame' : null),
    hasAttribute: (name: string) => name === 'data-sidebar-collapsed' ? !openAtStart : false,
  }
  const g = globalThis as unknown as Record<string, unknown>
  g.document = {
    body,
    documentElement: { tag: 'html' },
    querySelector: (selector: string) => selector === '[data-mobile-nav="frame"]' ? frame : null,
  }
  g.window = {
    matchMedia: () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  }
  g.MutationObserver = class {
    constructor(cb: (records: Array<{ target: unknown; type: string }>) => void) { state.callbacks.push(cb) }
    observe(target: unknown, options: Record<string, unknown>): void { state.observes += 1; state.observed = { target, options } }
    // A real disconnect stops deliveries; mirror that so the post-dispose
    // assertion proves the observer was really detached, not just counted.
    disconnect(): void { state.disconnects += 1; state.callbacks.length = 0 }
  }
  // getFrame() keeps a module-level cache that survives across fixtures in the
  // same process. Resolve once against this fixture's document, then detach
  // whatever it returns so the installer's own sync() re-queries and picks up
  // THIS frame (and so record.target === getFrame() keeps holding on flips).
  const cached = getFrame()
  if (cached !== null) (cached as unknown as { isConnected: boolean }).isConnected = false

  const ctx = {
    effect: (fn: () => (() => void) | void): void => {
      const disposer = fn()
      if (typeof disposer === 'function') state.disposer = disposer
    },
  }
  installDrawerOpenMarker(ctx as unknown as ClientContext)
  return { state, attrs, body, frame, flip: (open: boolean) => {
    // getFrame's module cache holds this frame: mutate in place, then deliver
    // exactly the same record shape the browser would (microtask callback).
    ;(frame as unknown as { hasAttribute: (n: string) => boolean }).hasAttribute =
      (name: string) => name === 'data-sidebar-collapsed' ? !open : false
    for (const cb of state.callbacks) cb([{ target: frame, type: 'attributes' }])
  } }
}

function restoreGlobals(): void {
  // The fixture overwrites these on each run; restoring avoids polluting other
  // test files that share the process.
  const g = globalThis as unknown as Record<string, unknown>
  delete g.document
  delete g.window
  delete g.MutationObserver
}

test('marker set/clear tracks collapsed flips in the observer callback, not on rAF', () => {
  const f = fixture({ openAtStart: false })
  try {
    // First immediate sync (closed): no write.
    assert.equal(f.state.writes.length, 0, 'closed start must not set the marker')
    assert.equal(f.state.observes, 1, 'exactly one observer')
    assert.deepEqual(f.state.observed?.options, {
      attributes: true,
      attributeFilter: ['data-sidebar-collapsed'],
      subtree: true,
    }, 'observer must be narrow: no childList, no extra attribute keys')
    f.flip(true)
    assert.deepEqual(f.state.writes, [`set:${MARKER}:`], 'open flip must set the marker in the microtask')
    assert.ok(f.attrs.has(MARKER))
    // Repeating the same flip must not re-write the attribute (a same-value
    // setAttribute would queue another attribute record and re-enter sync()).
    f.flip(true)
    assert.equal(f.state.writes.length, 1, 'conditional write: no duplicate setAttribute')
    f.flip(false)
    assert.equal(f.state.removed, 1, 'close flip must remove the marker')
    assert.equal(f.attrs.has(MARKER), false)
    f.flip(false)
    assert.equal(f.state.removed, 1, 'conditional delete: no duplicate removeAttribute')
  } finally { restoreGlobals() }
})

test('re-arm with an already-open drawer sets the marker immediately', () => {
  const f = fixture({ openAtStart: true })
  try {
    assert.deepEqual(f.state.writes, [`set:${MARKER}:`], 'first sync must mirror an already-open frame')
  } finally { restoreGlobals() }
})

test('observer ignores records whose target is not the current frame', () => {
  const f = fixture({ openAtStart: false })
  try {
    const decoy = { hasAttribute: () => false }
    for (const cb of f.state.callbacks) cb([{ target: decoy, type: 'attributes' }])
    assert.equal(f.state.writes.length, 0, 'a same-named attribute on another element must be ignored')
    f.flip(true)
    assert.equal(f.state.writes.length, 1, 'the real frame flip still syncs')
  } finally { restoreGlobals() }
})

test('after the frame is replaced, only a flip on the new frame syncs', () => {
  const f = fixture({ openAtStart: false })
  try {
    const newFrame = {
      isConnected: true,
      getAttribute: (name: string) => (name === 'data-mobile-nav' ? 'frame' : null),
      hasAttribute: (name: string) => name === 'data-sidebar-collapsed' ? false : false,
    }
    // getFrame's cache: the old frame is still connected and marked, so drop it
    // to force a re-query onto the new node (the real host swap detaches it).
    ;(f.frame as unknown as { isConnected: boolean }).isConnected = false
    const doc = globalThis.document as unknown as { querySelector: (s: string) => unknown }
    doc.querySelector = (s: string) => s === '[data-mobile-nav="frame"]' ? newFrame : null
    // A stale record from the OLD frame must not sync (target !== getFrame()).
    f.flip(true)
    assert.equal(f.state.writes.length, 0, 'old-frame records must be ignored after a swap')
    // Flip the NEW frame to open and deliver its record.
    ;(newFrame as unknown as { hasAttribute: (n: string) => boolean }).hasAttribute =
      (name: string) => name === 'data-sidebar-collapsed' ? false : false
    for (const cb of f.state.callbacks) cb([{ target: newFrame, type: 'attributes' }])
    assert.deepEqual(f.state.writes, [`set:${MARKER}:`], 'the new frame flip must sync')
  } finally { restoreGlobals() }
})

test('dispose disconnects the observer and removes the body marker', () => {
  const f = fixture({ openAtStart: true, bodyAtStart: true })
  try {
    f.state.disposer?.()
    assert.equal(f.state.disconnects, 1, 'observer disconnected')
    assert.equal(f.state.removed, 1, 'body marker removed')
    assert.equal(f.attrs.has(MARKER), false, 'no marker left behind')
    // Marker was already present at install (bodyAtStart), so install's sync
    // wrote nothing; a flip after disposal must not write either.
    assert.equal(f.state.writes.length, 0, 'no writes before dispose')
    f.flip(false)
    assert.equal(f.state.writes.length, 0, 'no writes after dispose')
  } finally { restoreGlobals() }
})
