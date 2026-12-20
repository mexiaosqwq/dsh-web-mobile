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

test('the black scrim is gone and the veil is painted in every state', () => {
  const block = phone()
  // 2026-12-20: the veil background must not be tied to the dim marker. A
  // conversation switch can mount the frame/::after while the marker is off;
  // inheriting base.css.ts's black scrim paints a grey flash. The rule is now
  // unconditional for the frame pseudo-element.
  assert.match(block,
    /html \[data-mobile-nav="frame"\]::after \{[^}]*background: var\(--mobile-drawer-veil\);/,
    'frame ::after 必须在所有状态都画 veil，不能只在 dim=1 时画')
  assert.doesNotMatch(block,
    /\[data-mobile-nav-dim="1"\]::after[^{]*\{[^}]*background: var\(--mobile-drawer-veil\);/,
    'veil 背景不得再绑在 dim 标记上（切对话会闪灰）')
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

test('the closing pre-fade never falls back to the black scrim', () => {
  // The old failure (2026-11-29): every close cleared the dim marker before the
  // slide landed, so the ::after fell back to base.css.ts's black scrim while
  // still opaque. The veil is now painted unconditionally on the frame ::after;
  // the dim/closing arms only pin opacity at 0.
  const block = phone()
  const veilRule = block.match(
    /html \[data-mobile-nav="frame"\]::after \{[^}]*background: var\(--mobile-drawer-veil\);[^}]*\}/,
  )
  assert.ok(veilRule !== null, 'unconditional frame ::after veil rule exists')
  const closeRule = block.match(
    /html \[data-mobile-nav="frame"\]\[data-mobile-nav-dim="1"\]::after,[\s\S]*?\{[^}]*\}/,
  )
  assert.ok(closeRule !== null, 'dim/closing opacity rule exists')
  assert.match(closeRule[0], /\[data-mobile-drawer-closing\]::after/, '关闭态仍在 selector list 里')
  assert.match(closeRule[0], /opacity: 0;/, '关闭态不得抬 opacity')
  assert.doesNotMatch(closeRule[0], /background:/, '背景不再按 dim/closing 分叉')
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
  // P0-1: the moving column is a pure 3D translate (compositor-only).
  assert.match(block,
    /\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\], \[data-mobile-drawer-closing\]\) > \[class\*="_centerCol"\] \{[^}]*transform: translate3d\(/,
    '主会话位移仍在 composited transform 上（translate3d）')
})

// P0-1 (2026-12-18 checklist): the phone drawer used to be a "card" — the
// conversation column animated scaleY(.96) and snapped a 20px radius, while the
// sidebar swapped a 30px-blur shadow and its own radius. Every one of those was
// re-rasterized on each frame together with the whole conversation subtree and
// the host whale canvas (GPU 90th/95th/99th measured 4950ms). The moving poses
// are now pure 3D translations; the drawer is a flat sheet with a crisp 1px
// zero-blur edge toward the session and no radius morph.
test('phone drawer moves only on the compositor: translate3d, no scale/radius morph, no blurred shadow', () => {
  const block = phone()
  // Strip design-record comments: they legitimately name the removed shapes.
  const code = block.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(code, /scaleY\(/, '主会话列不得再 scaleY（整树重光栅化）')
  assert.doesNotMatch(code, /border-radius:\s*20px/, '抽屉/主列不得再做 0↔20px 圆角切换')
  assert.doesNotMatch(code, /0 30px var\(--mobile-drawer-cast\)/, '侧栏不得再投 30px 模糊大阴影')
  assert.match(block,
    /\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\], \[data-mobile-drawer-closing\]\) > \[class\*="_centerCol"\] \{[^}]*transform: translate3d\(/,
    '打开态主列走 translate3d')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] > \[class\*="_sidebarCol"\] \{[^}]*transform: translate3d\(/,
    '关闭态侧栏走 translate3d')
  // The flat sheet keeps a crisp 1px edge toward the session (zero blur).
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\] \{[^}]*box-shadow: calc\(var\(--mobile-drawer-side\) \* 1px\) 0 0 var\(--mobile-drawer-cast\)/,
    '打开态侧栏只有 1px 零模糊细边，不再是大模糊阴影')
  // Compositing hints live on the MOVING poses (see the 102px invariant test
  // below for why the resting sidebar cannot carry them).
  for (const selector of [
    '[data-mobile-nav="frame"]:not([data-sidebar-collapsed], [data-mobile-drawer-closing]) > [class*="_centerCol"]',
    '[data-mobile-nav="frame"][data-sidebar-collapsed][data-mobile-nav-right-open]:not([data-mobile-drawer-closing]) > [class*="_centerCol"]',
    '[data-mobile-nav="frame"][data-mobile-drawer-closing] > [class*="_centerCol"]',
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = block.match(new RegExp(escaped + ' \\{[^}]*\\}'))
    assert.ok(rule !== null, `moving center rule exists: ${selector}`)
    assert.match(rule[0], /will-change:\s*transform;/, '移动中的主列提前声明合成提示')
    assert.match(rule[0], /backface-visibility:\s*hidden;/, '移动中的主列固定合成层')
    assert.match(rule[0], /contain:\s*layout style;/, '移动中的主列隔离 layout/style')
  }
  // And the moving sidebar states that can coexist with the open rule override
  // its will-change:auto reset so the exit keeps its layer.
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] > \[class\*="_sidebarCol"\] \{[^}]*will-change: transform;/,
    '关闭态侧栏提前合成')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-drag\]:not\(\[data-sidebar-collapsed\]\) > \[class\*="_sidebarCol"\] \{[^}]*will-change: transform !important;/,
    '拖拽态侧栏保持合成层')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-closing\] > \[class\*="_sidebarCol"\] \{[^}]*will-change: transform !important;/,
    '关闭退场态侧栏保持合成层')
})

test('the open drawer never becomes a containing block for the portaled settings sheet (102px drift)', () => {
  // Spec 2026-08-27 + layout.css.ts's open-state comment: the settings dialog's
  // fixed overlay is portaled INTO the sidebar DOM. transform, will-change and
  // contain: layout/paint all make the column a containing block for fixed
  // descendants; with an open drawer the 100vw sheet then scrolls the overflow
  // and shifts 102px off-screen. The phone compositing hints must therefore be
  // reset in the resting open state.
  const block = phone()
  const restingSidebar = block.match(/\[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\] \{[^}]*\}/)
  assert.ok(restingSidebar !== null, 'phone sidebar resting rule exists')
  const restingCode = restingSidebar[0].replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(restingCode, /will-change:\s*transform/, '开态侧栏不得常驻 will-change: transform')
  assert.doesNotMatch(restingCode, /contain:\s*(?:layout|paint|strict|content)/, '开态侧栏不得加 layout/paint containment')
  const openRule = layout.match(/\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\]\) > \[class\*="_sidebarCol"\] \{[^}]*\}/)
  assert.ok(openRule !== null, 'open-state sidebar rule exists')
  const openCode = openRule[0].replace(/\/\*[\s\S]*?\*\//g, '')
  assert.match(openCode, /transform:\s*none !important;/, '开态侧栏维持 transform:none')
  assert.match(openCode, /will-change:\s*auto !important;/, '开态侧栏显式撤销合成提示')
  assert.doesNotMatch(openCode, /contain:\s*(?:layout|paint|strict|content)/, '开态侧栏最多只做 style containment')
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
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\]\[data-mobile-nav-right-open\]:not\(\[data-mobile-drawer-closing\]\) > \[class\*="_centerCol"\] \{[^}]*transform: translate3d\(/,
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

test('the card treatment does not clip overlays inside the drawer subtree', () => {
  const block = phone()
  const sidebarRules = block.match(/\[data-mobile-nav="frame"\][^{]*_sidebarCol[^{]*\{[^}]*\}/g) ?? []
  assert.ok(sidebarRules.length > 0, '抽屉规则存在')
  for (const rule of sidebarRules) {
    // 0.2.x portaled the settings sheet INTO this subtree (the documented 102px
    // drift); 0.3.0 moved it to <body>. Keep the drawer subtree unclipped so any
    // future in-drawer fixed overlay cannot be cropped or shifted.
    assert.doesNotMatch(rule, /overflow(-[xy])?\s*:\s*(hidden|clip)/, '不得裁切抽屉子树（设置弹层会漂移 102px）')
  }
})
