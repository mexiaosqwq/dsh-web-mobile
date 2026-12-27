// Pure-core geometry for the image lightbox zoom. Every assertion is a
// property the effect relies on, so a regression here is a real gesture bug
// (drift, image escaping the viewport, pinch inverted, double-tap stuck).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DOUBLE_TAP_SCALE,
  MAX_SCALE,
  MIN_SCALE,
  clampScale,
  clampTranslation,
  doubleTapTarget,
  identityZoom,
  pinchFactor,
  zoomAround,
} from '../src/client/core/image-zoom-core.ts'
import type { ZoomState } from '../src/client/core/image-zoom-core.ts'

const EPSILON = 1e-9

/** Where a centre-relative local point lands for a given state. */
function screenOf(state: ZoomState, local: { x: number; y: number }): { x: number; y: number } {
  return { x: state.x + state.scale * local.x, y: state.y + state.scale * local.y }
}

/**
 * Pin the anchor as a LOCAL point of the state before the zoom, then check the
 * state after the zoom still paints that point at the same screen position.
 * (Reading the local point back out of the same state would be tautological.)
 */
function anchorStayedPut(before: ZoomState, after: ZoomState, anchor: { x: number; y: number }): void {
  const local = { x: (anchor.x - before.x) / before.scale, y: (anchor.y - before.y) / before.scale }
  const painted = screenOf(after, local)
  assert.ok(Math.abs(painted.x - anchor.x) < EPSILON, 'anchor x drifted: ' + painted.x)
  assert.ok(Math.abs(painted.y - anchor.y) < EPSILON, 'anchor y drifted: ' + painted.y)
}

test('clampScale: bounds and non-finite input', () => {
  assert.equal(clampScale(0.25), MIN_SCALE)
  assert.equal(clampScale(MIN_SCALE), MIN_SCALE)
  assert.equal(clampScale(2.5), 2.5)
  assert.equal(clampScale(MAX_SCALE), MAX_SCALE)
  assert.equal(clampScale(99), MAX_SCALE)
  assert.equal(clampScale(Number.NaN), MIN_SCALE)
  assert.equal(clampScale(Number.POSITIVE_INFINITY), MAX_SCALE)
  assert.equal(clampScale(Number.NEGATIVE_INFINITY), MIN_SCALE)
})

test('identityZoom is neutral and fresh per call', () => {
  const first = identityZoom()
  const second = identityZoom()
  assert.deepEqual(first, { scale: MIN_SCALE, x: 0, y: 0 })
  assert.notEqual(first, second)
})

test('zoomAround: the anchor point stays put while scaling', () => {
  const before: ZoomState = { scale: 1.5, x: 12, y: -8 }
  const anchor = { x: 40, y: -24 }
  const after = zoomAround(before, 1.6, anchor)
  assert.ok(Math.abs(after.scale - 2.4) < EPSILON)
  anchorStayedPut(before, after, anchor)
})

test('zoomAround: shrinking back to 1x recentres the image', () => {
  const zoomed: ZoomState = { scale: 1.2, x: 30, y: -20 }
  const after = zoomAround(zoomed, 0.1, { x: 55, y: 10 })
  assert.deepEqual(after, identityZoom())
})

test('zoomAround: clamps to MAX_SCALE and keeps the anchor relation', () => {
  const before: ZoomState = { scale: 2, x: -30, y: 12 }
  const anchor = { x: -60, y: 40 }
  const after = zoomAround(before, 100, anchor)
  assert.equal(after.scale, MAX_SCALE)
  anchorStayedPut(before, after, anchor)
})

test('pinchFactor: ratio of the two spans, never divides by zero', () => {
  assert.equal(pinchFactor({ x: 0, y: 0 }, { x: 10, y: 0 }), 1)
  assert.equal(pinchFactor({ x: 10, y: 0 }, { x: 20, y: 0 }), 2)
  assert.equal(pinchFactor({ x: 0, y: 10 }, { x: 0, y: 5 }), 0.5)
  // Diagonal spans: ratio is of lengths, not of either component.
  const ratio = pinchFactor({ x: 3, y: 4 }, { x: 6, y: 8 })
  assert.ok(Math.abs(ratio - 2) < EPSILON)
  assert.equal(pinchFactor({ x: Number.NaN, y: 0 }, { x: 10, y: 0 }), 1)
})

test('doubleTapTarget: 1x to 2.5x, anything else back to identity', () => {
  assert.deepEqual(doubleTapTarget(identityZoom()), { scale: DOUBLE_TAP_SCALE, x: 0, y: 0 })
  assert.deepEqual(doubleTapTarget({ scale: 2.5, x: 12, y: -9 }), identityZoom())
  assert.deepEqual(doubleTapTarget({ scale: 4, x: -100, y: 80 }), identityZoom())
})

test('clampTranslation: an image cannot be dragged out of its viewport', () => {
  const viewport = { width: 400, height: 300 }
  // At 2x the overflow per side is 200 / 150: those are the hard stops.
  const far = clampTranslation({ scale: 2, x: 1000, y: -1000 }, viewport)
  assert.equal(far.x, 200)
  assert.equal(far.y, -150)
  const inside = clampTranslation({ scale: 2, x: 80, y: -40 }, viewport)
  assert.deepEqual(inside, { scale: 2, x: 80, y: -40 })
  // 1x has no overflow at all, so any residual translation collapses.
  assert.deepEqual(clampTranslation({ scale: 1, x: 50, y: 50 }, viewport), identityZoom())
  // Degenerate viewport cannot produce NaN bounds.
  assert.deepEqual(clampTranslation({ scale: 2, x: 10, y: 10 }, { width: 0, height: 0 }), {
    scale: 2,
    x: 0,
    y: 0,
  })
})

test('createImageLightboxZoomTask attaches only on dialog root and cleans up on unmount and 2x dispose', async () => {
  const keys = ['document', 'window', 'HTMLElement', 'HTMLImageElement'] as const
  const prev = new Map<string, unknown>(keys.map((k) => [k, (globalThis as Record<string, unknown>)[k]]))

  class FakeBase {
    attributes = new Map<string, string>()
    listeners = new Map<string, Set<(...args: unknown[]) => void>>()
    style: Record<string, string> = { transform: '', transformOrigin: '', willChange: '' }
    rect = { left: 0, top: 0, width: 360, height: 240 }
    setAttribute(k: string, v: string): void { this.attributes.set(k, v) }
    getAttribute(k: string): string | null { return this.attributes.get(k) ?? null }
    removeAttribute(k: string): void { this.attributes.delete(k) }
    getBoundingClientRect() { return this.rect }
    addEventListener(type: string, fn: (...args: unknown[]) => void): void {
      let set = this.listeners.get(type)
      if (!set) { set = new Set(); this.listeners.set(type, set) }
      set.add(fn)
    }
    removeEventListener(type: string, fn: (...args: unknown[]) => void): void {
      this.listeners.get(type)?.delete(fn)
    }
    listenerCount(): number {
      return [...this.listeners.values()].reduce((n, s) => n + s.size, 0)
    }
  }
  class FakeHTMLElement extends FakeBase {
    img: FakeHTMLImageElement | null = null
    querySelector(sel: string): FakeHTMLImageElement | null {
      return sel === ':scope > :first-child > img' ? this.img : null
    }
  }
  class FakeHTMLImageElement extends FakeBase {}

  const docListeners = new Map<string, Set<unknown>>()
  const winListeners = new Map<string, Set<unknown>>()
  let dialogs: FakeHTMLElement[] = []

  const g = globalThis as Record<string, unknown>
  g.HTMLElement = FakeHTMLElement
  g.HTMLImageElement = FakeHTMLImageElement
  g.window = {
    innerWidth: 360,
    innerHeight: 780,
    addEventListener: (t: string, fn: unknown) => {
      let s = winListeners.get(t); if (!s) { s = new Set(); winListeners.set(t, s) } s.add(fn)
    },
    removeEventListener: (t: string, fn: unknown) => winListeners.get(t)?.delete(fn),
  }
  g.document = {
    body: {
      querySelectorAll: (sel: string) =>
        sel === ':scope > [role="dialog"][aria-modal="true"]' ? dialogs : [],
    },
    addEventListener: (t: string, fn: unknown) => {
      let s = docListeners.get(t); if (!s) { s = new Set(); docListeners.set(t, s) } s.add(fn)
    },
    removeEventListener: (t: string, fn: unknown) => docListeners.get(t)?.delete(fn),
  }

  try {
    const { createImageLightboxZoomTask } = await import('../src/client/effects/image-lightbox-zoom.ts')
    const task = createImageLightboxZoomTask()
    const globalCount = () =>
      [...docListeners.values(), ...winListeners.values()].reduce((n, s) => n + s.size, 0)

    task.ensure()
    assert.equal(globalCount(), 0)

    const root = new FakeHTMLElement()
    const img = new FakeHTMLImageElement()
    root.img = img
    dialogs = [root]

    task.ensure()
    task.ensure()
    assert.equal(globalCount(), 0, 'zero document/window listeners')
    assert.equal(root.listenerCount(), 6, 'all 6 listeners attached strictly on dialog root')
    assert.equal(root.getAttribute('data-mobile-nav'), 'image-lightbox')
    assert.equal(img.style.transformOrigin, '50% 50%')
    assert.equal(img.style.willChange, 'transform')

    // gesturestart is prevented only on root; double-tap scales image.
    let prevented = false
    for (const fn of root.listeners.get('gesturestart') ?? []) {
      fn({ preventDefault: () => { prevented = true } })
    }
    assert.equal(prevented, true)
    const tap = (atOffset: number) => {
      const origNow = Date.now
      Date.now = () => 1000 + atOffset
      try {
        for (const fn of root.listeners.get('pointerdown') ?? []) {
          fn({ pointerType: 'touch', pointerId: 1, clientX: 180, clientY: 120, target: img })
        }
        for (const fn of root.listeners.get('pointerup') ?? []) {
          fn({ pointerType: 'touch', pointerId: 1, clientX: 180, clientY: 120 })
        }
      } finally {
        Date.now = origNow
      }
    }
    tap(0)
    tap(100)
    assert.match(img.style.transform, /scale\(2\.5\)/)

    // Unmount clears listeners, marker, inline styles, and gesture state.
    dialogs = []
    task.ensure()
    assert.equal(root.listenerCount(), 0)
    assert.equal(root.getAttribute('data-mobile-nav'), null)
    assert.equal(img.style.transform, '')
    assert.equal(img.style.transformOrigin, '')
    assert.equal(img.style.willChange, '')

    // Remount and 2x dispose() is idempotent and leaves zero listeners or state.
    dialogs = [root]
    task.ensure()
    tap(200)
    task.dispose()
    task.dispose()
    assert.equal(globalCount(), 0)
    assert.equal(root.listenerCount(), 0)
    assert.equal(root.getAttribute('data-mobile-nav'), null)
    assert.equal(img.style.transform, '')

    // Prior tap state was cleared by dispose(), so a single tap after re-mount does not zoom.
    task.ensure()
    tap(250)
    assert.equal(img.style.transform, '')
    task.dispose()
  } finally {
    for (const [k, v] of prev) {
      if (v === undefined) delete g[k]
      else g[k] = v
    }
  }
})
