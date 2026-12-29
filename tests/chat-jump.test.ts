// 会话侧边四键（issue #299）：逐条前后跳用户消息的选取规则，以及它与源码/样式的接线。
//
// 断掉的后果各是什么：
// - 选取规则用 `<=` 而不是 `<` ⇒ 刚落在某条提问上时再点「上一条」原地不动；
// - 取第一个而不是最后一个候选 ⇒ 「上一条」跳到自己下方那条；
// - 四键没有挂在移动档/没有滚动显隐 ⇒ 手机上看不见或常驻挡内容。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { STEP_TOLERANCE_PX, computeJumpDisabled, findStepIndex, landingScrollTop, pickStepRow } from '../src/client/core/chat-jump.ts'
import { en, zh } from '../src/client/i18n/locales.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

// offsets = 每条用户消息的顶边相对「可视带顶边」的像素偏移（DOM 顺序，从小到大）。
// 落在某条提问上时它就等于 0，于是「上一条」必须是它上方那条，「下一条」是下方那条。
const CASES: ReadonlyArray<{ name: string; offsets: readonly number[]; prev: number; next: number }> = [
  { name: 'mid-list walk both ways', offsets: [0, 200, 400], prev: -1, next: 1 },
  { name: 'landed on a prompt steps to its neighbours', offsets: [-200, 0, 400], prev: 0, next: 2 },
  { name: 'top-most prompt has nothing above', offsets: [0, 200], prev: -1, next: 1 },
  { name: 'bottom-most prompt has nothing below', offsets: [-600, -400, 0], prev: 1, next: -1 },
  { name: 'empty transcript', offsets: [], prev: -1, next: -1 },
]

for (const item of CASES) {
  test('pickStepRow: ' + item.name, () => {
    assert.equal(pickStepRow(item.offsets, 'prev'), item.prev, 'prev index')
    assert.equal(pickStepRow(item.offsets, 'next'), item.next, 'next index')
  })
}

// 8px is still the current row; offsets outside that band are candidates.
test('pickStepRow: sub-tolerance offsets count as the band top', () => {
  assert.equal(STEP_TOLERANCE_PX, 8)
  assert.equal(pickStepRow([4, 200], 'prev'), -1)
  assert.equal(pickStepRow([4, 200], 'next'), 1)
  assert.equal(pickStepRow([-4, -200], 'next'), -1, 'nothing below the band top')
})

test('pickStepRow: the tolerance boundary is exclusive', () => {
  assert.equal(pickStepRow([-8, 100], 'prev'), -1, '-8 is still the band top')
  assert.equal(pickStepRow([-9, 100], 'prev'), 0, '-9 is above it')
  assert.equal(pickStepRow([8, 100], 'next'), 1, '+8 is still the band top, skip it')
  assert.equal(pickStepRow([9, 100], 'next'), 0, '+9 is the first row below the band top')
})

test('pickStepRow: the nearest neighbour wins, not the first candidate', () => {
  assert.equal(pickStepRow([-900, -500, -120, 0, 300], 'prev'), 2)
  assert.equal(pickStepRow([0, 120, 500, 900], 'next'), 1)
})

test('findStepIndex: probes O(log N) entries on long transcripts', () => {
  const offsets = Array.from({ length: 128 }, (_, i) => (i - 64) * 100)
  let reads = 0
  const at = (i: number) => { reads += 1; return offsets[i]! }
  assert.equal(findStepIndex(offsets.length, at, 'prev'), 63)
  assert.equal(findStepIndex(offsets.length, at, 'next'), 65)
  assert.ok(reads <= 20, `expected O(log N) reads, got ${reads}`)
})

test('computeJumpDisabled: disables top at start and bottom at tail', () => {
  assert.deepEqual(
    computeJumpDisabled({ busy: false, hasRows: true, hasMore: false, hasPrev: false, hasNext: true, atTail: false, hasSelection: false }),
    [true, true, false, false],
    'at start with no older history: top and prev disabled',
  )
  assert.deepEqual(
    computeJumpDisabled({ busy: false, hasRows: true, hasMore: true, hasPrev: false, hasNext: true, atTail: false, hasSelection: false }),
    [false, false, false, false],
    'at top of loaded page with older history: top and prev stay enabled',
  )
  assert.deepEqual(
    computeJumpDisabled({ busy: false, hasRows: true, hasMore: false, hasPrev: true, hasNext: false, atTail: true, hasSelection: false }),
    [false, false, true, true],
    'at tail: next and bottom disabled',
  )
  assert.deepEqual(
    computeJumpDisabled({ busy: false, hasRows: true, hasMore: false, hasPrev: true, hasNext: false, atTail: true, hasSelection: true }),
    [false, false, true, false],
    'during smooth upward jump from tail: bottom stays enabled',
  )
  assert.deepEqual(
    computeJumpDisabled({ busy: true, hasRows: true, hasMore: true, hasPrev: true, hasNext: true, atTail: false, hasSelection: false }),
    [true, true, true, true],
    'while paging: all four buttons disabled',
  )
})

// The four buttons are the issue's UI contract; a missing dictionary key shows
// up as a raw key on screen, and a missing marker leaves the CSS inert.
test('chat-jump dictionaries cover both locales', () => {
  const keys = ['chatJumpTop', 'chatJumpPrev', 'chatJumpNext', 'chatJumpBottom'] as const
  for (const key of keys) {
    assert.equal(typeof zh[key], 'string', 'zh is missing ' + key)
    assert.equal(typeof en[key], 'string', 'en is missing ' + key)
    assert.ok((zh[key] as string).length > 0, 'zh ' + key + ' is empty')
    assert.ok((en[key] as string).length > 0, 'en ' + key + ' is empty')
  }
})

test('the effect arms on the mobile breakpoint and follows the host scroller', () => {
  const effect = read('src/client/effects/chat-jump.ts')
  assert.match(effect, /installMobileEffect\(/, 'a width change must tear the control down')
  assert.match(effect, /'\[data-conversation-scroll\]'/, 'the host scroller marker is the anchor')
  assert.match(effect, /scopes: \['\*'\]/, 'a host rebuild must re-mount the control')
  // 宿主的 toBottomSlot 这个**盒子**也命中 `[class*="_toBottom"]`，且先于按钮出现在
  // DOM 里；选择器漏掉 `button` 就会点到一个没有 click 行为的 div，按钮看似活着却
  // 毫无反应。这条断言锁的就是那半个选择器。
  assert.match(effect, /button\[class\*="_toBottom"\]/, 'the bottom key must target the button, not its slot')
  const entry = read('src/client/index.tsx')
  assert.match(entry, /installChatJump\(ctx\)/, 'the entry must install the feature')
})

test('landingScrollTop clamps at the top of the transcript', () => {
  assert.equal(landingScrollTop(500, 300, 40, 12), 500 + 300 - 40 - 12, 'row top aligns under the band top')
  assert.equal(landingScrollTop(0, 10, 40, 12), 0, 'a row above the band top must not scroll negative')
})

test('the effect walks to the content box instead of trusting the parent slot', () => {
  // 宿主把 scrollBody 经 conversation.hero.frame 这个 hoc 槽路由，brand-official 的
  // PixelWhale 会给它套一层 display:contents 的 div——那层不画任何东西，却占着
  // parentElement，于是 `parentElement.dataset.conversationSession` 读不到会话 id，
  // mount() 在 `!id` 处静默 return，四键整块消失（issue #299 真机报障）。
  const effect = read('src/client/effects/chat-jump.ts')
  assert.match(effect, /closest<HTMLElement>\('\[data-conversation-content\]'\)\?\.dataset\.conversationSession/, 'the session id comes from the nearest content ancestor')
  assert.doesNotMatch(effect, /parentElement\?\.dataset\.conversationSession/, 'a parent-slot read is the regression itself')
})

test('native tail parking matches through the slot wrapper', () => {
  // 同一条槽包裹层让「子代组合器」恒不命中：scrollBody 不是 content 的子代。
  // 这条补丁若退回 `> ` 形式，四键在真机上就与原生圆钮并存（症状被上一坑掩盖）。
  const css = read('src/client/styles/base.css.ts')
  const parkingAt = css.indexOf('id: chat-jump-native-tail-parking')
  assert.ok(parkingAt >= 0, 'missing chat-jump-native-tail-parking patch block')
  const parking = css.slice(parkingAt)
  const commentEnd = parking.indexOf('*/')
  assert.ok(commentEnd >= 0, 'unterminated @patch comment')
  const rule = parking.slice(commentEnd + 2)
  assert.doesNotMatch(rule, /:has\(> \[data-mobile-nav="chat-jump"\]/, 'availability must be matched as a descendant, not a child')
  assert.doesNotMatch(rule, /> \[data-conversation-scroll\]/, 'the scrollport is not a child of the content box')
})

test('native tail parking is keyed on availability, not transient visibility', () => {
  const css = read('src/client/styles/base.css.ts')
  const parkingAt = css.indexOf('id: chat-jump-native-tail-parking')
  assert.ok(parkingAt >= 0, 'missing chat-jump-native-tail-parking patch block')
  const parking = css.slice(parkingAt)
  assert.match(parking, /\[data-conversation-content\]\[data-mobile-nav-chat-jump-active\] \[data-conversation-scroll\]\[data-mobile-nav-has-flow\] button\[class\*="_toBottom"\][^}]*display: none !important/)
  assert.doesNotMatch(parking.split('display: none !important', 1)[0] ?? '', /data-mobile-nav-shown/)
})

test('desktop CSS hides the cluster before the mobile effect disposes it', () => {
  const css = read('src/client/styles/misc.css.ts')
  const desktop = /@media \(width >= 768px\), \(pointer: fine\), \(pointer: none\) \{([\s\S]*?)\n\}/.exec(css)
  assert.match(desktop?.[1] ?? '', /\[data-mobile-nav="chat-jump"\][\s\S]*?display: none !important/)
})

test('the control is hidden until the reader scrolls', () => {
  const base = read('src/client/styles/base.css.ts')
  const jumpAt = base.indexOf('data-mobile-nav="chat-jump"')
  assert.ok(jumpAt >= 0, 'base.css.ts must carry the chat-jump block')
  const rule = base.slice(jumpAt)
  assert.match(rule, /pointer-events: none/, 'a hidden cluster must not eat taps')
  assert.match(rule, /\[data-mobile-nav-shown="1"\]/, 'the shown state is a DOM marker')
  const core = read('src/client/core/chat-jump.ts')
  assert.ok(!core.includes('chat-jump'), 'styles belong in styles/, not core')
})
