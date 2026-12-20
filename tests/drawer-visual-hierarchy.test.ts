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

test('the veil follows both the left drawer and the right files sheet', () => {
  const block = phone()
  // `[^{]*` because the zero-opacity rule carries a selector list.
  assert.match(block, /\[data-mobile-nav-dim="1"\]::after[^{]*\{[^}]*opacity: 0;/)
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[data-mobile-nav="hit"\]::after \{[^}]*background: var\(--mobile-drawer-veil\);/,
    '手机档由零子节点 hit ::after 统一绘制轻纱，拖拽时实时跟手渐浓/渐浅')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\]\[data-mobile-nav-right-open\]:not\(\[data-mobile-drawer-closing\]\) > \[data-mobile-nav="hit"\] \{[^}]*z-index: 11;[^}]*opacity: 1;/,
    '右侧文件栏打开时由 hit 承接轻纱遮罩并压在顶栏(10)上、右栏(12)下')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] > \[data-mobile-nav="hit"\] \{\s*z-index: 11;/,
    '左栏闭合态 hit 保持 z-index 11，右侧关闭淡出不跳层')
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

test('performance red line: no opacity, filter, radius, clip, or shadow on the conversation', () => {
  const block = phone()
  const centerRules = block.match(/\[data-mobile-nav="frame"\][^{]*\[data-mobile-nav="center"\][^{]*\{[^}]*\}/g) ?? []
  assert.ok(centerRules.length > 0, 'center column rules exist in the phone tier')
  for (const rule of centerRules) {
    assert.doesNotMatch(rule, /(^|[\s;{])opacity\s*:/, '主会话不得写 opacity（整树重绘，掉帧根因）')
    assert.doesNotMatch(rule, /filter\s*:/, '主会话不得写 filter（同样触发整树重绘）')
    assert.doesNotMatch(rule, /border-radius\s*:/, '主会话不得挂圆角（改由轻量伪元素遮罩绘制）')
    assert.doesNotMatch(rule, /overflow\s*:/, '主会话不得挂 overflow clip（开合瞬态重建裁切层）')
    assert.doesNotMatch(rule, /box-shadow\s*:/, '主会话不得挂阴影')
  }
  assert.match(block,
    /\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\], \[data-mobile-drawer-closing\]\) > \[data-mobile-nav="center"\] \{[^}]*transform: translate3d\([^;]+\) scale\(0\.95\);/,
    '左抽屉开态主列走合成层 translate3d + 0.95 轻缩放，确保顶栏与底栏完整落在卡片内')
  // Hot-path state flips must anchor on O(1) data-mobile-nav="center"/"sidebar",
  // never [class*="_centerCol"]/[class*="_sidebarCol"] which make Blink
  // invalidate every classed descendant in the 5k+ node conversation.
  const hotPath = block.slice(0, block.indexOf('html[data-mobile-drawer-prewarm]')).replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(hotPath, /\[class\*="_(?:centerCol|sidebarCol)"\]/,
    '抽屉热路径不得用 [class*="_centerCol/_sidebarCol"] 触发 Blink 全树 class 样式失效')
})

test('push-card illusion rides the full-width hit overlay in lockstep with centerCol and right drawer stays flat translate3d', () => {
  const block = phone()
  assert.match(block, /--mobile-drawer-ease: cubic-bezier\(0\.22, 0\.61, 0\.36, 1\);/, '使用平滑 easeOutCubic 曲线')
  // Left drawer: flat sheet; the full-width zero-child hit layer carries the
  // 28px rounded cutout (::before) and veil + curved shadow (::after) in 1:1
  // transform + opacity lockstep at every drag progress.
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[data-mobile-nav="sidebar"\] \{[^}]*box-shadow: none !important;/,
    '左栏自身无硬边与阴影')
  assert.match(block,
    /\[data-mobile-nav="frame"\] > \[data-mobile-nav="hit"\]::before \{[^}]*radial-gradient\(circle var\(--mobile-drawer-radius\)/,
    'hit ::before 绘制两个 28px 凹圆角遮罩（无顶部/底部硬条，不裁字）')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-drag="left"\] > \[data-mobile-nav="hit"\]::after,[\s\S]*?width: calc\(100% \+ var\(--mobile-drawer-radius\)\);[^}]*border-radius: var\(--mobile-drawer-radius\) 0 0 var\(--mobile-drawer-radius\);[^}]*box-shadow:/,
    '左栏开/拖/关态 hit ::after 覆盖全宽圆角卡片与环绕投影，拖动到任意位置无竖直断层线')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-drag="left"\] > \[data-mobile-nav="hit"\]::before,/,
    '左侧拖拽显隐仅绑定 drag="left"，避免右滑手势点亮左侧卡片遮罩')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-drag="right"\] > \[data-mobile-nav="hit"\]::after \{[^}]*visibility: visible;/,
    '右侧拖拽显隐绑定 drag="right"，随手指进度渐浓/渐浅')
  // Right files sheet: clean flat sheet (no bezel mirror), pure translate3d + compositing hints.
  assert.doesNotMatch(block, /\[data-mobile-nav="frame"\]::before/, '右栏不再画对称卡片遮罩')
  assert.match(block,
    /\[data-mobile-nav="frame"\] \[data-sidebar-right-panel="fullscreen"\] :is\(\[data-dockkit-host="dock"\], \[data-dockkit-empty\], \[data-dockkit-divider\]\) \{[^}]*transform: translate3d\(/,
    '右栏走 translate3d')
  assert.match(block,
    /\[data-mobile-nav="frame"\] \[data-sidebar-right-panel="fullscreen"\] :is\(\[data-dockkit-host="dock"\], \[data-dockkit-empty\], \[data-dockkit-divider\]\) \{[^}]*will-change: transform;/,
    '右栏声明合成提示')
  assert.match(block,
    /\[data-mobile-nav="frame"\] \[data-sidebar-right-panel="fullscreen"\] :is\(\[data-dockkit-host="dock"\], \[data-dockkit-empty\], \[data-dockkit-divider\]\) \{[^}]*backface-visibility: hidden;/,
    '右栏固定合成层')
  // Moving center column keeps compositing hints without radius/clip/shadow churn.
  for (const selector of [
    '[data-mobile-nav="frame"]:not([data-sidebar-collapsed], [data-mobile-drawer-closing]) > [data-mobile-nav="center"]',
    '[data-mobile-nav="frame"][data-sidebar-collapsed][data-mobile-nav-right-open]:not([data-mobile-drawer-closing]) > [data-mobile-nav="center"]',
    '[data-mobile-nav="frame"][data-mobile-drawer-closing] > [data-mobile-nav="center"]',
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rule = block.match(new RegExp(escaped + ' \\{[^}]*\\}'))
    assert.ok(rule !== null, `moving center rule exists: ${selector}`)
    assert.match(rule[0], /will-change:\s*transform;/, '移动中的主列提前声明合成提示')
    assert.match(rule[0], /backface-visibility:\s*hidden;/, '移动中的主列固定合成层')
    assert.match(rule[0], /contain:\s*layout style;/, '移动中的主列隔离 layout/style')
  }
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] > \[data-mobile-nav="sidebar"\] \{[^}]*will-change: transform;/,
    '关闭态侧栏提前合成')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-drag="left"\] > \[data-mobile-nav="sidebar"\] \{[^}]*will-change: transform !important;/,
    '拖拽态侧栏保持合成层')
  assert.match(block,
    /\[data-mobile-nav="frame"\]\[data-mobile-drawer-closing\] > \[data-mobile-nav="sidebar"\] \{[^}]*will-change: transform !important;/,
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
  const restingSidebar = block.match(/\[data-mobile-nav="frame"\] > \[data-mobile-nav="sidebar"\] \{[^}]*\}/)
  assert.ok(restingSidebar !== null, 'phone sidebar resting rule exists')
  const restingCode = restingSidebar[0].replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(restingCode, /will-change:\s*transform/, '开态侧栏不得常驻 will-change: transform')
  assert.doesNotMatch(restingCode, /contain:\s*(?:layout|paint|strict|content)/, '开态侧栏不得加 layout/paint containment')
  const openRule = layout.match(/\[data-mobile-nav="frame"\]:not\(\[data-sidebar-collapsed\]\) > \[data-mobile-nav="sidebar"\] \{[^}]*\}/)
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
    /\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\]\[data-mobile-nav-right-open\]:not\(\[data-mobile-drawer-closing\]\) > \[data-mobile-nav="center"\] \{[^}]*transform: translate3d\(/,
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

test('collapsed drawer keeps visibility:visible to prevent inherited flip across sidebar descendants', () => {
  const collapsedRule = layout.match(/\[data-mobile-nav="frame"\]\[data-sidebar-collapsed\] > \[data-mobile-nav="sidebar"\] \{[^}]*\}/)
  assert.ok(collapsedRule !== null, 'collapsed sidebar rule exists')
  const collapsedCode = collapsedRule[0].replace(/\/\*[\s\S]*?\*\//g, '')
  assert.match(collapsedCode, /visibility:\s*visible !important;/, '收起态保持 visibility:visible，避免翻转传播给上千侧栏节点')
})
