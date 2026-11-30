import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Spec 2026-11-28-mobile-drawer-visual-hierarchy-design. Three visual
// requirements and three performance red lines; every assertion below fails if
// the mechanism drifts back to the shape the spec forbids.
//
// The load-bearing decision this file pins: the veil is painted by the SAME
// frame ::after that base.css.ts already owns (a full-screen element that only
// animates opacity with fixed geometry — the 2026-11-08 device-flash fix), NOT
// by an opacity on the conversation subtree. Animating an ancestor's opacity
// repaints the whole tree, which is exactly the dropped-frame root cause the
// spec's performance section forbids reintroducing.
const layout = await readFile(new URL('../src/client/styles/layout.css.ts', import.meta.url), 'utf8')
const rightMarker = await readFile(new URL('../src/client/effects/right-drawer-marker.ts', import.meta.url), 'utf8')

/** The phone tier block, extracted by its own media query. */
const phone = (): string => {
  const start = layout.indexOf('@media (width < 768px) and (pointer: coarse) {')
  assert.notEqual(start, -1, 'phone tier block exists')
  // Brace-match so a nested @media (prefers-reduced-motion) inside the block
  // cannot truncate the slice.
  let depth = 0
  for (let i = layout.indexOf('{', start); i < layout.length; i += 1) {
    if (layout[i] === '{') depth += 1
    else if (layout[i] === '}') {
      depth -= 1
      if (depth === 0) return layout.slice(start, i + 1)
    }
  }
  assert.fail('phone tier block is balanced')
}

test('the black scrim is gone and the veil rides the existing dim mask', () => {
  const block = phone()
  // The veil replaces the dark scrim on the frame's own ::after. `[^{]*` and
  // not a literal `{`: the rule carries a selector list (dim + closing arms).
  assert.match(block,
    /html \[data-mobile-nav="frame"\]\[data-mobile-nav-dim="1"\]::after[^{]*\{[^}]*background: var\(--mobile-drawer-veil\);/,
    '蒙版必须改成浅色通透的 --mobile-drawer-veil')
  // Both themes carry their own veil value: a white scrim over a dark
  // conversation reads as glare, so the dark theme must not inherit it.
  assert.match(block, /--mobile-drawer-veil: rgba\(255, 255, 255,/, '浅色主题有自己的蒙版取值')
  assert.match(block,
    /body\[data-ds-dark-theme\] \[data-mobile-nav="frame"\] \{[^}]*--mobile-drawer-veil: rgba\(12, 12, 14,/,
    '深色主题必须另配蒙版取值，不能白罩压黑底')
})

test('opening or closing does not change frame-wide inherited progress', () => {
  assert.doesNotMatch(phone(), /^\s*--mobile-drawer-(?:progress|amount|x):/m,
    'drawer state must not propagate through inherited custom properties')
})

test('the veil follows the left drawer and fades before its late close commit', () => {
  const block = phone()
  // `[^{]*` because the zero-opacity rule now carries a selector list.
  assert.match(block, /\[data-mobile-nav-dim="1"\]::after[^{]*\{[^}]*opacity: 0;/)
  assert.match(block, /\[data-mobile-nav-dim="1"\]:where\(:not\(\[data-sidebar-collapsed\], \[data-mobile-drawer-closing\]\)\)::after \{[^}]*opacity: 1;/)
})

test('the closing pre-fade keeps the veil background instead of falling back to the scrim', () => {
  // Regression (2026-11-29 band-timing report): closeDrawerAnimated clears the
  // dim marker BEFORE the slide lands, so the ::after lost its veil background
  // and fell back to base.css.ts's black scrim while still fully opaque — every
  // phone close hard-cut white -> black on its first frame. Both arms of the
  // selector list must therefore carry the veil, and neither may raise opacity.
  const block = phone()
  const veilRule = block.match(
    /html \[data-mobile-nav="frame"\]\[data-mobile-nav-dim="1"\]::after[^{]*\{[^}]*\}/,
  )
  assert.ok(veilRule !== null, 'veil rule exists')
  assert.match(veilRule[0], /\[data-mobile-drawer-closing\]::after/,
    '关闭态必须在同一选择器列表里，否则回落到黑色 scrim 硬切')
  assert.match(veilRule[0], /background: var\(--mobile-drawer-veil\);/,
    '关闭态也必须是 veil 背景')
  assert.match(veilRule[0], /opacity: 0;/, '关闭态不得抬 opacity')
})

test('performance red line: no opacity or inherited fade on the conversation', () => {
  const block = phone()
  // The spec's own red line: never write opacity on the main subtree or any of
  // its ancestors. Only the ::after (mask) and the card properties may change.
  const centerRules = block.match(/\[data-mobile-nav="frame"\][^{]*\[class\*="_centerCol"\][^{]*\{[^}]*\}/g) ?? []
  assert.ok(centerRules.length > 0, 'center column rules exist in the phone tier')
  for (const rule of centerRules) {
    assert.doesNotMatch(rule, /(^|[\s;{])opacity\s*:/, '主会话不得写 opacity（整树重绘，掉帧根因）')
    assert.doesNotMatch(rule, /filter\s*:/, '主会话不得写 filter（同样触发整树重绘）')
  }
  // The card's own translate/scale/border-radius stay on the composited path.
  assert.match(block,
    /\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\], \[data-mobile-drawer-closing\]\) > \[class\*="_centerCol"\] \{[^}]*transform: translateX\(/,
    '主会话位移仍在 transform 上')
})

test('the drawer is a card: rounded edge plus a shadow toward the session', () => {
  const block = phone()
  assert.match(block,
    /\[data-mobile-nav="frame"\]:where\([^{}]* > \[class\*="_sidebarCol"\] \{[^}]*border-radius: 20px !important;/,
    '抽屉必须做成圆角卡片')
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\] \{[^}]*box-shadow: calc\(var\(--mobile-drawer-side\) \* 10px\) 0 30px var\(--mobile-drawer-cast\)/,
    '抽屉必须朝向会话投出阴影（主次层级的一半）')
  // The inner host surface paints its own fill over the column, so it has to
  // repeat the radius or square corners show through the rounded column.
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\] > \[data-shortcut-modal="sidebar"\] \{[^}]*border-radius: inherit;/,
    '宿主内表面必须继承圆角')
})

test('reduced motion drops the tween, not the state', () => {
  const block = phone()
  assert.match(block,
    /@media \(prefers-reduced-motion: reduce\) \{\s*\[data-mobile-nav="frame"\] \{ --mobile-drawer-duration: 0s; \}/,
    '减少动效下时长归零（状态仍到位）')
})

test('right push pose is driven by a local frame marker, not a whole-tree :has', () => {
  const block = phone()
  // The three derived poses used to key on
  // frame:has([data-sidebar-right-panel][data-sidebar-right-open]:not([hidden],[hidden]*)).
  // On a 10k+ node conversation that relational search dominated the frame cost.
  // A mutation-synced local marker carries the same signal, so the pose rules
  // become constant-time attribute matches.
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\]\[data-mobile-nav-right-open\]:not\(\[data-mobile-drawer-closing\]\) > \[class\*="_centerCol"\] \{[^}]*transform: translateX\(/,
    'center push must key on the local right-open marker')
  assert.match(block,
    /\[data-mobile-nav="frame"\][^{]*\[data-mobile-nav-right-open\][^{]*> \[data-mobile-nav="hit"\] \{[^}]*pointer-events: auto/,
    'hit activation must key on the local right-open marker')
  // Nothing in the phone push block may still carry the relational form.
  assert.doesNotMatch(block,
    /\[data-mobile-nav="frame"\][^{]*:has\(\[data-sidebar-right-panel="fullscreen"\]\[data-sidebar-right-open\]/,
    'the derived poses must not fall back to a whole-tree :has')
})

test('right marker mirrors the visible host panel in a microtask, not a rAF', () => {
  // The host commits the fullscreen panel and reads getAnimations() in a layout
  // effect BEFORE any MutationObserver microtask. The marker must be synced in
  // that same microtask (not coalesced into a rAF), or the center pose lands a
  // frame late against the dock pose that still keys on the host attribute.
  assert.match(rightMarker, /new MutationObserver\(/)
  // The filter must cover the host's open/presentation/hidden state changes.
  assert.match(rightMarker, /attributeFilter: STATE_ATTRIBUTES/)
  assert.match(rightMarker, /STATE_ATTRIBUTES = \[[^\]]*'data-sidebar-right-open'/)
  assert.doesNotMatch(rightMarker, /requestAnimationFrame/,
    'the marker sync must not be deferred to a rAF')
  assert.match(rightMarker, /:not\(\[hidden\], \[hidden\] \*\)/,
    'must ignore hidden panels like the original frame predicate')
})

test('the card treatment does not clip the portaled settings sheet', () => {
  const block = phone()
  const sidebarRules = block.match(/\[data-mobile-nav="frame"\][^{]*(?:_sidebarCol|data-shortcut-modal="sidebar")[^{]*\{[^}]*\}/g) ?? []
  assert.ok(sidebarRules.length > 0, '抽屉规则存在')
  for (const rule of sidebarRules) {
    // overflow clipping here would re-create the documented 102px drift: the
    // settings sheet is portaled INTO this subtree as a fixed overlay.
    assert.doesNotMatch(rule, /overflow(-[xy])?\s*:\s*(hidden|clip)/, '不得裁切抽屉子树（设置弹层会漂移 102px）')
  }
})
