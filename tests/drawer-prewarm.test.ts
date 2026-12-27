import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Spec 2026-11-28-drawer-prewarm-design. The prewarm is a pure optimization, so
// what needs pinning is not "it runs" but the four ways it must NOT misbehave:
// it stays inside the phone tier, it does at most one pass per armed instance,
// any user input abandons the rest and restores the closed state, and a missing
// right-dock entry is skipped rather than thrown.
//
// These are static/structural assertions on purpose. The effect is a timer- and
// DOM-driven installer that only exists on a real DSH page; asserting ordering
// against the SOURCE is honest about that, whereas a hand-rolled fake DOM would
// encode my assumptions rather than the host's behaviour. The behavioural half
// (cold-open frame sampling) belongs to the real-page CDP probe, not here.
const source = await readFile(new URL('../src/client/effects/drawer-prewarm.ts', import.meta.url), 'utf8')
const layout = await readFile(new URL('../src/client/styles/layout.css.ts', import.meta.url), 'utf8')
const entry = await readFile(new URL('../src/client/index.tsx', import.meta.url), 'utf8')

test('armed on the phone drawer tier only, via the shared installer', () => {
  assert.match(source, /installMobileEffect\(ctx, 'dsh-web-mobile: drawer prewarm'/,
    '必须走 installMobileEffect（断点切走要重武装）')
  assert.match(source, /\}, PHONE_DRAWER_QUERY\)/, '必须按 PHONE_DRAWER_QUERY 武装，不能自己写匹配串')
  // Re-checking the live query at the moment of truth is what stops a prewarm
  // that armed on a phone from firing after the user rotated to a desktop width.
  assert.match(source, /window\.matchMedia\(PHONE_DRAWER_QUERY\)\.matches/,
    '执行前必须复查实时断点')
})

test('at most one pass per armed instance', () => {
  assert.match(source, /let done = false/, '需要有一次性闸门')
  // Every terminal path sets done; the guards read it. If a future edit drops
  // the flag from one branch, this catches the shape, not just the spelling.
  const doneSets = source.match(/done = true/g) ?? []
  assert.ok(doneSets.length >= 4, `每条终止路径都要关闸（实际 ${doneSets.length} 处）`)
  assert.match(source, /if \(done\) return/, '已关闸后不得继续下一步')
})

test('any user input abandons the rest and restores the closed state', () => {
  assert.match(source, /const USER_EVENTS = \['pointerdown', 'keydown', 'touchstart', 'wheel'\] as const/,
    '触摸/按键/滚轮都算用户介入')
  assert.match(source, /window\.addEventListener\(type, handler, \{ capture: true, passive: true \}\)/,
    '捕获期就放弃，避免被宿主 stopPropagation 吞掉')
  // Cleanup must actually remove with the same capture flag, or the listener
  // leaks for the life of the page.
  assert.match(source, /window\.removeEventListener\(type, handler, true\)/,
    'disposer 必须用同相位移除监听器')
  // Abandon must close whatever the prewarm had opened.
  assert.match(source, /if \(leftDrawerOpen\(\)\) ctx\.layout\.toggleSidebar\(\)/, '放弃时左抽屉要复位')
  assert.match(source, /if \(rightDrawerOpen\(\)\) filesToggle\(\)/, '放弃时右栏要复位')
})

test('the prewarm is invisible: it suppresses its own paint', () => {
  // The open→close really runs, so without suppression the drawer slides in and
  // out in front of the user. The marker is the only thing standing between
  // "warms the tree" and "flashes the drawer at the user".
  assert.match(source, /documentElement\.dataset\.mobileDrawerPrewarm = ''/, '预热期间必须挂不可见标记')
  // Timing matters: the marker belongs INSIDE run(), right before the work
  // starts. Installing it at effect-setup would cloak the 1.2s idle wait too and
  // silently disable the drawer animation for a real open during that window.
  const runBody = source.match(/const run = \(\): void => \{[\s\S]*?\n    \}/)
  assert.ok(runBody, 'run() 存在')
  assert.match(runBody![0], /documentElement\.dataset\.mobileDrawerPrewarm = ''/,
    '标记必须在真正开始预热时才挂，不能在安装时就挂')
  const setupToRun = source.slice(source.indexOf('let done = false'), source.indexOf('const run = '))
  assert.doesNotMatch(setupToRun, /mobileDrawerPrewarm = ''/,
    '安装阶段不得提前挂标记（否则空闲窗口里真实打开会失去动画）')
  // Every exit path has to clear it, or the drawer stays permanently unable to
  // animate for the rest of the session.
  const uncloaks = source.match(/uncloak\(\)/g) ?? []
  assert.ok(uncloaks.length >= 5, `定义 + 每条退出路径都要摘标记（实际 ${uncloaks.length} 处）`)
  // The CSS half: no transition, no transforms, no shadow while marked.
  assert.match(layout, /html\[data-mobile-drawer-prewarm\] \[data-mobile-nav="frame"\] \{\s*--mobile-drawer-duration: 0s;/,
    '标记必须把时长归零')
  assert.match(layout, /html\[data-mobile-drawer-prewarm\] \[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\]/,
    '标记必须压掉抽屉盒子的位移')
})

test('the prewarm pins the CLOSED geometry, never transform:none', () => {
  // Real-page frame sampling (390x844, touch) on a fresh context: with the old
  // "transform: none !important" the prewarm REALLY commits an open, so the
  // closed drawer was pulled onto the screen (getBoundingClientRect().x went
  // from -280 to 0, visibility visible) and the uncloak then animated it back
  // over .28s — the drawer flashed at the user during every idle load, which is
  // exactly what "对用户不可见" forbids. Pinning the closed geometry is off-screen
  // for both sides and needs no follow-up.
  const cloakBlock = layout.slice(layout.indexOf('html[data-mobile-drawer-prewarm]'))
  const sidebarRule = cloakBlock.match(/html\[data-mobile-drawer-prewarm\] \[data-mobile-nav="frame"\] > \[class\*="_sidebarCol"\] \{[\s\S]*?\n    \}/)
  assert.ok(sidebarRule, '抽屉盒子的预热规则存在')
  assert.match(sidebarRule![0], /transform: translate3d\(calc\(-100% \* var\(--mobile-drawer-side\)\), 0, 0\) !important/,
    '预热必须把抽屉钉在屏外（关闭几何），不能用 transform:none 把它拉到屏幕上')
  assert.doesNotMatch(sidebarRule![0], /transform: none/,
    'transform:none 会让关闭态抽屉在预热窗口内可见（实测 x 从 -280 变 0）')
  // The veil rides the open progress, so it has to be muted for the same window
  // or the session dims for a moment during a supposedly invisible prewarm.
  assert.match(cloakBlock, /html\[data-mobile-drawer-prewarm\] \[data-mobile-nav="frame"\]::after \{\s*opacity: 0 !important;/,
    '预热期间遮罩必须熄掉')
})

test('a missing right-dock entry is skipped, never thrown', () => {
  // Hero / empty-session phases may not render the entry at all. filesToggle
  // returns false in that case (open-files-panel falls through to its own
  // fallback), so the prewarm must treat false as "skip" rather than proceed.
  assert.match(source, /if \(done \|\| !filesToggle\(\)\) \{/, '入口不可用即静默跳过')
  // The mount wait is a one-shot deadline, not a poll loop.
  assert.match(source, /window\.setTimeout\(settle, MOUNT_WAIT_MS\)/, '挂载等待必须有上限')
  assert.doesNotMatch(source, /setInterval/, '不得轮询')
})

test('clean teardown: no timer or observer survives the disposer', () => {
  assert.match(source, /if \(idleTimer !== undefined\) window\.clearTimeout\(idleTimer\)/, '空闲计时器要清')
  assert.match(source, /if \(mountTimer !== undefined\) window\.clearTimeout\(mountTimer\)/, '挂载计时器要清')
  assert.match(source, /observer\.disconnect\(\)/, '观察器要断')
  // The disposer that ctx.effect receives must do all four, in any order.
  const disposer = source.match(/return \(\) => \{[\s\S]*?\n    \}/)
  assert.ok(disposer, 'ctx.effect 必须有 disposer')
  for (const step of ['done = true', 'clearTimers()', 'detach()', 'uncloak()']) {
    assert.ok(disposer![0].includes(step), `disposer 必须包含 ${step}`)
  }
})

test('drives the real host entry points, not plugin imitations', () => {
  // The spec requires the SAME open path a user takes, so the mount body is the
  // real one. Left = the host layout action; right = the injected host toggle.
  assert.match(source, /ctx\.layout\.toggleSidebar\(\)/, '左侧走宿主 layout 开合入口')
  assert.match(source, /filesToggle/, '右侧走注入的宿主右栏入口')
  // effects/ must not reach into components/ (architecture.test.ts enforces the
  // layer direction); the toggle arrives by injection from the entry.
  assert.doesNotMatch(source, /from '\.\.\/components\//, 'effects 不得 import components')
})

test('the entry injects it next to the swipe layer that shares the same toggle', () => {
  assert.match(entry, /import \{ installDrawerPrewarm \} from '\.\/effects\/drawer-prewarm\.ts'/)
  assert.match(entry, /installSidebarSwipe\(ctx, openFilesPanel\)/, '手势层必须注入可开可关的宿主右栏入口')
  assert.match(entry, /installDrawerPrewarm\(ctx, openFilesPanel\)/, '必须注入同一个宿主右栏入口')
})

test('skips the hidden open→close on heavy (full-history) sessions', () => {
  // Full-history pages (20k+ DOM) pay more for the prewarm's two hidden mounts
  // than the cold first open it would warm; the default paginated session is
  // ~4.7k elements. The guard must run before the invisible marker is set, so a
  // skipped prewarm never cloaks the drawer animation.
  assert.match(source, /PREWARM_MAX_ELEMENTS = 8000/, '节点数阈值被打包/删改')
  const runBody = source.match(/const run = \(\): void => \{[\s\S]*?\n    \}/)
  assert.ok(runBody, 'run() 存在')
  const at = runBody![0].indexOf('PREWARM_MAX_ELEMENTS')
  assert.notEqual(at, -1, 'run() 必须按 DOM 节点数跳过')
  assert.match(runBody![0], /if \(document\.getElementsByTagName\('\*'\)\.length > PREWARM_MAX_ELEMENTS\) \{/,
    '用实时节点数判断，不能缓存')
  assert.ok(at < runBody![0].indexOf("documentElement.dataset.mobileDrawerPrewarm = ''"),
    '跳过必须发生在挂不可见标记之前')
})
