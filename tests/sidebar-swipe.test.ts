import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CLOSE_DISTANCE_RATIO,
  CLOSE_VELOCITY,
  FILES_DISTANCE_RATIO,
  FILES_VELOCITY,
  LOCK_PX,
  OPEN_DISTANCE_RATIO,
  OPEN_VELOCITY,
  classifySwipe,
  classifyFilesSwipe,
  slidingVelocity,
  followTranslate,
  followOpenTransform,
  findHorizontalScroller,
  openStateStartMode,
  closedStateStrokeMode,
  openArmReady,
  type SwipeThresholds,
  type SwipeChainNode,
} from '../src/client/core/swipe-core.ts'
import {
  selectionOwnsStroke,
  filesPanelOpen,
  findFloatingWidget,
  takeoverActive,
} from '../src/client/effects/sidebar-swipe.ts'
import {
  markGestureConsumed,
  consumeIfGestured,
  markStrokeLocked,
  clearStrokeLocked,
  isStrokeLocked,
} from '../src/client/platform/gesture-guard.ts'
import { foreignModalOpen } from '../src/client/platform/frame.ts'
import { drawerProgress, beginPhoneDrawerFollow } from '../src/client/effects/drawer-motion.ts'

test('push drawers follow displacement in both directions and reverse from their open seat', () => {
  assert.equal(drawerProgress(300, 75, 0, 1), 0.25)
  assert.equal(drawerProgress(300, -75, 0, -1), -0.25)
  assert.equal(drawerProgress(300, -90, 1, 1), 0.7)
  assert.equal(drawerProgress(300, 90, -1, -1), -0.7)
  assert.equal(drawerProgress(300, -20, 0, 1), 0)
  assert.equal(drawerProgress(300, 400, 0, 1), 1)
})

// B (2026-11-29): 8c317ed moved border-radius to a CSS state SNAP (drag=0,
// open=20px) because an animated radius cannot be composited — it repaints the
// whole conversation card (~2101 nodes) every frame. drawer-motion.ts still
// wrote an inline radius per move, overriding the snap and cancelling that win.
// The follow contract is now: write transform only; CSS owns border-radius.
// Fixture note: beginPhoneDrawerFollow(side=1) resolves the drawer via
// getDrawer() -> getFrame() -> document.querySelector, so stub document +
// HTMLElement. The frame is isConnected:false so getFrame never caches it and
// later tests (foreignModalOpen block) keep their own document (no bleed).
test('phone drawer follow writes transform but never an inline border-radius', () => {
  const g = globalThis as { document?: unknown; HTMLElement?: unknown }
  const prevDoc = g.document
  const prevEl = g.HTMLElement
  class StubElement {}
  g.HTMLElement = StubElement
  const style = {
    values: new Map<string, string>(),
    setProperty(key: string, value: string) { this.values.set(key, value) },
    removeProperty(key: string) { this.values.delete(key) },
  }
  Object.defineProperty(style, 'transform', {
    get() { return this.values.get('transform') ?? '' },
    set(v: string) { this.values.set('transform', v) },
  })
  let radiusWrites = 0
  let radiusRemovals = 0
  Object.defineProperty(style, 'borderRadius', {
    get() { return this.values.get('border-radius') ?? '' },
    set() { radiusWrites += 1 },
  })
  const originalRemove = style.removeProperty.bind(style)
  style.removeProperty = (key: string) => {
    if (key === 'border-radius') radiusRemovals += 1
    originalRemove(key)
  }
  const center = { style, dataset: {} as Record<string, string> }
  const rightPaneStyle = {
    values: new Map<string, string>(),
    setProperty(key: string, value: string) { this.values.set(key, value) },
    removeProperty(key: string) { this.values.delete(key) },
    getPropertyValue(key: string) { return this.values.get(key) ?? '' },
  }
  const rightPane = { style: rightPaneStyle }
  const rightDrawer = {
    querySelectorAll: () => [rightPane],
  }
  const frame = {
    isConnected: false,
    style,
    dataset: {} as Record<string, string>,
    getAttribute: () => null,
    querySelector: (selector: string) => selector.includes('_centerCol') ? center : null,
    getBoundingClientRect: () => ({ x: 0 }),
  }
  g.document = {
    querySelector: (selector: string) =>
      selector.includes('data-mobile-nav="frame"') ? frame
        : selector.includes('data-sidebar-right-panel') ? rightDrawer
        : null,
  }
  try {
    const follow = beginPhoneDrawerFollow(frame as never, 1, false)
    follow.move(0.5)
    // Anti-vacuous guard: the follow body really ran, so radiusWrites===0
    // cannot be a "function never reached here" false green.
    assert.match(style.transform, /translate3d\(/)
    assert.match(style.transform, /scale\(0\.975\)/, 'left drawer follow matches the 0.95 card inset scale')
    assert.equal(frame.dataset.mobileDrawerDrag, 'left', 'left drawer tags drag="left"')
    follow.release()
    assert.equal(radiusWrites, 0, 'no per-frame inline radius; CSS snap owns it')
    assert.equal(radiusRemovals, 0, 'release must not remove an inline radius it never wrote')
    const rightFollow = beginPhoneDrawerFollow(frame as never, -1, false)
    rightFollow.move(-0.5)
    assert.equal(style.transform, 'translate3d(-40vw, 0, 0)', 'right drawer follows 80vw with center pushed 1:1')
    assert.equal(frame.dataset.mobileDrawerDrag, 'right', 'right drawer tags drag="right"')
    assert.equal(rightPaneStyle.getPropertyValue('transform'), 'translate3d(40vw, 0, 0)', 'right panel follows across 80vw')
    rightFollow.release()
    assert.equal(rightPaneStyle.getPropertyValue('transform'), '', 'release clears pane transform')
  } finally {
    g.document = prevDoc
    g.HTMLElement = prevEl
  }
})

const BASE: SwipeThresholds = {
  openDistanceRatio: OPEN_DISTANCE_RATIO,
  closeDistanceRatio: CLOSE_DISTANCE_RATIO,
  openVelocity: OPEN_VELOCITY,
  closeVelocity: CLOSE_VELOCITY,
  lockPx: LOCK_PX,
}

function classify(
  over: Partial<Parameters<typeof classifySwipe>[0] & Parameters<typeof classifySwipe>[1]>,
  rtl = false,
): 'open' | 'close' | 'none' {
  const t = {
    ...BASE,
    viewportWidthPx: 390,
    drawerOpen: false,
    ...(over as { viewportWidthPx?: number; drawerOpen?: boolean }),
  }
  const m = {
    dx: 0,
    dy: 0,
    velX: 0,
    ...(over as { dx?: number; dy?: number; velX?: number }),
  }
  return classifySwipe(t, m, rtl)
}

test('classifySwipe: release must travel past the 8px follow arm even on a fling', () => {
  assert.equal(classify({ dx: 7, dy: 0 }), 'none')
  assert.equal(classify({ dx: -7, dy: 0, drawerOpen: true }), 'none')
  assert.equal(classify({ dx: 8, velX: 0.7 }), 'none')
})

test('classifySwipe: axis lock — horizontal-dominant strokes pass, vertical-dominant are none', () => {
  // |dx| = 10, |dy| = 9 → 10 > 9 → horizontal-dominant → keeps axis lock
  assert.equal(classify({ dx: 10, dy: 9, velX: 0.6 }), 'open')
  // |dx| = 10, |dy| = 10 → not strictly dominant → none
  assert.equal(classify({ dx: 10, dy: 10, velX: 0.6 }), 'none')
  // a natural ~45° diagonal (80,60): |dx| > |dy| → accepted (was rejected
  // by the old 1.5× bias — the "识别成对话内容滚动" fix)
  assert.equal(classify({ dx: 80, dy: 60 }), 'open')
})

test('classifySwipe: closed drawer — rightward distance opens', () => {
  assert.equal(classify({ dx: 62, dy: 0 }), 'none')
  assert.equal(classify({ dx: 63, dy: 0 }), 'open')
  assert.equal(classify({ dx: 80, dy: 0 }), 'open')
})

test('classifySwipe: closed drawer — leftward never opens', () => {
  assert.equal(classify({ dx: -150, dy: 0 }), 'none')
})

test('classifySwipe: closed drawer — velocity opens short fast strokes', () => {
  assert.equal(classify({ dx: 9, velX: 0.44 }), 'none')
  assert.equal(classify({ dx: 9, velX: 0.45 }), 'open')
  // dx = 50px (ratio 0.128 < 0.16) but velX = 0.7 px/ms ≥ 0.45 → open
  assert.equal(classify({ dx: 50, dy: 0, velX: 0.7 }), 'open')
  // slow long drag still opens by distance
  assert.equal(classify({ dx: 100, dy: 0, velX: 0.1 }), 'open')
  // too short + too slow → none
  assert.equal(classify({ dx: 30, dy: 0, velX: 0.3 }), 'none')
})

test('classifySwipe: open drawer — rightward distance closes', () => {
  // 0.13 × 390 = 50.7px.
  assert.equal(classify({ dx: 50, dy: 0, drawerOpen: true }), 'none')
  assert.equal(classify({ dx: 51, dy: 0, drawerOpen: true }), 'close')
  assert.equal(classify({ dx: 70, dy: 0, drawerOpen: true }), 'close')
})

test('classifySwipe: open drawer — leftward closes too (bidirectional close)', () => {
  // Sixth round (2026-08-29): pushing the drawer back toward its slot is the
  // natural close gesture and the only one the follow animation paints, so
  // refusing it made the drawer track the finger and then spring back.
  assert.equal(classify({ dx: -120, dy: 0, drawerOpen: true }), 'close')
  assert.equal(classify({ dx: -50, dy: 0, drawerOpen: true }), 'none')
  assert.equal(classify({ dx: -51, dy: 0, drawerOpen: true }), 'close')
  // Short + slow in either direction is still refused.
  assert.equal(classify({ dx: -30, dy: 0, velX: -0.2, drawerOpen: true }), 'none')
})

test('classifySwipe: open drawer — a fling must agree with its own direction', () => {
  // Short leftward stroke with a leftward fling → close.
  assert.equal(classify({ dx: -40, dy: 0, velX: -0.55, drawerOpen: true }), 'close')
  // Short leftward stroke with a RIGHTWARD velocity is contradictory → none.
  assert.equal(classify({ dx: -40, dy: 0, velX: 0.55, drawerOpen: true }), 'none')
  assert.equal(classify({ dx: 40, dy: 0, velX: -0.55, drawerOpen: true }), 'none')
})

test('classifySwipe: open drawer — velocity closes short fast strokes', () => {
  assert.equal(classify({ dx: 9, velX: 0.44, drawerOpen: true }), 'none')
  assert.equal(classify({ dx: 9, velX: 0.45, drawerOpen: true }), 'close')
  assert.equal(classify({ dx: 40, dy: 0, velX: 0.55, drawerOpen: true }), 'close')
  assert.equal(classify({ dx: 30, dy: 0, velX: 0.2, drawerOpen: true }), 'none')
})

test('classifySwipe: velocity must agree with the stroke direction', () => {
  // A rightward-stroke below the distance threshold (60px < 62px open
  // threshold) with negative velocity is contradictory → none
  assert.equal(classify({ dx: 60, dy: 0, velX: -0.8 }), 'none')
})

test('classifySwipe: RTL mirrors the X axis', () => {
  // In RTL a rightward raw stroke is logically leftward → none to open
  assert.equal(classify({ dx: 120, dy: 0 }, true), 'none')
  // In RTL a leftward raw stroke is logically rightward → open
  assert.equal(classify({ dx: -120, dy: 0 }, true), 'open')
  // RTL close: raw leftward closes the drawer (and so does raw rightward,
  // since closing is bidirectional — RTL only mirrors the fling agreement).
  assert.equal(classify({ dx: -100, dy: 0, drawerOpen: true }, true), 'close')
  assert.equal(classify({ dx: 100, dy: 0, drawerOpen: true }, true), 'close')
})

test('classifySwipe: reduced-motion is irrelevant to the decision', () => {
  // The classifier is pure geometry; prefers-reduced-motion only affects
  // CSS animation, which the host transition owns.
  const input = { dx: 130, dy: 0, velX: 0.9 }
  assert.equal(classify(input, false), 'open')
  assert.equal(classify({ ...input, dx: -130, velX: -0.9, drawerOpen: true }, false), 'close')
})

test('slidingVelocity: empty / single-sample returns 0', () => {
  assert.equal(slidingVelocity([], 60, 1000), 0)
  assert.equal(slidingVelocity([{ t: 900, x: 10 }], 60, 1000), 0)
})

test('slidingVelocity: end-segment (tail-slope) instantaneous speed', () => {
  const samples = [
    { t: 800, x: 0 },
    { t: 900, x: 20 },
    { t: 950, x: 30 },
    { t: 980, x: 45 },
  ]
  // Window (1000-60=940..1000): last two in-window samples are t=950 and
  // t=980 → (45-30)/(980-950) = 0.5 — the end-of-stroke slope, not the
  // window average (which would be 0.3125 over 900..980).
  assert.equal(slidingVelocity(samples, 60, 1000), 0.5)
})

test('slidingVelocity: ignores stale samples outside the window', () => {
  const samples = [
    { t: 500, x: 0 },
    { t: 700, x: 300 }, // outside the window → must not drag the speed up
    { t: 950, x: 320 },
    { t: 980, x: 326 },
  ]
  assert.equal(slidingVelocity(samples, 60, 1000), (326 - 320) / (980 - 950))
})

test('slidingVelocity: zero time span returns 0', () => {
  assert.equal(
    slidingVelocity(
      [
        { t: 950, x: 10 },
        { t: 950, x: 20 },
      ],
      60,
      1000,
    ),
    0,
  )
})

// --- followTranslate (B 档 follow mapping, C3 hybrid) ---

test('followTranslate: open stroke drags the drawer out of its slot, clamped', () => {
  const closedTx = -226.7
  // 62px of travel from the slot → 62px revealed
  assert.equal(followTranslate(closedTx, 62, false, false), -164.7)
  // full slot travel reaches 0 (the open anchor)
  assert.equal(followTranslate(closedTx, 226.7, false, false), 0)
  // over-travel clamps at the open anchor
  assert.equal(followTranslate(closedTx, 400, false, false), 0)
  // leftward / zero travel never follows an open stroke
  assert.equal(followTranslate(closedTx, 0, false, false), null)
  assert.equal(followTranslate(closedTx, -5, false, false), null)
})

test('followTranslate: the close slot must be 110% of the OPEN drawer width', () => {
  // 2026-08-29 seventh round: the slot used to come from the CLOSED host —
  // the ~206px nav rail, i.e. -226.7px — while the element being dragged is
  // the ~280px drawer, which parks at -308px. Clamping at the rail's slot
  // froze the drag 81px short of the edge (「半开不开」) and left the release
  // to creep the remainder. startFollow now derives the slot from the open
  // drawer's own width; this pins the arithmetic that made the bug visible.
  const railSlot = -226.7
  const drawerSlot = -308
  // A 280px stroke should still be following at the rail slot (clamped) but
  // reaches the real edge exactly with the correct one.
  assert.equal(followTranslate(railSlot, -280, false, true), -226.7)
  assert.equal(followTranslate(drawerSlot, -280, false, true), -280)
  assert.equal(followTranslate(drawerSlot, -308, false, true), -308)
  assert.equal(followTranslate(drawerSlot, -400, false, true), -308)
})

test('followTranslate: close stroke follows only toward the slot (leftward, LTR)', () => {
  const closedTx = -226.7
  // C3: leftward drag inside the open drawer follows toward the slot
  assert.equal(followTranslate(closedTx, -80, false, true), -80)
  // clamped at the closed slot
  assert.equal(followTranslate(closedTx, -400, false, true), -226.7)
  // rightward-logical = the legacy A 档 close direction: no follow
  assert.equal(followTranslate(closedTx, 40, false, true), null)
  assert.equal(followTranslate(closedTx, 0, false, true), null)
})

test('followTranslate: RTL mirrors both slot direction and gesture axis', () => {
  // RTL drawer slides off the RIGHT edge: closed slot is positive
  const closedTx = 226.7
  // open gesture: physically leftward (raw dx = -50) reveals the drawer
  assert.equal(followTranslate(closedTx, -50, true, false), 176.7)
  assert.equal(followTranslate(closedTx, 50, true, false), null)
  // close gesture: physically rightward (raw dx = +80) follows to the slot
  assert.equal(followTranslate(closedTx, 80, true, true), 80)
  assert.equal(followTranslate(closedTx, -80, true, true), null)
})

test('followTranslate: degenerate zero slot degrades to a constant no-op', () => {
  assert.equal(followTranslate(0, 100, false, false), 0)
  assert.equal(followTranslate(0, -100, false, true), 0)
})

// --- findHorizontalScroller (start-zone yield to native horizontal pans) ---

/** Chain-node factory: parent links are wired in reverse order of args. */
function node(over: Partial<SwipeChainNode>, parent: SwipeChainNode | null = null): SwipeChainNode {
  return {
    parent,
    scrollWidth: 100,
    clientWidth: 100,
    overflowX: 'visible',
    ...over,
  }
}

test('findHorizontalScroller: exact decision table', () => {
  // auto + overflow → hit
  const hit = node({ overflowX: 'auto', scrollWidth: 600, clientWidth: 120 })
  assert.equal(findHorizontalScroller(hit), hit)
  // scroll + overflow → hit
  const hitScroll = node({ overflowX: 'scroll', scrollWidth: 601, clientWidth: 120 })
  assert.equal(findHorizontalScroller(hitScroll), hitScroll)
  // auto but NO overflow (scrollWidth == clientWidth) → miss (cannot pan)
  assert.equal(findHorizontalScroller(node({ overflowX: 'auto', scrollWidth: 120, clientWidth: 120 })), null)
  // overflow hidden/clip/visible → miss even with overflow (clipped: no pan)
  assert.equal(findHorizontalScroller(node({ overflowX: 'hidden', scrollWidth: 600, clientWidth: 120 })), null)
  assert.equal(findHorizontalScroller(node({ overflowX: 'clip', scrollWidth: 600, clientWidth: 120 })), null)
  assert.equal(findHorizontalScroller(node({ overflowX: 'visible', scrollWidth: 600, clientWidth: 120 })), null)
  // subpixel rounding within +1px → miss
  assert.equal(findHorizontalScroller(node({ overflowX: 'auto', scrollWidth: 121, clientWidth: 120 })), null)
  // empty chain → null
  assert.equal(findHorizontalScroller(null), null)
})

test('findHorizontalScroller: innermost matching container wins, walk reaches ancestors', () => {
  // Chain: target(vis) → row(auto, overflow) → page(hidden, overflow).
  // The ROW is the innermost scrollable: a stroke on the row's children
  // belongs to the row's pan, not to any outer clipped box.
  const outer = node({ overflowX: 'hidden', scrollWidth: 900, clientWidth: 390 })
  const row = node({ overflowX: 'auto', scrollWidth: 800, clientWidth: 300 }, outer)
  const target = node({}, row)
  assert.equal(findHorizontalScroller(target), row)
  // Ancestor-only match: target itself is not a scroller but the parent is.
  const ancestorOnly = node({ overflowX: 'auto', scrollWidth: 500, clientWidth: 300 })
  const leaf = node({}, ancestorOnly)
  assert.equal(findHorizontalScroller(leaf), ancestorOnly)
  // No match anywhere up the chain → null (stroke stays with the gesture).
  const plain = node({}, node({}, node({})))
  assert.equal(findHorizontalScroller(plain), null)
})

// --- gesture-guard ---

/**
 * Lightweight fake element chain: the guard only reads `parentElement`
 * (walking the ancestor chain) and uses EventTarget identity, so a minimal
 * stub is enough — no DOM needed in node:test.
 */
interface FakeEl {
  parentElement: FakeEl | null
}
function makeChain(): { child: FakeEl; parent: FakeEl; root: FakeEl } {
  const root: FakeEl = { parentElement: null }
  const parent: FakeEl = { parentElement: root }
  const child: FakeEl = { parentElement: parent }
  return { child, parent, root }
}

test('gesture-guard: mark → consume → expires', () => {
  const { child } = makeChain()
  markGestureConsumed(child, 5)
  assert.equal(consumeIfGestured({ target: child }), true, 'live mark consumes')
  // Wait for expiry (performance.now is monotonic).
  const t0 = performance.now()
  while (performance.now() - t0 < 10) { /* spin */ }
  assert.equal(consumeIfGestured({ target: child }), false, 'expired mark no longer consumes')
})

test('gesture-guard: ancestor-chain coverage with upTo', () => {
  const { child, parent, root } = makeChain()
  // Mark child up to root: child, parent, root all covered.
  markGestureConsumed(child, 100, root)
  assert.equal(consumeIfGestured({ target: child }), true)
  assert.equal(consumeIfGestured({ target: parent }), true)
  assert.equal(consumeIfGestured({ target: root }), true)
})

test('gesture-guard: axis-lock flag yields the host before any consume mark exists (audit S0)', () => {
  // Ordering fact (audit 2026-08-27): the host's document-capture pointerup
  // (onDrawerPointerUp, registered BEFORE the gesture layer's) runs first on
  // the stroke's own release event — markGestureConsumed has not been called
  // yet at that instant, so consumeIfGestured() is still false and the host
  // toggled the drawer before the gesture could classify (double-flip net
  // zero, the "dead gesture" bug). The only race-free yield signal is the
  // axis lock: tryLock writes it during pointermove, strictly before ANY
  // pointerup.
  assert.equal(isStrokeLocked(), false, 'idle: lock clear')
  markStrokeLocked() // what tryLock() does on horizontal dominance
  try {
    const { child } = makeChain()
    assert.equal(consumeIfGestured({ target: child }), false, 'no consume mark yet — the S0 race window')
    // The host's first-line check on the same release event:
    assert.equal(
      isStrokeLocked() || consumeIfGestured({ target: child }),
      true,
      'host yields during a locked stroke even without marks',
    )
  } finally {
    clearStrokeLocked() // what reset() does at stroke end
  }
  assert.equal(isStrokeLocked(), false, 'reset clears the lock')
})

test('gesture-guard: mark chain covers the synthetic click ancestor target (upTo)', () => {
  // After a stroke the browser dispatches a synthetic click whose target is
  // the release point or an ancestor of it (e.g. the row root). Production
  // marks up to the DRAWER; this test pins the chain invariant with a
  // root-anchored stub.
  const { child, parent, root } = makeChain()
  markGestureConsumed(child, 100, root)
  assert.equal(consumeIfGestured({ target: parent }), true)
})

test('gesture-guard: non-gesture events pass through', () => {
  const { child } = makeChain()
  assert.equal(consumeIfGestured({ target: child }), false)
})

// --- followOpenTransform (open-direction follow, percentage baseline) ---

test('followOpenTransform: rightward travel walks the drawer out of the -101% base', () => {
  // The baseline stays symbolic: the element is the ~206px rail when the
  // stroke arms and the ~280px drawer a frame later, so a px baseline would
  // mis-place the wider subtree by its width delta. The base is 101%, NOT
  // the host's -110% closed slot: from -110% the first 28px of travel stay
  // hidden behind the slot overshoot (2026-08-29 eighth round, user report
  // 「刚开始会卡一下，之后才会拖出来」), and even 102% left only 2.4px at the
  // 8px arm (ninth round, 「最开始有真空期」). 101% keeps a subpixel-safe
  // margin while putting ~5px of edge on screen at the arm itself.
  assert.equal(
    followOpenTransform(40, false),
    'translateX(min(0px, calc(-101% + 40px)))',
  )
  // min() clamps the open end: overshoot cannot drag past the resting spot.
  assert.equal(
    followOpenTransform(4000, false),
    'translateX(min(0px, calc(-101% + 4000px)))',
  )
})

test('followOpenTransform: no follow for non-positive logical travel', () => {
  assert.equal(followOpenTransform(0, false), null)
  assert.equal(followOpenTransform(-30, false), null)
})

test('followOpenTransform: RTL mirrors both the axis and the slot sign', () => {
  // RTL drawer parks at +110% when closed; the follow base mirrors at 101%.
  assert.equal(
    followOpenTransform(-40, true),
    'translateX(max(0px, calc(101% - 40px)))',
  )
  assert.equal(followOpenTransform(40, true), null)
})

test('selectionOwnsStroke: a live non-collapsed selection owns the stroke (#43)', () => {
  const g = globalThis as { window?: unknown }
  const originalWindow = g.window
  const setSelection = (sel: { isCollapsed: boolean } | null): void => {
    g.window = { getSelection: () => sel }
  }
  try {
    // Handle drag: the selection already exists when the finger goes down.
    setSelection({ isCollapsed: false })
    assert.equal(selectionOwnsStroke(), true)
    // No live selection (or a caret): the swipe layer stays armed.
    setSelection({ isCollapsed: true })
    assert.equal(selectionOwnsStroke(), false)
    setSelection(null)
    assert.equal(selectionOwnsStroke(), false)
  } finally {
    g.window = originalWindow
  }
})

test('selectionOwnsStroke: feature-detected false without a DOM window', () => {
  const g = globalThis as { window?: unknown }
  const originalWindow = g.window
  delete g.window
  try {
    assert.equal(selectionOwnsStroke(), false)
  } finally {
    g.window = originalWindow
  }
})

test('selectionOwnsStroke: a focused text control owns the stroke via selectionStart/End (#44)', () => {
  const g = globalThis as { window?: unknown; document?: unknown }
  const originalWindow = g.window
  const originalDocument = g.document
  // The document selection stays COLLAPSED for the whole stroke while a
  // composer selection is live — measured on a real iPad (#44).
  g.window = { getSelection: () => ({ isCollapsed: true }) }
  const setActive = (active: unknown): void => {
    g.document = { activeElement: active }
  }
  try {
    // Composer handle drag: the textarea reports the live range.
    setActive({ tagName: 'TEXTAREA', selectionStart: 0, selectionEnd: 20 })
    assert.equal(selectionOwnsStroke(), true)
    // <input> is covered by the same element-level model.
    setActive({ tagName: 'INPUT', selectionStart: 2, selectionEnd: 5 })
    assert.equal(selectionOwnsStroke(), true)
    // A caret (collapsed range) inside a focused field is NOT a selection:
    // the swipe layer must stay armed, or the drawer would become
    // unreachable whenever the composer holds focus.
    setActive({ tagName: 'TEXTAREA', selectionStart: 3, selectionEnd: 3 })
    assert.equal(selectionOwnsStroke(), false)
    // Input types without a text selection report null (measured in
    // Chromium: number / email / checkbox).
    setActive({ tagName: 'INPUT', selectionStart: null, selectionEnd: null })
    assert.equal(selectionOwnsStroke(), false)
    // Older engines throw InvalidStateError instead of reporting null; the
    // predicate must not let that escape into a pointer handler.
    setActive({
      tagName: 'INPUT',
      get selectionStart(): number {
        throw new Error('InvalidStateError')
      },
      selectionEnd: null,
    })
    assert.equal(selectionOwnsStroke(), false)
    // Non-field focus (a button, the body) is never a selection owner.
    setActive({ tagName: 'BUTTON', selectionStart: 0, selectionEnd: 9 })
    assert.equal(selectionOwnsStroke(), false)
    setActive(null)
    assert.equal(selectionOwnsStroke(), false)
  } finally {
    g.window = originalWindow
    if (originalDocument === undefined) delete g.document
    else g.document = originalDocument
  }
})

test('selectionOwnsStroke: the document selection still wins with no focused field (#43 regression)', () => {
  const g = globalThis as { window?: unknown; document?: unknown }
  const originalWindow = g.window
  const originalDocument = g.document
  g.window = { getSelection: () => ({ isCollapsed: false }) }
  g.document = { activeElement: null }
  try {
    assert.equal(selectionOwnsStroke(), true)
  } finally {
    g.window = originalWindow
    if (originalDocument === undefined) delete g.document
    else g.document = originalDocument
  }
})

// --- Files gesture pure functions (spec 2026-09-13-files-swipe-gesture-design.md) ---

const FILES_BASE = {
  distanceRatio: FILES_DISTANCE_RATIO,
  velocity: FILES_VELOCITY,
  lockPx: LOCK_PX,
  viewportWidthPx: 390,
  drawerCloseDistanceRatio: CLOSE_DISTANCE_RATIO,
}

function filesClassify(
  over: Partial<Parameters<typeof classifyFilesSwipe>[0] & Parameters<typeof classifyFilesSwipe>[1]>,
  rtl = false,
): 'open' | 'close' | 'files' | 'none' {
  const t = {
    ...FILES_BASE,
    panelOpen: false,
    drawerOpen: false,
    ...(over as { panelOpen?: boolean; drawerOpen?: boolean }),
  }
  const m = {
    dx: 0,
    dy: 0,
    velX: 0,
    ...(over as { dx?: number; dy?: number; velX?: number }),
  }
  return classifyFilesSwipe(t, m, rtl)
}

test('classifyFilesSwipe: lock slop + axis dominance', () => {
  assert.equal(filesClassify({ dx: 7, dy: 0 }), 'none')
  assert.equal(filesClassify({ dx: -7, dy: 0 }), 'none')
  assert.equal(filesClassify({ dx: -8, velX: -0.7 }), 'none')
  assert.equal(filesClassify({ dx: 10, dy: 10 }), 'none')
})

test('classifyFilesSwipe: both closed — leftward opens files, rightward is none', () => {
  assert.equal(filesClassify({ dx: -9, velX: -0.44 }), 'none')
  assert.equal(filesClassify({ dx: -9, velX: -0.45 }), 'files')
  assert.equal(filesClassify({ dx: -62, dy: 0 }), 'none')
  assert.equal(filesClassify({ dx: -63, dy: 0 }), 'files') // 63/390 = 0.1615 ≥ 0.16
  assert.equal(filesClassify({ dx: -50, dy: 0, velX: -0.7 }), 'files') // short fast fling
  assert.equal(filesClassify({ dx: -100, dy: 0, velX: -0.1 }), 'files') // slow long drag
  assert.equal(filesClassify({ dx: -30, dy: 0, velX: -0.2 }), 'none') // too short + too slow
  assert.equal(filesClassify({ dx: 120, dy: 0 }), 'none') // rightward, everything closed
})

test('classifyFilesSwipe: panel open — rightward closes it, leftward NEVER collapses (左滑永不收起)', () => {
  assert.equal(filesClassify({ dx: 63, dy: 0, panelOpen: true }), 'files')
  assert.equal(filesClassify({ dx: 40, dy: 0, velX: 0.7, panelOpen: true }), 'files')
  assert.equal(filesClassify({ dx: -120, dy: 0, panelOpen: true }), 'none')
  assert.equal(filesClassify({ dx: 40, dy: 0, velX: -0.7, panelOpen: true }), 'none') // velocity contradicts direction
})

test('classifyFilesSwipe: drawer open — rightward routes to the animated drawer close, leftward is none (2026-09-13 narrowing)', () => {
  assert.equal(filesClassify({ dx: 51, dy: 0, drawerOpen: true }), 'close')
  assert.equal(filesClassify({ dx: 40, dy: 0, velX: 0.7, drawerOpen: true }), 'close')
  // THE load-bearing narrowing: a leftward stroke beside the open drawer must NOT close it.
  assert.equal(filesClassify({ dx: -120, dy: 0, drawerOpen: true }), 'none')
  assert.equal(filesClassify({ dx: -40, dy: 0, velX: -0.7, drawerOpen: true }), 'none')
})

test('classifyFilesSwipe: drawer open — the rightward close obeys the drawer close gates (no jitter close)', () => {
  assert.equal(filesClassify({ dx: 9, dy: 0, drawerOpen: true }), 'none')
  assert.equal(filesClassify({ dx: 40, dy: 0, drawerOpen: true }), 'none')
  assert.equal(filesClassify({ dx: 50, dy: 0, velX: 0, drawerOpen: true }), 'none')
  assert.equal(filesClassify({ dx: 51, dy: 0, velX: 0, drawerOpen: true }), 'close')
  assert.equal(filesClassify({ dx: 9, dy: 0, velX: 0.7, drawerOpen: true }), 'close')
  assert.equal(filesClassify({ dx: 9, dy: 0, velX: -0.7, drawerOpen: true }), 'none') // fling against the stroke
  assert.equal(filesClassify({ dx: 0, dy: 0, velX: 0.7, drawerOpen: true }), 'none') // a fling alone needs the axis lock
})

test('the two classifiers agree on rightward drawer close by distance and velocity', () => {
  for (const [dx, velX] of [
    [9, 0], [20, 0], [40, 0.2], [50, 0.44], [51, 0],
    [70, 0], [120, 0], [9, 0.44], [9, 0.45], [9, 0.46], [9, 0.7], [40, 0.7], [60, -0.7],
  ] as const) {
    const drawer = classify({ dx, dy: 0, velX, drawerOpen: true })
    // The files family's drawer cell only speaks 'close' | 'none'.
    const files = filesClassify({ dx, dy: 0, velX, drawerOpen: true })
    assert.equal(files === 'close', drawer === 'close', `dx=${dx} velX=${velX}: drawer=${drawer} files=${files}`)
    assert.notEqual(files, 'files', `dx=${dx} velX=${velX}: the drawer-open cell must never toggle the panel`)
  }
})

test('classifyFilesSwipe: both open — the visible top (drawer) owns the close', () => {
  assert.equal(filesClassify({ dx: 120, dy: 0, panelOpen: true, drawerOpen: true }), 'close')
  assert.equal(filesClassify({ dx: -120, dy: 0, panelOpen: true, drawerOpen: true }), 'none')
})

test('classifyFilesSwipe: RTL mirrors the directions', () => {
  assert.equal(filesClassify({ dx: 63, dy: 0 }, true), 'files') // raw +63 = leftward-logical
  assert.equal(filesClassify({ dx: 40, dy: 0, velX: 0.7 }, true), 'files') // rtl leftward fling
  assert.equal(filesClassify({ dx: -63, dy: 0, panelOpen: true }, true), 'files') // raw -63 = rightward-logical
  assert.equal(filesClassify({ dx: -63, dy: 0, drawerOpen: true }, true), 'close')
  assert.equal(filesClassify({ dx: -120, dy: 0 }, true), 'none') // rtl rightward, everything closed
})

test('openStateStartMode: an OPEN drawer owns every stroke on screen', () => {
  // Owner's rule (2026-09-17), widened to the whole viewport by issue #268:
  // while the drawer is up, a leftward drag anywhere closes it.
  assert.equal(openStateStartMode(true, false), 'drawer', 'drawer alone')
  // The drawer's column paints above the files panel, so a drawer that sits on
  // top of an open panel still owns the stroke (else its ~28% beside the body
  // would stop closing it).
  assert.equal(openStateStartMode(true, true), 'drawer', 'drawer on top of the panel')
})

test('openStateStartMode: an OPEN files panel owns the stroke wherever it starts', () => {
  // issue #268: the panel is full-screen, so it has to be closable from either
  // half. Routing it to the drawer family on the left half sent the stroke to
  // classifySwipe's closed-drawer cell, which answers 'none' to a leftward drag
  // — the panel opened but could not be swiped shut. The family must stay
  // `files` so classifyFilesSwipe judges it (rightward close, leftward inert).
  assert.equal(openStateStartMode(false, true), 'files')
})

test('closedStateStrokeMode: direction picks the family, anywhere on screen', () => {
  // issue #268: the closed state no longer splits the viewport into two
  // geometric zones. The direction each classifier already enforces becomes
  // the only gate, so a stroke may start at ANY x.
  assert.equal(closedStateStrokeMode(true), 'drawer', 'rightward opens the drawer')
  assert.equal(closedStateStrokeMode(false), 'files', 'leftward opens the files panel')
})

test('closedStateStrokeMode: each family then refuses the direction it does not own', () => {
  // Route the axis-lock decision through the classifier it hands the stroke to:
  // the routing must never produce a verdict the family itself forbids.
  const right = { dx: 120, dy: 0, velX: 0.6 }
  const left = { dx: -120, dy: 0, velX: -0.6 }
  assert.equal(closedStateStrokeMode(true), 'drawer')
  assert.equal(classify(right), 'open')
  assert.equal(closedStateStrokeMode(false), 'files')
  assert.equal(filesClassify(left), 'files')
  // …and the directions the routing did NOT pick are refused by the family, so
  // a stale marker cannot turn the same stroke into a toggle.
  assert.equal(classify(left), 'none')
  assert.equal(filesClassify(right), 'none')
})

test('openArmReady: an OPEN stroke arms only on horizontal-dominant travel (issue #297)', () => {
  // Arming flips the host state on the spot, so a scroll flick whose first 8px
  // happened to be horizontal-dominant popped the drawer out and then animated
  // it back. Distance alone is not enough: the sample must still be at least
  // 1.2x more horizontal than vertical.
  assert.equal(openArmReady(7, 0), false, 'sub-arm travel never arms')
  assert.equal(openArmReady(8, 0), true, 'a clean 8px rightward travel still arms at the lock')
  assert.equal(openArmReady(60, 4), true, 'a real horizontal swipe is unaffected')
  // A 45° diagonal at 8px passes tryLock (|dx| > |dy|) but must NOT arm.
  assert.equal(openArmReady(8, 7), false, 'a diagonal scroll flick must not arm')
  assert.equal(openArmReady(11, 10), false, '1.2x ratio: 11 < 10 * 1.2')
  assert.equal(openArmReady(12, 10), true, '12 >= 10 * 1.2 — dominance reached (inclusive boundary)')
  // Sign is not this predicate's business (classifySwipe owns direction): the
  // caller passes rightward-logical travel, and a leftward stroke is refused
  // by the arm threshold itself.
  assert.equal(openArmReady(-40, 0), false, 'leftward travel never arms the open follow')
})

test('endStroke: a release with no element target still settles the inline follow pair', () => {
  // issue #297 ②: the bare `return` here left a close-follow stroke frozen
  // between its slots with the host marker still open — the dim and the
  // full-screen hit layer stayed armed and the page read as unusable. Every
  // exit must either hand the pair to the pending commit or release it.
  const src = readFileSync(new URL('../src/client/effects/sidebar-swipe.ts', import.meta.url), 'utf8')
  const body = src.slice(src.indexOf('function endStroke('), src.indexOf('function markStrokeConsumed('))
  const guard = body.indexOf('if (!(event.target instanceof Element)) {')
  assert.ok(guard > -1, 'the non-element release must be handled, not skipped')
  const branch = body.slice(guard, body.indexOf('return', guard))
  assert.match(branch, /verdict === 'close'\) commitFollowClose\(ctx\)/)
  assert.match(branch, /else releaseFollowStyles\(\)/)
  // `guard` matching the `{`-block form already fails if the branch regresses
  // to a bare `return`; no separate (always-true) negative assertion needed.
})

test('a new pointer epoch heals a leaked follow pair (issue #297 ②)', () => {
  // Belt for the class, not one path: a fresh pointerdown proves no stroke and
  // no commit is live, so any inline pair still on the drawer is a leak. The
  // heal must be guarded by both facts, or it would fight an in-flight stroke.
  const src = readFileSync(new URL('../src/client/effects/sidebar-swipe.ts', import.meta.url), 'utf8')
  const heal = src.slice(src.indexOf('function clearStaleFollowStyles('), src.indexOf('/** Keep the drawer mounted'))
  assert.match(heal, /if \(state\.tracking \|\| state\.pendingCommit !== null\) return/)
  assert.match(heal, /removeProperty\('transition'\)/)
  assert.match(heal, /removeProperty\('transform'\)/)
  const epoch = src.slice(src.indexOf('const onPointerDown = (event: PointerEvent): void => {'))
  assert.match(epoch.slice(0, 900), /clearStaleFollowStyles\(\)/, 'the heal must run on every new pointer epoch')
})

test('the close commit snapshots a finger-written start pose style-only, never by forcing layout', () => {
  // P0-2 (2026-12-18): click/Escape/backdrop closes start from the stylesheet's
  // open pose (no inline transform) and must do no synchronous work at all —
  // measured 105ms of `onDrawerClick` on a 3.5k-node session when the old code
  // forced a reflow. A finger-written inline pose still has to become the
  // transition's before-change style; `getComputedStyle(el).transform` forces
  // style (not layout) and runs only in that branch. Phone follow-close is
  // snapshotted inside `followEngaged.release('commit')` instead.
  const src = readFileSync(new URL('../src/client/effects/sidebar-swipe.ts', import.meta.url), 'utf8')
  const body = src.slice(src.indexOf('function commitWithAnimation('), src.indexOf('function commitFollowClose('))
  const code = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(code, /getBoundingClientRect/, 'no forced synchronous layout in the close commit')
  assert.match(code, /if \(el\.style\.getPropertyValue\('transform'\) !== ''\) void getComputedStyle\(el\)\.transform/)
  assert.doesNotMatch(code, /\n  void getComputedStyle\(el\)/, 'the style-only snapshot stays guarded by the inline-start check')
  assert.match(code, /followEngaged\.release\('commit'\)/, 'phone follow-close snapshots inside drawer-motion')
})

test('phone follow revert paints the finger pose for two frames instead of forcing layout', () => {
  // P0-2 (2026-12-18): drawer-motion.release() used to call
  // frame.getBoundingClientRect() so the just-written finger pose became the
  // stylesheet transition's before-change style. `revert` now keeps the inline
  // poses through a double-rAF paint barrier and then clears them; the deferred
  // clear backs off if a newer writer moved a box in the meantime.
  const source = readFileSync(new URL('../src/client/effects/drawer-motion.ts', import.meta.url), 'utf8')
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(code, /getBoundingClientRect/, 'drawer-motion must never force layout')
  assert.match(code, /release\(mode: FollowReleaseMode = 'cleanup'\)/)
  const g = globalThis as { document?: unknown; HTMLElement?: unknown; requestAnimationFrame?: unknown }
  const prevDoc = g.document
  const prevEl = g.HTMLElement
  const prevRaf = g.requestAnimationFrame
  class StubElement {}
  g.HTMLElement = StubElement
  const makeStyle = () => {
    const values = new Map<string, string>()
    const style = {
      values,
      setProperty(key: string, value: string) { values.set(key, value) },
      removeProperty(key: string) { values.delete(key) },
      getPropertyValue(key: string) { return values.get(key) ?? '' },
    }
    Object.defineProperty(style, 'transform', {
      get() { return values.get('transform') ?? '' },
      set(v: string) { values.set('transform', v) },
    })
    return style
  }
  const frames: Array<() => void> = []
  g.requestAnimationFrame = (cb: () => void) => { frames.push(cb); return frames.length }
  const centerStyle = makeStyle()
  const center = { style: centerStyle, dataset: {} as Record<string, string> }
  const frame = {
    isConnected: false,
    style: makeStyle(),
    dataset: {} as Record<string, string>,
    getAttribute: () => null,
    querySelector: (selector: string) => selector.includes('_centerCol') ? center : null,
  }
  g.document = {
    querySelector: (selector: string) =>
      selector.includes('data-mobile-nav="frame"') ? frame : null,
  }
  try {
    const follow = beginPhoneDrawerFollow(frame as never, 1, false)
    follow.move(0.5)
    assert.match(centerStyle.getPropertyValue('transform'), /translate3d\(/)
    follow.release('revert')
    assert.match(centerStyle.getPropertyValue('transform'), /translate3d\(/, 'pose is kept through the paint barrier')
    assert.ok(frames.length >= 1, 'a rAF barrier is armed')
    frames.shift()!()
    assert.match(centerStyle.getPropertyValue('transform'), /translate3d\(/, 'still kept before the second frame')
    frames.shift()!()
    assert.equal(centerStyle.getPropertyValue('transform'), '', 'cleared after the paint barrier')
    // A newer follow instance that starts before the old barrier elapses
    // advances the epoch so the stale barrier never strips its live transform.
    const older = beginPhoneDrawerFollow(frame as never, 1, false)
    older.move(0.5)
    older.release('revert')
    const newer = beginPhoneDrawerFollow(frame as never, 1, false)
    newer.move(0.8)
    const liveTransform = centerStyle.getPropertyValue('transform')
    assert.match(liveTransform, /^translate3d\(/)
    frames.splice(0).forEach((cb) => cb())
    frames.splice(0).forEach((cb) => cb())
    assert.equal(centerStyle.getPropertyValue('transform'), liveTransform, 'old barrier must not clear a newer follow pose')
  } finally {
    if (prevDoc === undefined) delete g.document
    else g.document = prevDoc
    if (prevEl === undefined) delete g.HTMLElement
    else g.HTMLElement = prevEl
    if (prevRaf === undefined) delete g.requestAnimationFrame
    else g.requestAnimationFrame = prevRaf
  }
})

test('a repeat close inside the commit window is claimed, not force-settled', () => {
  // 320ms 窗口内第二次关闭（连按两次 Escape / 点两次 backdrop）不得先
  // finishPendingCommit 翻宿主态、再对已关闭的抽屉继续动画 —— 那会把
  // 「晚提交」契约破坏成两次 toggle。同向意图必须由在飞的提交认领。
  const src = readFileSync(new URL('../src/client/effects/sidebar-swipe.ts', import.meta.url), 'utf8')
  const body = src.slice(src.indexOf('function commitWithAnimation('), src.indexOf('function commitFollowClose('))
  const claim = body.indexOf('inFlight.target === targetTx')
  const settle = body.indexOf('finishPendingCommit()')
  assert.ok(claim > -1, 'must recognise a same-intent in-flight commit')
  assert.ok(settle > -1 && claim < settle, 'the claim has to run before any force-settle')
  assert.match(src, /type PendingCommit = \{\s*el: HTMLElement\s*ctx: ClientContext\s*timer: number\s*target: string/m)
  // Word boundary, not prefix: without it a branch rewritten to `targetTx2`
  // still counted and the assertion kept its 2.
  assert.equal((src.match(/\btarget: targetTx\b/g) ?? []).length, 2, 'both commit branches must record their target')
})

test('takeoverActive: generic [data-conversation-composer-overlay] yields edge swipes and restores on exit', () => {
  const g = globalThis as { document?: unknown }
  const prevDoc = g.document
  let attrs = new Set<string>()
  let hasOverlay = false
  g.document = {
    documentElement: { hasAttribute: (name: string) => attrs.has(name) },
    querySelector: (selector: string) =>
      selector === '[data-conversation-composer-overlay]' && hasOverlay ? {} : null,
  }
  try {
    assert.equal(takeoverActive(), false, 'idle: swipes remain armed')
    hasOverlay = true
    assert.equal(takeoverActive(), true, 'overlay mounted: edge swipes yield')
    hasOverlay = false
    assert.equal(takeoverActive(), false, 'overlay removed: edge swipes resume')
    attrs.add('data-dsh-taskboard-active')
    assert.equal(takeoverActive(), true, 'taskboard takeover still yields')
    attrs = new Set(['data-dsh-ssh-active'])
    assert.equal(takeoverActive(), true, 'ssh takeover still yields')
  } finally {
    g.document = prevDoc
  }
})

// #249: the panel-state read must be the host's own marker. The 0.1.5-era
// geometry probe (rect.left < innerWidth) is permanently true on 0.2.x — the
// closed panel is a viewport-wide box that hides its CHILDREN (measured
// 2026-10-29 at 390x844: closed rect [0,0,390,844], no marker; open the same
// rect WITH the marker). Live consequence: the documented right-edge LEFTWARD
// open never fired, while an undocumented rightward stroke opened the panel.
const withPanel = (panel: unknown, run: () => void) => {
  const previous = (globalThis as { document?: unknown }).document
  ;(globalThis as { document?: unknown }).document = { querySelector: () => panel }
  try {
    run()
  } finally {
    ;(globalThis as { document?: unknown }).document = previous
  }
}

test('filesPanelOpen: no panel in the DOM reads closed', () => {
  withPanel(null, () => assert.equal(filesPanelOpen(), false))
})

test('filesPanelOpen: a mounted but closed panel reads closed (the #249 regression)', () => {
  withPanel({ hasAttribute: (name: string) => name !== 'data-sidebar-right-open' }, () => {
    assert.equal(filesPanelOpen(), false)
  })
})

test('filesPanelOpen: the open marker is the only true signal', () => {
  withPanel({ hasAttribute: (name: string) => name === 'data-sidebar-right-open' }, () => {
    assert.equal(filesPanelOpen(), true)
  })
})

test('findFloatingWidget: a named floating root wins before the frame exclusion', () => {
  const widget = { id: 'float' }
  const target = {
    closest: (selector: string) =>
      selector === '[data-dockkit-host="float"]' ? widget : selector === '[data-mobile-nav="frame"]' ? { id: 'frame' } : null,
  } as unknown as Element
  assert.equal(findFloatingWidget(target), widget)
})

test('findFloatingWidget: a plain frame descendant still yields nothing', () => {
  const target = {
    closest: (selector: string) => (selector === '[data-mobile-nav="frame"]' ? { id: 'frame' } : null),
  } as unknown as Element
  assert.equal(findFloatingWidget(target), null)
})

// #267①: host 0.2.2 renders the sidebar ITSELF as role=dialog + aria-modal when
// the drawer is expanded (dsh-client-ui-sidebar; 0.1.0-rc.6 emits none at all),
// living INSIDE the `_sidebarCol` column getDrawer() returns. A bare
// `[aria-modal="true"]` probe therefore reads "a modal is up" for as long as the
// drawer is open, and the gesture yielded to its own drawer: measured at
// 390x844 the stroke was sprung back mid-swipe (x -296 -> -308).
//
// getDrawer() walks getFrame() -> `[class*="_sidebarCol"]` and type-checks with
// `instanceof HTMLElement`, so the stub supplies both the frame lookup and a
// stand-in constructor; `contains` is the only node method the predicate uses.
const withDrawerAndModals = (modals: unknown[], drawer: unknown, run: () => void) => {
  const g = globalThis as { document?: unknown; HTMLElement?: unknown }
  const previousDocument = g.document
  const previousElement = g.HTMLElement
  const frame = { querySelector: () => drawer }
  class StubElement {}
  if (drawer !== null) Object.setPrototypeOf(drawer, StubElement.prototype)
  g.HTMLElement = StubElement
  g.document = {
    querySelector: (selector: string) =>
      selector === '[data-mobile-nav="frame"]' ? frame : null,
    querySelectorAll: () => modals,
  }
  try {
    run()
  } finally {
    g.document = previousDocument
    g.HTMLElement = previousElement
  }
}

test('foreignModalOpen: the drawer\'s own dialog is not a foreign modal (#267①)', () => {
  const drawerChild = { id: 'sidebar-root' }
  const drawer = { contains: (node: unknown) => node === drawerChild }
  withDrawerAndModals([drawerChild], drawer, () => {
    assert.equal(foreignModalOpen(), false, 'a drawer that marks itself aria-modal must not block its own gestures')
  })
})

test('foreignModalOpen: a sheet opened on top of the expanded drawer still wins', () => {
  // Document order puts the drawer's own dialog FIRST ("sidebar", then
  // "settings"), so a single querySelector answered "inside the drawer" and
  // missed the sheet sitting on top of it.
  const drawerChild = { id: 'sidebar-root' }
  const sheet = { id: 'settings-panel' }
  const drawer = { contains: (node: unknown) => node === drawerChild }
  withDrawerAndModals([drawerChild, sheet], drawer, () => {
    assert.equal(foreignModalOpen(), true, 'every match must be checked, not just the first')
  })
})

test('foreignModalOpen: no modal at all reads closed', () => {
  withDrawerAndModals([], { contains: () => false }, () => {
    assert.equal(foreignModalOpen(), false)
  })
})

test('foreignModalOpen: without a resolvable drawer any modal counts as foreign', () => {
  withDrawerAndModals([{ id: 'whatever' }], null, () => {
    assert.equal(foreignModalOpen(), true)
  })
})
