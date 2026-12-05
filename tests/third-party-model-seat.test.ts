// Issue #60 / thinking-effort 0.3.7 follow-up: a third-party model seat
// (@hytime/dsh-thinking-effort) registered on conversation.input.model replaces
// the official pill, so the trailing lane keeps no aria-haspopup="menu"
// trigger: the pill absorber rule never matches, the meter fallback splits the
// slack with the seat, and in the seat's open state the zero-width root's
// right:0-anchored panel (width min(336px, 100vw - 32px)) sweeps 336px leftward
// off screen - reporter-measured at 393px: root x=106, panel left=-230; with
// our stylesheet disabled root x=339, panel left=+3.
//
// thinking-effort 0.3.7 then added its own narrow-screen clamp, which writes an
// INLINE left on the panel (390px phone, new chat: root x=122, inline
// left=-106px, i.e. the intended 16px margin). The old repair 2 recipe
// (left:50% + translateX(-50%)) left its left arm dead under that inline value
// while its transform kept firing, so the panel landed at
// 122 + (-106) + (-168) = -152px - off screen by 152px.
//
// This pins the current class fix: the seat root must stretch across the
// trailing lane (chip pushed right, free space consumed so the meter
// fallback's auto margin zeroes out) and the open panel must be card-anchored
// (left:0/right:0 + auto margins, transform:none to neutralise the stray
// translateX, !important to beat the plugin's inline left), with three
// viewport guards for the short-screen listbox, the keyboard-shrunk phone and
// landscape.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findRuleBlocks } from '../src/client/core/css-rules.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const LAYOUT = readFileSync(join(ROOT, 'src/client/styles/layout.css.ts'), 'utf8')

const sectionStart = LAYOUT.indexOf('/* --- Composer bottom row on mobile ---')
const sectionEnd = LAYOUT.indexOf('/* --- Composer file entry', sectionStart)
const section =
  sectionStart !== -1 && sectionEnd > sectionStart
    ? LAYOUT.slice(sectionStart, sectionEnd)
    : ''

const PANEL_SELECTOR =
  '[data-phase] [class*="_card"]:has(textarea, [data-composer-input]) [class*="_row"]:has([class*="_trailing"]) > [class*="_trailing"] [data-seat-root] > [data-seat-panel]'

test('model-seat rules live inside the mobile composer row section', () => {
  assert.notEqual(sectionStart, -1, 'composer row section marker not found')
  assert.ok(sectionEnd > sectionStart, 'composer file entry marker not found')
  // The section sits mid-block, so "nearest @media" is a nested query (e.g.
  // hover:none). Find the MOBILE query opening before the section and prove
  // its block is still open at the section by counting braces (comments
  // stripped - they may quote braces).
  const MOBILE_MEDIA = '@media (max-width: 1023px) and (pointer: coarse)'
  const mediaAt = LAYOUT.indexOf(MOBILE_MEDIA)
  assert.notEqual(mediaAt, -1, 'mobile media query not found')
  assert.ok(mediaAt < sectionStart, 'mobile block must open before the section')
  const code = LAYOUT.slice(mediaAt, sectionStart).replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0
  for (const ch of code) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
  }
  assert.ok(depth > 0, 'composer section must sit inside the mobile media block')
})

test('seat root stretches the trailing lane, content right, anchored to the card', () => {
  const at = section.indexOf('[data-seat-root] {')
  assert.notEqual(at, -1, 'seat root stretch rule missing')
  const block = section.slice(at, section.indexOf('}', at))
  assert.match(block, /flex: 1 1 auto/)
  assert.match(block, /justify-content: flex-end/)
  // The panel below anchors to the composer card, not to this root: the root
  // is 0-width while the panel is open, so it must not establish the
  // containing block.
  assert.match(block, /position: static !important/)
  // Cascade guard: the lane's generic flex:none root rule shares the
  // stretch rule's specificity, so the stretch must be written after it.
  const flexNone = section.indexOf('[class*="_trailing"] > [class*="_root"] {')
  assert.ok(flexNone !== -1, 'generic lane-root flex:none rule not found')
  assert.ok(flexNone < at, 'seat stretch rule must follow the flex:none rule')
})

test('open panel is card-anchored and beats the plugin inline left', () => {
  const at = section.indexOf(PANEL_SELECTOR + ' {')
  assert.notEqual(at, -1, 'open-panel re-anchor rule missing')
  const block = section.slice(at, section.indexOf('}', at))
  // left:0/right:0 against the card's padding box; the auto margins centre the
  // plugin's own width (336px, capped at 100%) inside it.
  assert.match(block, /left: 0 !important/)
  assert.match(block, /right: 0 !important/)
  assert.match(block, /max-width: min\(100%, 420px\) !important/)
  assert.match(block, /margin-left: auto !important/)
  assert.match(block, /margin-right: auto !important/)
  // transform:none neutralises the old recipe's stray translateX; both
  // !important values must beat the plugin's inline left.
  assert.match(block, /transform: none !important/)
})

test('three guards keep the panel and its listbox inside short/landscape viewports', () => {
  // Guard 1: the inner model listbox opens upward inside the panel and its
  // 100vh-based ceiling exceeds the room above the panel on short screens.
  const g1 = section.indexOf('@media (max-height: 700px) {')
  assert.notEqual(g1, -1, 'short-screen listbox guard missing')
  const g1block = section.slice(g1, section.indexOf('}', g1))
  assert.match(g1block, /\[data-seat-model-menu\]/)
  assert.match(g1block, /max-height: min\(220px, calc\(50vh - 110px\)\) !important/)

  // Guard 2: keyboard-shrunk portrait viewport - the panel scrolls inside
  // itself, children keep their natural height (the slider must not squash).
  const g2 = section.indexOf('@media (orientation: portrait) and (max-height: 505px) {')
  assert.notEqual(g2, -1, 'keyboard-shrunk portrait guard missing')
  const g2block = section.slice(g2, section.indexOf('@media (orientation: landscape)', g2))
  assert.match(g2block, /max-height: calc\(50dvh - 45px\) !important/)
  assert.match(g2block, /overflow-y: auto !important/)
  assert.match(g2block, /overscroll-behavior: contain !important/)
  assert.match(g2block, /flex: 0 0 auto !important/)

  // Guard 3: landscape has less room above the card than the panel needs, so
  // it detaches into a bottom-docked sheet.
  const g3 = section.indexOf('@media (orientation: landscape) {')
  assert.notEqual(g3, -1, 'landscape guard missing')
  const g3block = section.slice(g3, section.indexOf('}', g3))
  assert.match(g3block, /position: fixed !important/)
  assert.match(g3block, /bottom: 12px !important/)
  assert.match(g3block, /top: auto !important/)
})

test('seat rules never touch the official pill (no trigger predicates dropped)', () => {
  // The official pill absorber rule and the meter fallback must survive
  // verbatim: third-party seats are the only targets of the new rules.
  assert.match(
    section,
    /\[class\*="_trailing"\] \[class\*="_root"\]:has\(> \[class\*="_trigger"\]\[aria-haspopup="menu"\]\) \{\s*margin-left: auto;\s*margin-right: -4px;/,
  )
  assert.match(
    section,
    /\[class\*="_trailing"\]:not\(:has\(\[class\*="_trigger"\]\[aria-haspopup="menu"\]\)\) > \[class\*="_root"\]:has\(> \[class\*="_trigger"\]\[aria-haspopup="dialog"\]\) \{\s*margin-left: auto;/,
  )
})

test('dual-primary lane welds the stop/send cluster to the right edge (issue #191)', () => {
  // The subagent running form renders TWO _primary keys (stop + send) in the
  // trailing lane, and since 0.2.0-rc.2 NEITHER of the zeroing rule's two gates
  // is present in it: an addressed subagent session renders no ModelSelect (no
  // aria-haspopup="menu") and the meter lives in the card's dock row (no
  // _root > dialog trigger). Both primaries then keep the margin-left:auto
  // written for the single-primary form and flex SPLITS the slack between the
  // two auto margins — headless 390px: lane 89..384, stop 208.5..242.5, a
  // 107.5px void before the send key. The repair is the recipe the
  // model-present case already uses (:707-712): zero every auto, then pin the
  // lane with justify-content. Zeroing alone would hug the left edge.
  const blocks = findRuleBlocks(section)
  const row = '[data-phase] [class*="_card"]:has(textarea, [data-composer-input]) [class*="_row"]:has([class*="_trailing"])'
  const gate = ':has([class*="_primary"] ~ [class*="_primary"])'
  const lane = `${row} > [class*="_trailing"]`
  const laneGated = `${row}${gate} > [class*="_trailing"]`
  const bySelector = (selector: string) => blocks.find((block) => block.selector === selector)

  const auto = bySelector(`${lane} > [class*="_primary"]`)
  assert.ok(auto !== undefined, 'single-primary auto rule missing')
  assert.match(auto.body, /margin-left: auto/)

  const flexEnd = bySelector(laneGated)
  assert.ok(flexEnd !== undefined, 'issue #191: gated lane justify-content rule missing')
  assert.match(flexEnd.body, /justify-content: flex-end/)

  const zero = bySelector(`${laneGated} > [class*="_primary"]`)
  assert.ok(zero !== undefined, 'issue #191: gated primary margin-left rule missing')
  assert.match(zero.body, /margin-left: 0/)

  // The dual-primary gate is the ONLY difference from the auto rule's selector,
  // so the zeroing rule is strictly more specific and wins the cascade without
  // re-ordering the sheet (measured: both primaries go auto -> 0px).
  assert.equal(zero.selector, auto.selector.replace(row, `${row}${gate}`))

  // Both new rules carry the gate, so a one-primary lane cannot match them: the
  // main-session path keeps its auto untouched.
  for (const block of [flexEnd, zero]) {
    assert.ok(block.selector.includes(gate), `issue #191 rule is ungated: ${block.selector}`)
  }

  // Nothing may pin the lane right without a gate: the lane's own flex-end
  // declarations are exactly the model-present one (menu trigger) and this one.
  // The lane must be the SUBJECT of the rule — the seat rule above also mentions
  // it (`… > [class*="_trailing"] [data-seat-root]`) but styles the seat inside
  // the lane, not the lane, so a bare prefix test would over-count.
  const laneIsSubject = (selector: string): boolean => {
    const subject = selector.split(' > ').pop() ?? ''
    return subject.startsWith('[class*="_trailing"]') && !subject.startsWith('[class*="_trailing"] ')
  }
  const laneRight = blocks.filter(
    (block) => block.body.includes('justify-content: flex-end') && laneIsSubject(block.selector),
  )
  // A lower bound, not an exact count: the point is that the filter above is
  // not silently matching nothing (which would make the loop below vacuous),
  // not that the design may never grow a third lane-level flex-end rule.
  assert.ok(laneRight.length >= 2, `expected the lane flex-end rules, found ${laneRight.length}`)
  for (const block of laneRight) {
    assert.ok(
      block.selector.includes(gate) || block.selector.includes('[aria-haspopup="menu"]'),
      `ungated lane flex-end rule: ${block.selector}`,
    )
  }

  // Collateral guards: the #140 anti-mistouch gap and the dual-form wrap must
  // both survive the repair untouched.
  const gap = bySelector(`${laneGated} > [class*="_primary"]:has(~ [class*="_primary"])`)
  assert.ok(gap !== undefined, '#140 anti-mistouch rule missing')
  assert.match(gap.body, /margin-right: 8px/)
  const wrap = bySelector(`${row}${gate}`)
  assert.ok(wrap !== undefined, 'dual-form wrap rule missing')
  assert.match(wrap.body, /flex-wrap: wrap/)
})

// 2026-10-12 · 用户真机报障「子代理 composer 的上下文表跑到左边去了」。
// headless 393×844 同机对比（主会话 vs 子代理会话）实测：
//   主会话  环锚点 x=310、发送键 333  → [模型胶囊][环][发送] 焊在右缘
//   子代理  环锚点 x=127、发送键 333  → 188px 空档，环看着「跑到左边」
// 根因：宿主 0.1.7-rc.2 把 ContextMeter 从 trailing 车道搬进卡片 dock，
// 于是上面那条「无模型胶囊时由 meter 当吸收器」的兜底再也匹配不到
// （meter 已不是车道的子元素）；子代理会话又一整个不渲染模型胶囊，
// 车道里唯一带 margin-left:auto 的就剩发送键自己，插件注入的环锚点是
// 普通流内元素，被留在车道左缘。修法 = 让环锚点顶替 meter 当吸收器，
// 同时把发送键的 auto 清零（不清零则两个 auto 平分空隙，环仍回不去）。
test('subagent composer: the ring anchor takes over the slack absorber (rc.2+)', () => {
  const blocks = findRuleBlocks(section)
  const row = '[data-phase] [class*="_card"]:has(textarea, [data-composer-input]) [class*="_row"]:has([class*="_trailing"])'
  const gate = ':not(:has([class*="_trigger"][aria-haspopup="menu"]))'
  const laneGated = `${row} > [class*="_trailing"]${gate}`
  const bySelector = (selector: string) => blocks.find((block) => block.selector === selector)

  const reserve = bySelector(`${laneGated} > [data-mobile-nav="stats-ring-reserve"]`)
  assert.ok(reserve !== undefined, 'ring anchor absorber rule missing')
  // !important 是这条的全部要害：compat 层有一条
  // [data-mobile-nav="stats-ring-reserve"] { margin: 0 2px 0 0 !important }，
  // 不带 !important 的话本规则会被它压成 margin-left:0（受控实验实测：
  // 环仍停在 x=127，而发送键被拉到 x=150 -- 空档只是换了个位置）。
  assert.match(reserve.body, /margin-left: auto !important/)

  const primary = bySelector(`${laneGated} > [class*="_primary"]`)
  assert.ok(primary !== undefined, 'gated primary zeroing rule missing')
  assert.match(primary.body, /margin-left: 0/)

  // 门控必须与 meter 兜底那条逐字一致：模型胶囊在场（主会话）时一律不接管，
  // 否则两个 auto 会把主会话已经焊好的右簇拆开。上面 findRuleBlocks 拿到的
  // selector 已经逐字比对过门控，这里只再钉一次「reserve 才是吸收器」。
  const reserveRule = section.slice(section.indexOf('> [data-mobile-nav="stats-ring-reserve"]'))
  assert.match(reserveRule.slice(0, 400), /margin-left: auto !important/)
})

// 2026-12-05 用户报障「选择模型 UI 被挤出屏幕外」并附真机截图。Playwright 连真实
// 3080 (390x844 touch) 量测：dsh-xdpool 注入 composer 的 CreditDot 积分文字
// (.dsm-xdpool-dotlabel) 是 nowrap + max-width:180px + 父级 flex:none，注入
// 「WorkBuddy 国内版 7,048 积分」后独占一行，把 composer 卡片从 100px 撑到 144px，
// 同时把宿主占位提示 (.uV2eYG_placeholder) 顶到另一行。A/B：隐藏 label + 占位提示
// 后卡片立刻回到 100px、模型条回屏内；撤销即复现。用户要求两者都去掉。
test('xdpool credit label and composer placeholder are hidden on mobile', () => {
  // Patch block self-declares the four ownership fields (the registry gate
  // checks this mechanically too, but pin it here beside the rules it owns).
  const patchAt = section.indexOf('id: xdpool-credit-label-and-composer-placeholder')
  assert.notEqual(patchAt, -1, '@patch block for the credit-label/placeholder compat missing')
  const patch = section.slice(patchAt, section.indexOf('*/', patchAt))
  for (const field of ['for:', 'why:', 'until:', 'test: tests/third-party-model-seat.test.ts']) {
    assert.ok(patch.includes(field), `@patch is missing ${field}`)
  }

  // Rule 1 — both xdpool TEXT nodes in the credit dot go away, scoped under the
  // xdpool wrap so a same-named node from another plugin cannot be swept up:
  //   .dsm-xdpool-dotlabel = the credit figure ("WorkBuddy ... 7,048 积分")
  //   .dsm-xdpool-dotroute = the two-line "本会话走 X / 本会话账号 Y" hint,
  //     rendered only when route.known — same flex:none lane, same overflow.
  const labelSel = '.dsm-xdpool-dotwrap .dsm-xdpool-dotlabel'
  const routeSel = '.dsm-xdpool-dotwrap .dsm-xdpool-dotroute'
  const hideAt = section.indexOf(labelSel + ',\n  ' + routeSel + ' {')
  assert.notEqual(hideAt, -1, 'xdpool credit label / route hide rule missing')
  assert.match(section.slice(hideAt, section.indexOf('}', hideAt)), /display: none !important/)

  // The 16x16 dot BUTTON stays so the credit panel is still reachable: never
  // hide the whole wrap, only its text children.
  assert.equal(
    section.includes('.dsm-xdpool-dotwrap {'),
    false,
    'must not hide the whole xdpool wrap (the dot button is the panel entry)',
  )

  // Rule 2 — the host placeholder is a sibling of the composer input. Use the
  // stable data-composer-input anchor, not the host's hashed class; visibility
  // (not display) matches the host's own composing-time rule so the node keeps
  // its box and the row never jumps.
  const phSel = '[data-phase] [data-composer-input] + [class*="_placeholder"]'
  const phAt = section.indexOf(phSel + ' {')
  assert.notEqual(phAt, -1, 'composer placeholder hide rule missing')
  assert.match(section.slice(phAt, section.indexOf('}', phAt)), /visibility: hidden !important/)
  assert.doesNotMatch(section.slice(phAt, section.indexOf('}', phAt)), /display:\s*none/)
})
